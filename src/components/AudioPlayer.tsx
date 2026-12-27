// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Shared audio player: transport, volume, balance, oscilloscope
"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { createAudioGraph, type AudioGraph } from "@/lib/audio-graph";
import { useAudioSession } from "@/lib/audio-session-bus";
import type { EarCompensation } from "@/lib/calibration-compensation";
import {
  pauseSharedAudioSlot,
  playSharedAudioSlot,
  readSharedAudioClock,
  readSharedAudioGraph,
  readSharedAudioObservation,
  seekSharedAudioSlot,
  setSharedAudioBalance,
  setSharedAudioEarCompensation,
  setSharedAudioLevelCeiling,
  setSharedAudioVolume,
  stopSharedAudioSlot,
  useSharedAudioSlot,
  type PreparedAudio,
  type SharedAudioSlotId,
} from "@/lib/shared-audio-player";
import { SignalVisuals } from "./visuals/SignalVisuals";
import type { AudioObservationReader } from "@/lib/audio-observation";
import { readAudioContextClock, type AudioClockReader } from "@/lib/visual-dose";
import { WaveformScope } from "./WaveformScope";

export type { PreparedAudio } from "@/lib/shared-audio-player";

function fmtClock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds || 0));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

function crossOriginMode(src: string): "anonymous" | undefined {
  return /^https?:\/\//.test(src) ? "anonymous" : undefined;
}

interface AudioPlayerProps {
  src: string | null;
  /** Persistent module-store slot; when set, `AudioPlayer` renders as a stateless view of that slot. */
  sessionSlot?: SharedAudioSlotId;
  prepareSource?: (intent: string) => Promise<PreparedAudio>;
  autoPlay?: boolean;
  onPlay?: () => void;
  onPause?: () => void;
  onStop?: () => void;
  onEnded?: () => void;
  onTimeUpdate?: (currentTime: number) => void;
  playbackAllowed?: boolean;
  showWaveform?: boolean;
  /** Offer optional actual-signal visuals; opening them never starts playback. */
  showSignalVisuals?: boolean;
  /** Receive a read-only Web Audio output-clock reader for audiovisual phase locking. */
  onAudioClock?: (reader: AudioClockReader | null) => void;
  /** Receive the active Web Audio graph once created (for discrete multichannel routing). */
  onGraphReady?: (graph: AudioGraph | null) => void;
  /** Per-ear peaking cuts from the calibration passport, applied only while given (they never boost). */
  earCompensation?: EarCompensation | null;
  /** Ceiling on the output gain in `[0, 1]` for a level target (default `1`, none); the volume slider can only lower it. */
  levelCeiling?: number;
  renderAnalysis?: (analyser: AnalyserNode | null, playing: boolean) => ReactNode;
  labels?: AudioPlayerLabels;
  /** Title the lock screen shows from the first play until stop or the end; omitted leaves the system's own controls. */
  mediaTitle?: string;
}

/** Localised transport labels and live announcements for the shared player. */
export interface AudioPlayerLabels {
  /** Start/resume transport button label. */ play: string;
  /** Pause transport button label. */ pause: string;
  /** Stop and rewind button label. */ stop: string;
  /** Playback-position slider label. */ seek: string;
  /** Output level slider label. */ volume: string;
  /** Stereo pan slider label. */ balance: string;
  /** Initial playback live announcement. */ ready: string;
  /** Successful playback live announcement. */ started: string;
  /** Paused playback live announcement. */ paused: string;
  /** Natural completion live announcement. */ complete: string;
  /** Playback-refusal message and live announcement. */ playFailure: string;
  /** Explicit stop live announcement. */
  transportStopped: string;
}

const DEFAULT_LABELS: AudioPlayerLabels = {
  play: "Play", pause: "Pause", stop: "Stop", seek: "Seek", volume: "Volume", balance: "Balance",
  ready: "Playback ready", started: "Playback started", paused: "Playback paused", complete: "Playback complete",
  transportStopped: "Playback stopped",
  playFailure: "Playback could not start. Try Play again.",
};

