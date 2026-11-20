// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Explicit shared-player cymatics audio following with 60/120 FPS isoluminant field
import { useCallback, useEffect, useRef, useState } from "react";
import { AudioPlayer } from "../AudioPlayer";
import { QuadratureFieldCanvas } from "./QuadratureFieldCanvas";
import { cymaticsApi } from "@/lib/cymatics/client";
import type { ImageControls, ImageOutput } from "@/lib/cymatics/contracts";
import type { Messages } from "@/lib/cymatics/messages";
import { followedControls, observePlaybackPolicy, playbackAllowed, playingFrame } from "@/lib/cymatics/playback";
import { audioClockReading, clampCorticalPhaseOffsetDeg, type AudioClockReader } from "@/lib/visual-dose";

/** Maximum consecutive mid-stream network hiccups absorbed before revoking snapshot sync. */
const MAX_TRANSIENT_HICCUPS = 2;

function Observation({ analyser, playing, consent, base, receive, revoke, current, m }: {
  analyser: AnalyserNode | null; playing: boolean; consent: boolean; base: ImageControls;
  receive: (output: ImageOutput, base: ImageControls) => void; revoke: () => void; current: () => boolean; m: Messages;
}) {
  const [peak, setPeak] = useState<number | null>(null);
  const [error, setError] = useState(false);
  const [retrying, setRetrying] = useState(false);
  useEffect(() => {
    if (!analyser || !playing || !consent) return;
    const node = analyser;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | null = null;
    let confirmedOnce = false;
    let transientFailures = 0;
    /** Abort obsolete source/policy work before reading or publishing an observed frame. */
    function checkCurrent(): void {
      if (!current()) controller.abort();
      controller.signal.throwIfAborted();
    }
    async function observe() {
      try {
        checkCurrent();
        const frame = playingFrame(node);
        const detected = await cymaticsApi.peak(frame, controller.signal);
        checkCurrent();
        setPeak(detected);
        const next = followedControls(base, frame, detected);
        if (next) {
          const output = await cymaticsApi.render(next, controller.signal);
          checkCurrent();
          receive(output, base);
        }
        confirmedOnce = true;
        transientFailures = 0;
        setRetrying(false);
        setError(false);
        timer = setTimeout(() => void observe(), 1000);
      } catch {
        if (!controller.signal.aborted) {
          if (confirmedOnce && transientFailures < MAX_TRANSIENT_HICCUPS) {
            transientFailures += 1;
            setRetrying(true);
            timer = setTimeout(() => void observe(), 250);
          } else {
            setRetrying(false);
            setError(true);
            revoke();
          }
        }
      }
    }
    void observe();
    return () => {
      controller.abort();
      setRetrying(false);
      if (timer !== null) clearTimeout(timer);
    };
  }, [analyser, playing, consent, base, receive, revoke, current]);
  return <div className="space-y-2 text-sm text-muted">
    {playing && !analyser && <p role="status">{m.noAnalyser}</p>}
    <p role="status">{consent && playing ? peak === null ? m.silence : `${m.peak}: ${peak.toFixed(2)} · ${m.following}` : m.stopped}</p>
    {retrying && consent && playing && <p role="status">{m.retrying}</p>}
    {error && <p role="alert">{m.failed}</p>}
  </div>;
}

