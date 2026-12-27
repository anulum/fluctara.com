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
import { planRefused } from "@/lib/api";
import { cymaticsApi } from "@/lib/cymatics/client";
import { CymaticsStreamClient } from "@/lib/cymatics/ws-client";
import { useActiveSharedAudioSource } from "@/lib/shared-audio-player";
import type { ImageControls, ImageOutput } from "@/lib/cymatics/contracts";
import type { Messages } from "@/lib/cymatics/messages";
import { followedControls, observePlaybackPolicy, playbackAllowed, playingFrame } from "@/lib/cymatics/playback";
import { audioClockReading, clampCorticalPhaseOffsetDeg, type AudioClockReader } from "@/lib/visual-dose";

/** Maximum consecutive mid-stream network hiccups absorbed before revoking snapshot sync. */
const MAX_TRANSIENT_HICCUPS = 2;

/** Why the live image ended without the user. */
type FollowFailure = "failed" | "planRequired";

function Observation({ analyser, playing, consent, base, receive, revoke, report, current, m }: {
  analyser: AnalyserNode | null; playing: boolean; consent: boolean; base: ImageControls; report: (failure: FollowFailure | null) => void;
  receive: (output: ImageOutput, base: ImageControls) => void; revoke: () => void; current: () => boolean; m: Messages;
}) {
  const [peak, setPeak] = useState<number | null>(null);
  const [retrying, setRetrying] = useState(false);
  useEffect(() => {
    if (!analyser || !playing || !consent) return;
    const node = analyser;
    const controller = new AbortController();
    const stream = new CymaticsStreamClient();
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
        const detected = await stream.peak(frame, controller.signal);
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
        report(null);
        timer = setTimeout(() => void observe(), 1000);
      } catch (failure) {
        if (!controller.signal.aborted) {
          const refused = planRefused(failure);
          if (!refused && confirmedOnce && transientFailures < MAX_TRANSIENT_HICCUPS) {
            transientFailures += 1;
            setRetrying(true);
            timer = setTimeout(() => void observe(), 250);
          } else {
            setRetrying(false);
            report(refused ? "planRequired" : "failed");
            revoke();
          }
        }
      }
    }
    void observe();
    return () => {
      controller.abort();
      stream.close();
      setRetrying(false);
      if (timer !== null) clearTimeout(timer);
    };
  }, [analyser, playing, consent, base, receive, revoke, report, current]);
  return <div className="space-y-2 text-sm text-muted">
    {playing && !analyser && <p role="status">{m.noAnalyser}</p>}
    <p role="status">{consent && playing ? peak === null ? m.silence : `${m.peak}: ${peak.toFixed(2)} · ${m.following}` : m.stopped}</p>
    {retrying && consent && playing && <p lang="en" translate="no" role="status">{m.retrying}</p>}
  </div>;
}

/** Say why the live image ended, until the person starts it again. */
function EndedNote({ failure, m }: { failure: FollowFailure | null; m: Messages }) {
  return failure === null ? null : <p role="alert" className="text-sm text-muted">{m[failure]}</p>;
}

interface ScopedConsent {
  readonly controls: ImageControls;
  readonly sourceKey: string;
}