interface AudioPlayerSurfaceProps {
  children?: ReactNode;
  error: string | null;
  monoDestination: boolean;
  playbackStatus: string;
  showWaveform: boolean;
  showSignalVisuals: boolean;
  analyser: AnalyserNode | null;
  playing: boolean;
  pending: boolean;
  playbackAllowed: boolean;
  currentTime: number;
  duration: number;
  volume: number;
  balance: number;
  labels: AudioPlayerLabels;
  observation: AudioObservationReader;
  renderAnalysis?: (analyser: AnalyserNode | null, playing: boolean) => ReactNode;
  onTogglePlay: () => void;
  onStop: () => void;
  onSeek: (seconds: number) => void;
  onVolume: (value: number) => void;
  onBalance: (value: number) => void;
}

function AudioPlayerSurface({
  children,
  error,
  monoDestination,
  playbackStatus,
  showWaveform,
  showSignalVisuals,
  analyser,
  playing,
  pending,
  playbackAllowed,
  currentTime,
  duration,
  volume,
  balance,
  labels,
  observation,
  renderAnalysis,
  onTogglePlay,
  onStop,
  onSeek,
  onVolume,
  onBalance,
}: AudioPlayerSurfaceProps) {
  return (
    <div data-audio-workspace lang="en" className="rounded-xl border border-border bg-surface p-4">
      {children}
      {error && <p role="alert" className="mb-3 text-sm text-red-400">{error}</p>}
      {monoDestination && (
        <p
          data-testid="mono-destination-warning"
          className="mb-3 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-400"
        >
          Mono audio output detected (1 channel). Stereo headphones with system Mono Audio turned off are required to preserve left/right binaural separation.
        </p>
      )}

      <p className="sr-only" aria-live="polite" role="status">
        {playbackStatus}
      </p>
      {showWaveform && <WaveformScope analyser={analyser} active={playing && playbackAllowed} />}
      {renderAnalysis?.(analyser, playing && playbackAllowed)}
      {showSignalVisuals && <SignalVisuals source={observation} />}

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button
          onClick={onTogglePlay}
          aria-label={playing ? labels.pause : labels.play}
          disabled={pending || !playbackAllowed}
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-gradient-to-r from-accent to-accent-2 text-white"
        >
          {playing ? "⏸" : "▶"}
        </button>
        <button
          onClick={onStop}
          aria-label={labels.stop}
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-border text-muted hover:text-foreground"
        >
          ■
        </button>
        <span className="shrink-0 font-mono text-xs text-muted">
          {fmtClock(currentTime)} / {fmtClock(duration)}
        </span>
        <input
          type="range"
          min={0}
          max={duration || 0}
          step={0.1}
          value={Math.min(currentTime, duration || 0)}
          onChange={(e) => onSeek(Number(e.target.value))}
          aria-label={labels.seek}
          className="min-w-0 basis-full flex-1 accent-accent sm:basis-auto"
        />
      </div>

      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <label className="flex min-w-0 flex-wrap items-center gap-3 text-xs text-muted">
          <span className="w-16 shrink-0">{labels.volume}</span>
          <input
            type="range"
            min={0}
            max={1}
            step={0.01}
            value={volume}
            onChange={(e) => onVolume(Number(e.target.value))}
            aria-label={labels.volume}
            className="min-w-0 basis-full flex-1 accent-accent sm:basis-auto"
          />
          <span className="w-10 text-end font-mono">{Math.round(volume * 100)}%</span>
        </label>
        <label className="flex min-w-0 flex-wrap items-center gap-3 text-xs text-muted">
          <span className="w-16 shrink-0">{labels.balance}</span>
          <span
            dir="ltr"
            data-anatomical-lr="true"
            data-testid="stereo-balance-control"
            className="anatomical-lr flex min-w-0 basis-full flex-1 items-center gap-2 sm:basis-auto"
          >
            <span data-testid="anatomical-left" aria-hidden="true" className="shrink-0 font-mono font-semibold">
              L
            </span>
            <input
              type="range"
              min={-1}
              max={1}
              step={0.01}
              value={balance}
              onChange={(e) => onBalance(Number(e.target.value))}
              aria-label={labels.balance}
              className="min-w-0 flex-1 accent-accent"
            />
            <span data-testid="anatomical-right" aria-hidden="true" className="shrink-0 font-mono font-semibold">
              R
            </span>
          </span>
          <span dir="ltr" className="anatomical-lr w-10 text-end font-mono">
            {balance === 0 ? "C" : `${balance < 0 ? "L" : "R"}${Math.round(Math.abs(balance) * 100)}`}
          </span>
        </label>
      </div>
    </div>
  );
}