/** Keep files local, reuse the shared player, and revoke motion/PCM consent on every lifecycle stop. */
export function AudioFollow({ base, receive, m, disabled }: { base: ImageControls; receive: (output: ImageOutput, base: ImageControls) => void; m: Messages; disabled: boolean }) {
  const [source, setSource] = useState<{ url: string; name: string } | null>(null);
  const [consent, setConsent] = useState<ImageControls | null>(null);
  const [localField, setLocalField] = useState<ImageControls | null>(null);
  const [phaseOffsetDeg, setPhaseOffsetDeg] = useState(0);
  const [allowed, setAllowed] = useState(false);
  const audioClockRef = useRef<AudioClockReader | null>(null);
  const sourceRef = useRef<string | null>(null);
  const consentRef = useRef<ImageControls | null>(null);
  const handleAudioClock = useCallback((reader: AudioClockReader | null) => {
    audioClockRef.current = reader;
  }, []);
  const readAudioClock = useCallback<AudioClockReader>(
    () => audioClockReading(audioClockRef.current),
    [],
  );
  const revoke = useCallback(() => {
    consentRef.current = null;
    setConsent(null);
    setLocalField(null);
  }, []);
  const current = useCallback(() => !disabled && sourceRef.current === source?.url && consentRef.current === base && playbackAllowed(), [disabled, source?.url, base]);
  useEffect(() => {
    let active = true;
    const update = () => { if (active) { setAllowed(playbackAllowed()); revoke(); } };
    queueMicrotask(update);
    const cleanup = observePlaybackPolicy(update);
    return () => { active = false; consentRef.current = null; cleanup(); };
  }, [revoke]);
  useEffect(() => () => { if (source) URL.revokeObjectURL(source.url); }, [source]);
  const supportsFollow = base.study.kind === "spectrum" || base.study.kind === "faraday" || base.study.kind === "chladni";
  return <section className="space-y-4 rounded-xl border border-border bg-surface p-5" aria-label={m.audio}>
    <h2 className="text-xl font-semibold">{m.audio}</h2><p className="text-sm leading-6 text-muted">{m.audioPrivacy}</p>
    <label className="grid gap-2 text-sm"><span>{m.audioFile}</span><input className="min-h-11 max-w-full" type="file" accept="audio/*" disabled={disabled} onChange={(event) => {
      const file = event.target.files?.[0];
      revoke();
      const next = file ? { url: URL.createObjectURL(file), name: file.name } : null;
      sourceRef.current = next?.url ?? null; setSource(next);
    }} /></label>
    <p className="text-sm leading-6 text-muted">{m.mappings}</p>
    <label className="flex min-h-11 items-start gap-3 text-sm"><input className="mt-1 h-5 w-5 shrink-0" type="checkbox" checked={localField === base} disabled={!source || !allowed || disabled} onChange={(event) => { setLocalField(event.target.checked && playbackAllowed() ? base : null); }} /><span>{m.liveFieldConsent}</span></label>
    <label className="flex min-h-11 items-start gap-3 text-sm"><input className="mt-1 h-5 w-5 shrink-0" type="checkbox" checked={consent === base} disabled={!source || !allowed || disabled || !supportsFollow} onChange={(event) => { const next = event.target.checked && playbackAllowed() ? base : null; consentRef.current = next; setConsent(next); }} /><span>{m.consent}</span></label>
    <label className="flex flex-wrap items-center gap-3 text-xs text-muted">
      <span className="shrink-0">{m.phaseOffset}</span>
      <input type="range" min={-180} max={180} step={5} value={phaseOffsetDeg} disabled={!source || !allowed || disabled} aria-label={m.phaseOffset}
        onChange={(event) => setPhaseOffsetDeg(clampCorticalPhaseOffsetDeg(Number(event.target.value)))} className="min-w-0 flex-1 accent-accent" />
      <span className="w-12 text-right font-mono">{phaseOffsetDeg}°</span>
    </label>
    {!allowed && <p role="status" className="text-sm text-muted">{m.blocked}</p>}
    {source && <><p className="break-all text-sm text-muted">{source.name}</p><AudioPlayer src={source.url} playbackAllowed={allowed && !disabled} showWaveform={false} labels={m}
      onAudioClock={handleAudioClock} onStop={revoke} onPause={revoke} onEnded={revoke}
      renderAnalysis={(analyser, playing) => <div className="space-y-3">
        <QuadratureFieldCanvas active={(localField === base || consent === base) && playing && allowed && !disabled} analyser={analyser} audioClock={readAudioClock} controls={base} phaseOffsetDeg={phaseOffsetDeg} m={m} />
        <Observation analyser={analyser} playing={playing} consent={consent === base && allowed && !disabled} base={base} receive={receive} revoke={revoke} current={current} m={m} />
      </div>} /></>}
  </section>;
}
