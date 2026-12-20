// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Vagal rhythm player: live adjustable playback and a matching rendered file.
"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { AudioPlayer } from "@/components/AudioPlayer";
import { LevelTargetControl } from "@/components/LevelTargetControl";
import { TactileStemPanel } from "@/components/TactileStemPanel";
import { AudioGeneration } from "@/lib/audio-generation";
import { renderProgressMessage } from "@/lib/audio-render-queue";
import type { RenderedAudio } from "@/lib/audio-resources";
import { usePassportPersonalisation } from "@/lib/passport-personalisation";
import { downloadBlob } from "@/lib/mixer";
import { requestPlaybackAudioSession, watchAudioInterruptions, type AudioSessionNavigator } from "@/lib/audio-interruption";
import { useAudioSession } from "@/lib/audio-session-bus";
import {
  CARRIER_MAX_HZ,
  CARRIER_MIN_HZ,
  DEFAULT_CARRIER_HZ,
  DEFAULT_VAGAL_VOICE,
  VAGAL_DELIVERIES,
  VAGAL_MODES,
  VAGAL_MODE_INFO,
  clampCarrierHz,
  earFrequencies,
  startVagalPlayback,
  vagalRenderRequest,
  type VagalDelivery,
  type VagalMode,
  type VagalPlayback,
  type VagalVoice,
} from "@/lib/vagal-rhythm";

/** Queued server generator rendering the same voice as a WAV file. */
export const VAGUS_GENERATOR_PATH = "/api/v1/protocols/vagus/generate";

/** One fade length offered by the player. */
export interface VagalFade {
  /** Fade-in and fade-out length in seconds. */
  seconds: number;
  /** Label shown in the fade menu. */
  label: string;
}

/** Fade-in and fade-out choices of the live voice. */
export const VAGAL_FADES: readonly VagalFade[] = [
  { seconds: 0.05, label: "50 ms" },
  { seconds: 5, label: "5 s" },
  { seconds: 30, label: "30 s, as in a rendered file" },
];

const DELIVERY_TEXT: Record<VagalDelivery, { label: string; hint: string }> = {
  amplitude_modulation: {
    label: "Amplitude modulation",
    hint: "The rhythm is the loudness of one tone. Works on speakers and headphones.",
  },
  binaural: {
    label: "Binaural",
    hint: "Each ear hears its own steady tone and the rhythm is the difference between them. Use stereo headphones.",
  },
};

type LiveState = "stopped" | "starting" | "playing" | "stopping";

function defaultContext(): AudioContext {
  const scope = window as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext };
  const Context = scope.AudioContext ?? scope.webkitAudioContext;
  if (!Context) throw new Error("This browser cannot play live audio.");
  return new Context();
}

function clock(seconds: number): string {
  const whole = Math.max(0, Math.floor(seconds));
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
}

/** Take the running voice out of `playback` and fade it out, reporting the live state. */
async function fadeOut(
  playback: { current: VagalPlayback | null },
  fadeSeconds: number,
  setLive: (state: LiveState) => void,
): Promise<void> {
  const running = playback.current;
  if (!running) return;
  playback.current = null;
  setLive("stopping");
  await running.stop(fadeSeconds);
  setLive("stopped");
}

function message(failure: unknown, fallback: string): string {
  return failure instanceof Error ? failure.message : fallback;
}

/** Live vagal rhythm playback envelope shared with companion somatic output controls. */
export interface VagalPlaybackEnvelope {
  /** True while the live vagal worklet is actively playing audio. */
  playing: boolean;
  /** Active rhythm modulation frequency in hertz. */
  rhythmHz: number;
  /** Normalised output intensity in [0, 1]. */
  intensity: number;
}

/** Properties of {@link VagalPlayer}. */
export interface VagalPlayerProps {
  /** Account that owns queued renders. */
  owner: string;
  /** Creates the audio context on the first Play; tests inject one. */
  contextFactory?: () => AudioContext;
  /** Optional observer notified whenever live playback starts, changes rhythm/intensity, or stops. */
  onPlaybackChange?: (envelope: VagalPlaybackEnvelope) => void;
}

/**
 * Play a vagal rhythm live while every setting stays adjustable, and render the
 * same voice as a WAV through the durable queue.
 */