function SharedSlotAudioPlayer({
  sessionSlot,
  showWaveform = true,
  showSignalVisuals = false,
  onAudioClock,
  onGraphReady,
  earCompensation = null,
  levelCeiling = 1,
  renderAnalysis,
  labels = DEFAULT_LABELS,
}: AudioPlayerProps & { sessionSlot: SharedAudioSlotId }) {
  const slotState = useSharedAudioSlot(sessionSlot);
  const observation = useCallback<AudioObservationReader>(
    () => readSharedAudioObservation(sessionSlot),
    [sessionSlot],
  );
  const audioClock = useCallback<AudioClockReader>(
    () => readSharedAudioClock(sessionSlot),
    [sessionSlot],
  );

  useEffect(() => {
    onAudioClock?.(audioClock);
    return () => {
      onAudioClock?.(null);
    };
  }, [audioClock, onAudioClock]);

  useEffect(() => {
    onGraphReady?.(readSharedAudioGraph(sessionSlot));
    return () => {
      onGraphReady?.(null);
    };
  }, [sessionSlot, slotState.analyser, onGraphReady]);

  useEffect(() => {
    setSharedAudioEarCompensation(sessionSlot, earCompensation);
  }, [sessionSlot, earCompensation]);

  useEffect(() => {
    setSharedAudioLevelCeiling(sessionSlot, levelCeiling);
  }, [sessionSlot, levelCeiling]);

  if (!slotState.src) return null;

  return (
    <AudioPlayerSurface
      error={slotState.error}
      monoDestination={slotState.monoDestination}
      playbackStatus={slotState.playbackStatus}
      showWaveform={showWaveform}
      showSignalVisuals={showSignalVisuals}
      analyser={slotState.analyser}
      playing={slotState.playing}
      pending={slotState.pending}
      playbackAllowed={slotState.playbackAllowed}
      currentTime={slotState.currentTime}
      duration={slotState.duration}
      volume={slotState.volume}
      balance={slotState.balance}
      labels={labels}
      observation={observation}
      renderAnalysis={renderAnalysis}
      onTogglePlay={() =>
        slotState.playing
          ? pauseSharedAudioSlot(sessionSlot)
          : void playSharedAudioSlot(sessionSlot)
      }
      onStop={() => stopSharedAudioSlot(sessionSlot)}
      onSeek={(seconds) => seekSharedAudioSlot(sessionSlot, seconds)}
      onVolume={(value) => setSharedAudioVolume(sessionSlot, value)}
      onBalance={(value) => setSharedAudioBalance(sessionSlot, value)}
    />
  );
}