/** Keep files local, reuse the shared player, and bind motion/PCM consent strictly to source identity. */
export function AudioFollow({ base, receive, m, disabled }: { base: ImageControls; receive: (output: ImageOutput, base: ImageControls) => void; m: Messages; disabled: boolean }) {
  const [source, setSource] = useState<{ url: string; name: string } | null>(null);
  const [followSharedSourceId, setFollowSharedSourceId] = useState<string | null>(null);
  const activeSharedAudio = useActiveSharedAudioSource();
  const activeSharedId = activeSharedAudio?.playing ? activeSharedAudio.sourceId : null;
  const [consent, setConsent] = useState<ScopedConsent | null>(null);
  const [localField, setLocalField] = useState<ScopedConsent | null>(null);
  // Kept here, because a revoked shared source takes its observation off the page.
  const [failure, setFailure] = useState<FollowFailure | null>(null);
  const [phaseOffsetDeg, setPhaseOffsetDeg] = useState(0);
  const [allowed, setAllowed] = useState(false);
  const audioClockRef = useRef<AudioClockReader | null>(null);
  const sourceRef = useRef<string | null>(null);
  const consentRef = useRef<ScopedConsent | null>(null);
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
    setFollowSharedSourceId(null);
  }, []);
  const usingShared = activeSharedId !== null && followSharedSourceId === activeSharedId;
  const currentSourceKey = usingShared
    ? `shared:${activeSharedId}`
    : source
      ? `file:${source.url}`
      : null;
  const consentActive =
    currentSourceKey !== null &&
    consent !== null &&
    consent.controls === base &&
    consent.sourceKey === currentSourceKey;
  const localFieldActive =
    currentSourceKey !== null &&
    localField !== null &&
    localField.controls === base &&
    localField.sourceKey === currentSourceKey;
  const current = useCallback(
    () =>
      !disabled &&
      currentSourceKey !== null &&
      (usingShared || sourceRef.current === source?.url) &&
      consentRef.current?.controls === base &&
      consentRef.current?.sourceKey === currentSourceKey &&
      playbackAllowed(),
    [disabled, currentSourceKey, usingShared, source?.url, base],
  );
  useEffect(() => {
    if (followSharedSourceId !== null && activeSharedId !== followSharedSourceId) {
      queueMicrotask(() => revoke());
    }
  }, [activeSharedId, followSharedSourceId, revoke]);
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
    <h2 className="text-xl font-semibold">{m.audio}</h2><p lang="en" translate="no" className="text-sm leading-6 text-muted">{m.audioPrivacy}</p>
    <label className="grid gap-2 text-sm"><span>{m.audioFile}</span><input className="min-h-11 max-w-full" type="file" accept="audio/*" disabled={disabled} onChange={(event) => {
      const file = event.target.files?.[0];
      revoke();
      setFailure(null);
      const next = file ? { url: URL.createObjectURL(file), name: file.name } : null;
      sourceRef.current = next?.url ?? null; setSource(next);
    }} /></label>
    <p className="text-sm leading-6 text-muted">{m.mappings}</p>
    {activeSharedAudio && (
      <label className="flex min-h-11 items-start gap-3 text-sm">
        <input
          className="mt-1 h-5 w-5 shrink-0"
          type="checkbox"
          checked={usingShared}
          disabled={!allowed || disabled}
          onChange={(event) => {
            const on = event.target.checked && playbackAllowed() && activeSharedId !== null;
            consentRef.current = null;
            setConsent(null);
            setLocalField(null);
            setFailure(null);
            setFollowSharedSourceId(on ? activeSharedId : null);
          }}
        />
        <span>Follow active session audio ({activeSharedAudio.title})</span>
      </label>
    )}
    <label lang="en" translate="no" className="flex min-h-11 items-start gap-3 text-sm"><input className="mt-1 h-5 w-5 shrink-0" type="checkbox" checked={localFieldActive} disabled={currentSourceKey === null || !allowed || disabled} onChange={(event) => { setLocalField(event.target.checked && playbackAllowed() && currentSourceKey !== null ? { controls: base, sourceKey: currentSourceKey } : null); }} /><span>{m.liveFieldConsent}</span></label>
    <label lang="en" translate="no" className="flex min-h-11 items-start gap-3 text-sm"><input className="mt-1 h-5 w-5 shrink-0" type="checkbox" checked={consentActive} disabled={currentSourceKey === null || !allowed || disabled || !supportsFollow} onChange={(event) => { const next = event.target.checked && playbackAllowed() && currentSourceKey !== null ? { controls: base, sourceKey: currentSourceKey } : null; consentRef.current = next; setConsent(next); }} /><span>{m.consent}</span></label>
    <label className="flex flex-wrap items-center gap-3 text-xs text-muted">
      <span className="shrink-0">{m.phaseOffset}</span>
      <input type="range" min={-180} max={180} step={5} value={phaseOffsetDeg} disabled={currentSourceKey === null || !allowed || disabled} aria-label={m.phaseOffset}
        onChange={(event) => setPhaseOffsetDeg(clampCorticalPhaseOffsetDeg(Number(event.target.value)))} className="min-w-0 flex-1 accent-accent" />
      <span className="w-12 text-right font-mono">{phaseOffsetDeg}°</span>
    </label>
    {!allowed && <p role="status" className="text-sm text-muted">{m.blocked}</p>}
    <EndedNote failure={failure} m={m} />
    {usingShared && activeSharedAudio && (
      <div className="space-y-3">
        <p className="text-sm text-muted">Following active session: {activeSharedAudio.title}</p>
        <QuadratureFieldCanvas active={(localFieldActive || consentActive) && activeSharedAudio.playing && allowed && !disabled} analyser={activeSharedAudio.analyser} audioClock={activeSharedAudio.readClock} controls={base} phaseOffsetDeg={phaseOffsetDeg} m={m} />
        <Observation analyser={activeSharedAudio.analyser} playing={activeSharedAudio.playing} consent={consentActive && allowed && !disabled} base={base} receive={receive} revoke={revoke} report={setFailure} current={current} m={m} />
      </div>
    )}
    {!usingShared && source && <><p className="break-all text-sm text-muted">{source.name}</p><AudioPlayer src={source.url} playbackAllowed={allowed && !disabled} showWaveform={false} labels={m}
      onAudioClock={handleAudioClock} onStop={revoke} onPause={revoke} onEnded={revoke}
      renderAnalysis={(analyser, playing) => <div className="space-y-3">
        <QuadratureFieldCanvas active={(localFieldActive || consentActive) && playing && allowed && !disabled} analyser={analyser} audioClock={readAudioClock} controls={base} phaseOffsetDeg={phaseOffsetDeg} m={m} />
        <Observation analyser={analyser} playing={playing} consent={consentActive && allowed && !disabled} base={base} receive={receive} revoke={revoke} report={setFailure} current={current} m={m} />
      </div>} /></>}
  </section>;
}