export function VagalPlayer({ owner, contextFactory = defaultContext, onPlaybackChange }: VagalPlayerProps) {
  const [voice, setVoice] = useState<VagalVoice>({ ...DEFAULT_VAGAL_VOICE });
  const [carrierDraft, setCarrierDraft] = useState(String(DEFAULT_VAGAL_VOICE.carrierHz));
  const [fadeSeconds, setFadeSeconds] = useState(VAGAL_FADES[1].seconds);
  const [minutes, setMinutes] = useState(10);
  const [live, setLive] = useState<LiveState>("stopped");
  const [elapsed, setElapsed] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [monoDestination, setMonoDestination] = useState(false);
  const [rendering, setRendering] = useState(false);
  const [progress, setProgress] = useState<string | null>(null);
  const [rendered, setRendered] = useState<{ url: string; blob: RenderedAudio; name: string } | null>(null);
  const { passport, personalise, revision, playerKey, ceiling, setCeiling } = usePassportPersonalisation();
  const generation = useMemo(() => new AudioGeneration(owner), [owner]);
  const contextRef = useRef<AudioContext | null>(null);
  const playbackRef = useRef<VagalPlayback | null>(null);
  const voiceRef = useRef(voice);
  const startedAt = useRef(0);
  const renderAbort = useRef<AbortController | null>(null);
  const urlRef = useRef<string | null>(null);
  const stopWatchingRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    voiceRef.current = voice;
    playbackRef.current?.update(voice);
  }, [voice]);

  useEffect(() => {
    onPlaybackChange?.({
      playing: live === "playing",
      rhythmHz: VAGAL_MODE_INFO[voice.mode].rhythmHz,
      intensity: voice.intensity,
    });
  }, [live, voice.mode, voice.intensity, onPlaybackChange]);

  useEffect(
    () => () => {
      void playbackRef.current?.stop(VAGAL_FADES[0].seconds);
      playbackRef.current = null;
      stopWatchingRef.current?.();
      void contextRef.current?.close();
      renderAbort.current?.abort();
      generation.cancel();
      if (urlRef.current) URL.revokeObjectURL(urlRef.current);
    },
    [generation],
  );

  useEffect(() => {
    if (live !== "playing") return;
    const timer = window.setInterval(() => {
      const seconds = (Date.now() - startedAt.current) / 1000;
      setElapsed(seconds);
      // End the session so that the fade-out finishes at the chosen duration.
      if (seconds >= Math.max(0, minutes * 60 - fadeSeconds)) void fadeOut(playbackRef, fadeSeconds, setLive);
    }, 250);
    return () => window.clearInterval(timer);
  }, [live, minutes, fadeSeconds]);

  // The first live start creates the context as playback audio and resumes it after interruptions.
  const openContext = () => {
    requestPlaybackAudioSession(navigator as Navigator & AudioSessionNavigator);
    const created = contextFactory();
    stopWatchingRef.current = watchAudioInterruptions(created, () => playbackRef.current !== null, document);
    return created;
  };

  const play = async () => {
    setError(null);
    setLive("starting");
    try {
      const context = contextRef.current ?? openContext();
      contextRef.current = context;
      setMonoDestination(context.destination?.maxChannelCount === 1);
      if (context.state === "suspended") await context.resume();
      const playback = await startVagalPlayback(context, voiceRef.current, { fadeSeconds });
      playbackRef.current = playback;
      // Settings changed while the worklet loaded are applied at once.
      playback.update(voiceRef.current);
      startedAt.current = Date.now();
      setElapsed(0);
      setLive("playing");
    } catch (failure) {
      setError(message(failure, "Live playback could not start."));
      setLive("stopped");
    }
  };

  const patch = (change: Partial<VagalVoice>) => setVoice((current) => ({ ...current, ...change }));

  const setCarrier = (value: number) => {
    const carrierHz = clampCarrierHz(value);
    patch({ carrierHz });
    setCarrierDraft(String(carrierHz));
  };

  const typeCarrier = (text: string) => {
    setCarrierDraft(text);
    const value = Number(text);
    if (text.trim() !== "" && Number.isInteger(value) && value >= CARRIER_MIN_HZ && value <= CARRIER_MAX_HZ) {
      patch({ carrierHz: value });
    }
  };

  const render = async () => {
    setError(null);
    setRendering(true);
    const controller = new AbortController();
    renderAbort.current = controller;
    const snapshot = { ...voice };
    const seconds = minutes * 60;
    try {
      const blob = await generation.generate(
        VAGUS_GENERATOR_PATH,
        vagalRenderRequest(snapshot, seconds),
        controller.signal,
        (update) => setProgress(renderProgressMessage(update)),
      );
      if (urlRef.current) URL.revokeObjectURL(urlRef.current);
      const url = URL.createObjectURL(blob);
      urlRef.current = url;
      setCeiling(1);
      setRendered({ url, blob, name: `vagus_${snapshot.mode}_${snapshot.carrierHz}hz_${snapshot.delivery}_${seconds}s.wav` });
    } catch (failure) {
      if (!controller.signal.aborted) setError(message(failure, "The render failed."));
    } finally {
      renderAbort.current = null;
      setRendering(false);
      setProgress(null);
    }
  };

  const ears = earFrequencies(voice);
  const info = VAGAL_MODE_INFO[voice.mode];
  const glide = voice.mode === "anti_stress" ? " ± 1.5" : "";
  const running = live === "starting" || live === "playing";
  const tactileRhythm = useMemo(
    () => ({ kind: "vagal" as const, mode: voice.mode }),
    [voice.mode],
  );
  const stopLive = () => void fadeOut(playbackRef, fadeSeconds, setLive);

  // A live voice has no pause or timeline: the lock screen's pause and stop both fade it out.
  useAudioSession(
    live === "playing"
      ? { title: `Vagal rhythm · ${info.label}`, playing: true, positionS: elapsed, durationS: minutes * 60 }
      : null,
    { pause: stopLive, stop: stopLive },
  );

  return (
    <div className="mt-6 space-y-6">
      {error && (
        <p role="alert" className="rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-2 text-sm text-red-400">
          {error}
        </p>
      )}

      <fieldset className="rounded-xl border border-border bg-surface p-4">
        <legend className="px-1 text-sm font-semibold">Rhythm</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {VAGAL_MODES.map((mode: VagalMode) => (
            <label key={mode} className="flex cursor-pointer gap-3 rounded-lg border border-border p-3 text-sm has-[:checked]:border-accent">
              <input type="radio" name="vagal-mode" value={mode} checked={voice.mode === mode} onChange={() => patch({ mode })} />
              <span>
                <span className="font-medium">{VAGAL_MODE_INFO[mode].label}</span>{" "}
                <span className="font-mono text-xs text-muted">{VAGAL_MODE_INFO[mode].rhythm}</span>
                <span className="mt-1 block text-xs text-muted">{VAGAL_MODE_INFO[mode].description}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      <fieldset className="rounded-xl border border-border bg-surface p-4">
        <legend className="px-1 text-sm font-semibold">Carrier</legend>
        <div className="flex flex-wrap items-center gap-3">
          <input
            type="range"
            min={CARRIER_MIN_HZ}
            max={CARRIER_MAX_HZ}
            step={1}
            value={voice.carrierHz}
            onChange={(event) => setCarrier(Number(event.target.value))}
            aria-label="Carrier frequency slider"
            className="min-w-48 flex-1"
          />
          <button type="button" onClick={() => setCarrier(voice.carrierHz - 1)} aria-label="Lower carrier by 1 Hz" className="rounded-lg border border-border px-2 py-1 text-sm">
            −1
          </button>
          <label className="flex items-center gap-1 text-sm">
            <input
              type="number"
              min={CARRIER_MIN_HZ}
              max={CARRIER_MAX_HZ}
              step={1}
              value={carrierDraft}
              onChange={(event) => typeCarrier(event.target.value)}
              onBlur={() => setCarrier(carrierDraft.trim() === "" ? voice.carrierHz : Number(carrierDraft))}
              aria-label="Carrier frequency in hertz"
              className="w-20 rounded-lg border border-border bg-surface-2 px-2 py-1 text-foreground"
            />
            Hz
          </label>
          <button type="button" onClick={() => setCarrier(voice.carrierHz + 1)} aria-label="Raise carrier by 1 Hz" className="rounded-lg border border-border px-2 py-1 text-sm">
            +1
          </button>
          <button type="button" onClick={() => setCarrier(DEFAULT_CARRIER_HZ)} className="rounded-lg border border-border px-2 py-1 text-xs text-muted">
            Reset to {DEFAULT_CARRIER_HZ} Hz
          </button>
        </div>
        <p className="mt-2 text-xs text-muted">
          {CARRIER_MIN_HZ}–{CARRIER_MAX_HZ} Hz in steps of 1 Hz.
        </p>
      </fieldset>

      <fieldset className="rounded-xl border border-border bg-surface p-4">
        <legend className="px-1 text-sm font-semibold">Delivery</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {VAGAL_DELIVERIES.map((delivery) => (
            <label key={delivery} className="flex cursor-pointer gap-3 rounded-lg border border-border p-3 text-sm has-[:checked]:border-accent">
              <input type="radio" name="vagal-delivery" value={delivery} checked={voice.delivery === delivery} onChange={() => patch({ delivery })} />
              <span>
                <span className="font-medium">{DELIVERY_TEXT[delivery].label}</span>
                <span className="mt-1 block text-xs text-muted">{DELIVERY_TEXT[delivery].hint}</span>
              </span>
            </label>
          ))}
        </div>
        <p className="mt-3 font-mono text-sm" data-testid="ear-frequencies">
          {voice.delivery === "binaural"
            ? `Left ${ears.leftHz} Hz · Right ${ears.rightHz}${glide} Hz · difference ${info.rhythm}`
            : `Both ears ${ears.leftHz} Hz · loudness pulsing at ${info.rhythm}`}
        </p>
        {voice.delivery === "binaural" && (
          <p className="mt-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-400">
            Headphones required: over speakers the two tones mix in the air and the difference is heard as ordinary loudness pulsing.
          </p>
        )}
        {voice.delivery === "binaural" && monoDestination && (
          <p
            data-testid="mono-destination-warning"
            className="mt-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-400"
          >
            Mono audio output detected (1 channel). Stereo headphones with system Mono Audio turned off are required to preserve left/right binaural separation.
          </p>
        )}
      </fieldset>

      <div className="grid gap-4 rounded-xl border border-border bg-surface p-4 sm:grid-cols-3">
        <label className="flex flex-col gap-1 text-sm">
          <span className="text-muted">Intensity {Math.round(voice.intensity * 100)} %</span>
          <input
            type="range"
            min={5}
            max={100}
            step={5}
            value={Math.round(voice.intensity * 100)}
            onChange={(event) => patch({ intensity: Number(event.target.value) / 100 })}
            aria-label="Intensity"
          />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          <span className="text-muted">Fade in and out</span>
          <select
            value={fadeSeconds}
            onChange={(event) => setFadeSeconds(Number(event.target.value))}
            className="rounded-lg border border-border bg-surface-2 px-2 py-1 text-foreground"
          >
            {VAGAL_FADES.map((fade) => (
              <option key={fade.seconds} value={fade.seconds}>
                {fade.label}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm">
          <span className="text-muted">Duration (minutes)</span>
          <input
            type="number"
            min={1}
            max={60}
            step={1}
            value={minutes}
            onChange={(event) => setMinutes(Math.min(60, Math.max(1, Math.round(Number(event.target.value)) || 1)))}
            className="rounded-lg border border-border bg-surface-2 px-2 py-1 text-foreground"
          />
        </label>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={() => (running ? stopLive() : void play())}
          disabled={live === "starting" || live === "stopping"}
          className="rounded-full bg-gradient-to-r from-accent to-accent-2 px-6 py-2.5 text-sm font-medium text-white disabled:opacity-50"
        >
          {live === "playing" ? "Stop" : live === "starting" ? "Starting…" : live === "stopping" ? "Fading out…" : "Play live"}
        </button>
        {live === "playing" && (
          <span role="timer" aria-live="off" className="font-mono text-sm text-muted">
            {clock(elapsed)} / {clock(minutes * 60)}
          </span>
        )}
        <button
          type="button"
          onClick={() => void render()}
          disabled={rendering}
          className="rounded-full border border-border px-6 py-2.5 text-sm font-medium text-foreground hover:bg-surface-2 disabled:opacity-50"
        >
          {rendering ? "Rendering…" : `Render ${minutes} min WAV`}
        </button>
        {rendering && (
          <button type="button" onClick={() => renderAbort.current?.abort()} className="text-sm text-muted underline">
            Stop waiting
          </button>
        )}
      </div>
      {rendering && progress && (
        <p role="status" className="text-sm text-muted">
          {progress}
        </p>
      )}

      <TactileStemPanel sessionPlaying={live === "playing"} rhythm={tactileRhythm} />

      {rendered && (
        <div className="space-y-2 rounded-xl border border-border bg-surface p-4">
          <p className="font-mono text-xs text-muted">{rendered.name}</p>
          <LevelTargetControl
            key={`${revision}:${rendered.url}`}
            carrier={rendered.blob.carrier}
            hearing={passport?.components.hearing ?? null}
            personalise={personalise}
            onCeiling={setCeiling}
          />
          <AudioPlayer key={playerKey} src={rendered.url} levelCeiling={ceiling} mediaTitle="Rendered vagal rhythm" />
          <button
            type="button"
            onClick={() => downloadBlob(rendered.blob, rendered.name)}
            className="rounded-lg border border-border px-3 py-1.5 text-sm"
          >
            Download WAV
          </button>
        </div>
      )}
    </div>
  );
}