function AudioPlayerForSource({
  src,
  autoPlay = false,
  prepareSource,
  onPlay,
  onPause,
  onStop,
  onEnded,
  onTimeUpdate,
  playbackAllowed = true,
  showWaveform = true,
  showSignalVisuals = false,
  onAudioClock,
  onGraphReady,
  earCompensation = null,
  levelCeiling = 1,
  renderAnalysis,
  labels = DEFAULT_LABELS,
  mediaTitle,
}: AudioPlayerProps & { src: string }) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const graphRef = useRef<AudioGraph | null>(null);
  const observationEpoch = useRef(0);
  const observationActive = useRef(false);
  const preparedRef = useRef<PreparedAudio | null>(null);
  const intentRef = useRef<string | null>(null);
  const generationRef = useRef(0);
  const pendingRef = useRef(false);
  const confirmedRef = useRef(false);
  // Set once playback started without a Web Audio graph: the element's own volume is the only gain.
  const plainRef = useRef(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [monoDestination, setMonoDestination] = useState(false);
  const [analyser, setAnalyser] = useState<AnalyserNode | null>(null);
  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(0.8);
  const [balance, setBalance] = useState(0);
  const [playbackStatus, setPlaybackStatus] = useState(labels.ready);
  const [inSession, setInSession] = useState(false);

  const observation = useCallback<AudioObservationReader>(() => {
    const graph = graphRef.current, audio = audioRef.current;
    if (!graph || !audio || !observationActive.current) return null;
    return { node: graph.analyser, epoch: observationEpoch.current,
      frame: Math.round(audio.currentTime * graph.analyser.context.sampleRate), playing: !audio.paused && !audio.ended };
  }, []);

  const audioClock = useCallback<AudioClockReader>(() => {
    const graph = graphRef.current, audio = audioRef.current;
    if (!graph || !audio || !observationActive.current) return null;
    return readAudioContextClock(graph.analyser.context, !audio.paused && !audio.ended);
  }, []);

  useEffect(() => {
    onAudioClock?.(audioClock);
    return () => {
      onAudioClock?.(null);
    };
  }, [audioClock, onAudioClock]);

  useEffect(() => {
    graphRef.current?.setEarCompensation(earCompensation);
  }, [earCompensation]);

  useEffect(() => {
    if (graphRef.current) graphRef.current.setLevelCeiling(levelCeiling);
    else if (plainRef.current && audioRef.current) audioRef.current.volume = Math.min(volume, levelCeiling);
  }, [levelCeiling, volume]);

  const ensureGraph = (): AudioGraph | null => {
    const audio = audioRef.current;
    if (audio && !graphRef.current) {
      const graph = createAudioGraph(audio);
      if (graph) {
        graph.setVolume(volume);
        graph.setBalance(balance);
        graph.setEarCompensation(earCompensation);
        graph.setLevelCeiling(levelCeiling);
        graphRef.current = graph;
        setMonoDestination(Boolean(graph.isMonoDestination));
        setAnalyser(graph.analyser);
        onGraphReady?.(graph);
      }
    }
    return graphRef.current;
  };

  const play = async () => {
    const audio = audioRef.current;
    if (!audio || pendingRef.current || !playbackAllowed) return;
    pendingRef.current = true;
    setPending(true);
    setError(null);
    const generation = generationRef.current;
    try {
      const graph = ensureGraph();
      if (graph) await graph.resume();
      else {
        plainRef.current = true;
        audio.volume = Math.min(volume, levelCeiling);
      }
      if (generation !== generationRef.current) return;
      if (prepareSource && !preparedRef.current) {
        intentRef.current ??= crypto.randomUUID();
        const prepared = await prepareSource(intentRef.current);
        if (generation !== generationRef.current) {
          void prepared.cancel().catch(() => undefined);
          return;
        }
        preparedRef.current = prepared;
        audio.src = prepared.src;
      }
      await audio.play();
      if (generation !== generationRef.current) { audio.pause(); return; }
      if (!confirmedRef.current && preparedRef.current) {
        confirmedRef.current = true;
        // Playback is already running; acknowledgement failure must not stop it.
        void preparedRef.current.started().catch(() => undefined);
      }
    } catch {
      if (generation === generationRef.current) {
        if (preparedRef.current && !confirmedRef.current) releaseSource();
        setError(labels.playFailure);
        setPlaybackStatus(labels.playFailure);
      }
    } finally {
      if (generation === generationRef.current) {
        pendingRef.current = false;
        setPending(false);
      }
    }
  };
  const releaseSource = () => {
    generationRef.current += 1;
    observationEpoch.current += 1;
    observationActive.current = false;
    pendingRef.current = false;
    setPending(false);
    const prepared = preparedRef.current;
    preparedRef.current = null;
    intentRef.current = null;
    confirmedRef.current = false;
    if (prepared) void prepared.cancel().catch(() => undefined);
    if (prepareSource) audioRef.current?.removeAttribute("src");
  };
  const pause = () => {
    audioRef.current?.pause();
    setPlaybackStatus(labels.paused);
  };
  const stop = () => {
    const audio = audioRef.current;
    if (audio) {
      audio.pause();
      audio.currentTime = 0;
    }
    releaseSource();
    setPlaying(false);
    setInSession(false);
    setCurrentTime(0);
    setPlaybackStatus(labels.transportStopped);
    onStop?.();
  };
  const seek = (time: number) => {
    observationEpoch.current += 1;
    if (audioRef.current) audioRef.current.currentTime = time;
    setCurrentTime(time);
  };

  const applyVolume = (value: number) => {
    setVolume(value);
    if (graphRef.current) graphRef.current.setVolume(value);
    else if (audioRef.current) audioRef.current.volume = Math.min(value, levelCeiling);
  };
  const applyBalance = (value: number) => {
    setBalance(value);
    graphRef.current?.setBalance(value);
  };

  const playRef = useRef(play);
  useEffect(() => {
    playRef.current = play;
  });

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (active && autoPlay) void playRef.current();
    });
    return () => { active = false; };
  }, [src, autoPlay]);

  useEffect(() => {
    const audio = audioRef.current;
    return () => {
      generationRef.current += 1;
      audio?.pause();
      const prepared = preparedRef.current;
      if (prepared) void prepared.cancel().catch(() => undefined);
      graphRef.current?.dispose();
    };
  }, []);

  useEffect(() => {
    if (playbackAllowed) return;
    generationRef.current += 1;
    pendingRef.current = false;
    audioRef.current?.pause();
    queueMicrotask(() => setPending(false));
  }, [playbackAllowed]);

  useAudioSession(
    mediaTitle && inSession ? { title: mediaTitle, playing, positionS: currentTime, durationS: duration } : null,
    { play: () => void play(), pause, stop, seekTo: seek },
  );

  return (
    <AudioPlayerSurface
      error={error}
      monoDestination={monoDestination}
      playbackStatus={playbackStatus}
      showWaveform={showWaveform}
      showSignalVisuals={showSignalVisuals}
      analyser={analyser}
      playing={playing}
      pending={pending}
      playbackAllowed={playbackAllowed}
      currentTime={currentTime}
      duration={duration}
      volume={volume}
      balance={balance}
      labels={labels}
      observation={observation}
      renderAnalysis={renderAnalysis}
      onTogglePlay={() => (playing ? pause() : void play())}
      onStop={stop}
      onSeek={seek}
      onVolume={applyVolume}
      onBalance={applyBalance}
    >
      <audio
        ref={audioRef}
        src={prepareSource ? undefined : src}
        crossOrigin={crossOriginMode(src)}
        onPlay={() => {
          observationActive.current = true;
          setPlaying(true);
          setInSession(true);
          setPlaybackStatus(labels.started);
          onPlay?.();
        }}
        onPause={() => {
          setPlaying(false);
          onPause?.();
        }}
        onEnded={() => {
          releaseSource();
          setPlaying(false);
          setInSession(false);
          setPlaybackStatus(labels.complete);
          onEnded?.();
        }}
        onLoadedMetadata={(e) => setDuration(e.currentTarget.duration || 0)}
        onTimeUpdate={(e) => {
          const t = e.currentTarget.currentTime;
          setCurrentTime(t);
          onTimeUpdate?.(t);
        }}
      />
    </AudioPlayerSurface>
  );
}

/** Render transport, level, balance, status, and decorative waveform controls. */
export function AudioPlayer(props: AudioPlayerProps) {
  if (props.sessionSlot) {
    if (!props.src) return null;
    return <SharedSlotAudioPlayer {...props} sessionSlot={props.sessionSlot} />;
  }
  if (!props.src) return null;
  return <AudioPlayerForSource key={props.src} {...props} src={props.src} />;
}
