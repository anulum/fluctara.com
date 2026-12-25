// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Wired continuous sleep audio synthesis and gated 24-hour TMR workspace

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ListeningClient, type ListeningLease } from "@/lib/listening-client";
import { SleepClient } from "@/lib/sleep/client";
import { SLEEP_AUDIO_MODES, TMR_CUES, TMR_MODES } from "@/lib/sleep/contracts";
import type {
  RenderedSleepAudio,
  SleepAudioMode,
  TmrCueId,
  TmrMode,
  TmrOverview,
} from "@/lib/sleep/contracts";
import type { Messages } from "@/lib/sleep/messages";

const DEFAULT_SLICE_SECONDS = 30;

interface PlaybackProgress {
  mode: SleepAudioMode;
  totalSeconds: number;
  playedOffsetSeconds: number;
  currentSliceSeconds: number;
  slicesRendered: number;
  peak: string;
  evidenceClass: string;
  leased: boolean;
  completed: boolean;
  prefetchedNext: boolean;
}

interface ActivePlaybackSession {
  runId: number;
  mode: SleepAudioMode;
  totalSeconds: number;
  chunkSeconds: number;
  nextOffsetSeconds: number;
  slicesRendered: number;
  admissionId: string | undefined;
  lease: ListeningLease | null;
  leaseStarted: boolean;
  controller: AbortController;
  lastPeakDbfs: string;
  lastEvidenceClass: string;
  prefetchedOffset: number | null;
  prefetchedPromise: Promise<RenderedSleepAudio> | null;
}

function swallow(): void {
  // Intentionally ignore best-effort cleanup or browser autoplay rejections.
}

function triggerPlay(el: HTMLAudioElement): void {
  void Promise.resolve(el.play()).catch(swallow);
}

/** Wired continuous sleep-audio player (listening-lease metered) and stateful 24-hour TMR workflow. */
export function SleepAudioAndTmr({ account, m, sliceSeconds = DEFAULT_SLICE_SECONDS }: {
  /** Authenticated account owning TMR plans and listening leases. */ account: string;
  /** Current translated labels. */ m: Messages;
  /** Bounded per-slice synthesis length in seconds (0.25..60, default 30 s). */ sliceSeconds?: number;
}) {
  const client = useMemo(() => new SleepClient(account), [account]);
  const listening = useMemo(() => new ListeningClient(account), [account]);
  const boundedSlice = Math.min(Math.max(0.25, sliceSeconds), 60);

  const [loadedAccount, setLoadedAccount] = useState(account);
  const [tmr, setTmr] = useState<TmrOverview | null>(null);
  const [audioMode, setAudioMode] = useState<SleepAudioMode>("sleep_induction");
  const [durationMin, setDurationMin] = useState(20);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [audioMeta, setAudioMeta] = useState<{ peak: string; evidenceClass: string; leased: boolean } | null>(null);
  const [playback, setPlayback] = useState<PlaybackProgress | null>(null);
  const [statusNote, setStatusNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [startingAudio, setStartingAudio] = useState(false);
  const [error, setError] = useState(false);

  // Kept collapsed until clicked so default mount never exposes unrequested textboxes or checkboxes.
  const [creating, setCreating] = useState(false);
  const [topic, setTopic] = useState("");
  const [cueId, setCueId] = useState<TmrCueId>("soft_chime_c4");
  const [replayMode, setReplayMode] = useState<TmrMode>("gated_eeg");
  const [openLoopOptIn, setOpenLoopOptIn] = useState(false);
  const [openLoopAck, setOpenLoopAck] = useState(false);

  const [selectedId, setSelectedId] = useState("");
  const [recallNotes, setRecallNotes] = useState("");
  const [confidence, setConfidence] = useState(3);
  const [disrupted, setDisrupted] = useState(false);

  const activeUrl = useRef<string | null>(null);
  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const autoplayNextRef = useRef(false);
  const playbackRef = useRef<ActivePlaybackSession | null>(null);
  const runIdRef = useRef(0);
  const tmrControllerRef = useRef<AbortController | null>(null);

  const haltAudioElement = useCallback(() => {
    autoplayNextRef.current = false;
    const el = audioElRef.current;
    if (el) {
      el.pause();
      el.removeAttribute("src");
    }
    if (activeUrl.current) {
      URL.revokeObjectURL(activeUrl.current);
      activeUrl.current = null;
    }
    setAudioUrl(null);
  }, []);

  const attachAudioBlob = useCallback((blob: Blob, autoplay = false) => {
    autoplayNextRef.current = autoplay;
    const nextUrl = URL.createObjectURL(blob);
    if (activeUrl.current) URL.revokeObjectURL(activeUrl.current);
    activeUrl.current = nextUrl;
    setAudioUrl(nextUrl);
  }, []);

  const bindAudioElement = useCallback((el: HTMLAudioElement | null) => {
    audioElRef.current = el;
    if (el && autoplayNextRef.current) {
      autoplayNextRef.current = false;
      triggerPlay(el);
    }
  }, []);

  const stopPlayback = useCallback((notice: string | null) => {
    runIdRef.current += 1;
    const session = playbackRef.current;
    playbackRef.current = null;
    if (session) {
      session.controller.abort();
      session.prefetchedPromise = null;
      session.prefetchedOffset = null;
      if (session.lease) {
        void (session.leaseStarted ? listening.refresh() : session.lease.cancel()).catch(swallow);
      }
    }
    haltAudioElement();
    setPlayback(null);
    setAudioMeta(null);
    setStartingAudio(false);
    setStatusNote(notice);
  }, [haltAudioElement, listening]);

  const scheduleSinglePrefetch = useCallback((session: ActivePlaybackSession, currentProgress: PlaybackProgress) => {
    if (session.nextOffsetSeconds >= session.totalSeconds) return;
    const offset = session.nextOffsetSeconds;
    const chunk = Number(Math.min(session.chunkSeconds, session.totalSeconds - offset).toFixed(3));
    session.prefetchedOffset = offset;
    const promise = client.renderSleepAudio({
      session_type: session.mode,
      duration_seconds: session.totalSeconds,
      offset_seconds: offset,
      chunk_seconds: chunk,
    }, session.controller.signal, session.admissionId);
    session.prefetchedPromise = promise;
    void promise.then(() => {
      setPlayback({ ...currentProgress, prefetchedNext: true });
    }, swallow);
  }, [client]);

  if (loadedAccount !== account) {
    setLoadedAccount(account);
    setTmr(null);
    setSelectedId("");
    setError(false);
  }

  const loadTmrPlans = useCallback(() => {
    tmrControllerRef.current?.abort();
    const controller = new AbortController();
    tmrControllerRef.current = controller;
    setError(false);
    void client.loadTmr(controller.signal).then(setTmr, () => {
      if (!controller.signal.aborted) setError(true);
    });
  }, [client]);

  useEffect(() => () => {
    tmrControllerRef.current?.abort();
    stopPlayback(null);
  }, [account, stopPlayback]);

  const selectedPlan = tmr?.plans.find((plan) => plan.plan_id === selectedId) ?? null;
  const openLoopBlocked = replayMode === "open_loop" && (!openLoopOptIn || !openLoopAck);

  const renderProgramme = async () => {
    stopPlayback(null);
    const runId = ++runIdRef.current;
    const controller = new AbortController();
    const totalSeconds = durationMin * 60;
    const firstChunk = Number(Math.min(boundedSlice, totalSeconds).toFixed(3));
    const session: ActivePlaybackSession = {
      runId,
      mode: audioMode,
      totalSeconds,
      chunkSeconds: boundedSlice,
      nextOffsetSeconds: 0,
      slicesRendered: 0,
      admissionId: undefined,
      lease: null,
      leaseStarted: false,
      controller,
      lastPeakDbfs: "",
      lastEvidenceClass: "",
      prefetchedOffset: null,
      prefetchedPromise: null,
    };
    playbackRef.current = session;
    setStartingAudio(true);
    setError(false);
    setStatusNote(null);

    try {
      try {
        const lease = await listening.local(`sleep-${crypto.randomUUID()}`, `sleep-${audioMode}`, totalSeconds);
        if (controller.signal.aborted) {
          void lease.cancel().catch(swallow);
          return;
        }
        session.lease = lease;
        session.admissionId = lease.admissionId;
      } catch {
        session.lease = null;
        session.admissionId = undefined;
      }

      const rendered = await client.renderSleepAudio({
        session_type: audioMode,
        duration_seconds: totalSeconds,
        offset_seconds: 0,
        chunk_seconds: firstChunk,
      }, controller.signal, session.admissionId);

      if (session.lease) {
        await session.lease.started();
        session.leaseStarted = true;
      }
      if (controller.signal.aborted) return;

      session.slicesRendered = 1;
      session.nextOffsetSeconds = Number(Math.min(totalSeconds, rendered.sliceSeconds).toFixed(3));
      session.lastPeakDbfs = rendered.peakDbfs;
      session.lastEvidenceClass = rendered.evidenceClass;
      attachAudioBlob(rendered.blob, true);
      setAudioMeta({ peak: rendered.peakDbfs, evidenceClass: rendered.evidenceClass, leased: Boolean(session.admissionId) });
      const initialProgress: PlaybackProgress = {
        mode: audioMode,
        totalSeconds,
        playedOffsetSeconds: 0,
        currentSliceSeconds: rendered.sliceSeconds,
        slicesRendered: 1,
        peak: rendered.peakDbfs,
        evidenceClass: rendered.evidenceClass,
        leased: Boolean(session.admissionId),
        completed: false,
        prefetchedNext: false,
      };
      setPlayback(initialProgress);
      scheduleSinglePrefetch(session, initialProgress);
    } catch {
      if (session.lease && !session.leaseStarted) {
        void session.lease.cancel().catch(swallow);
      }
      if (playbackRef.current?.runId === runId) {
        playbackRef.current = null;
        setError(true);
      }
    } finally {
      if (runIdRef.current === runId) setStartingAudio(false);
    }
  };

  const handleAudioEnded = async () => {
    const session = playbackRef.current;
    if (!session) return;
    const { runId } = session;

    if (session.nextOffsetSeconds >= session.totalSeconds) {
      const completedSummary: PlaybackProgress = {
        mode: session.mode,
        totalSeconds: session.totalSeconds,
        playedOffsetSeconds: session.totalSeconds,
        currentSliceSeconds: 0,
        slicesRendered: session.slicesRendered,
        peak: session.lastPeakDbfs,
        evidenceClass: session.lastEvidenceClass,
        leased: Boolean(session.admissionId),
        completed: true,
        prefetchedNext: false,
      };
      playbackRef.current = null;
      haltAudioElement();
      if (session.lease) void listening.refresh().catch(swallow);
      setPlayback(completedSummary);
      setAudioMeta(null);
      return;
    }

    const offset = session.nextOffsetSeconds;
    const pending = session.prefetchedPromise;
    if (!pending) return;
    session.prefetchedPromise = null;
    session.prefetchedOffset = null;

    try {
      const rendered = await pending;

      session.slicesRendered += 1;
      session.nextOffsetSeconds = Number(Math.min(session.totalSeconds, offset + rendered.sliceSeconds).toFixed(3));
      session.lastPeakDbfs = rendered.peakDbfs;
      session.lastEvidenceClass = rendered.evidenceClass;
      attachAudioBlob(rendered.blob, true);
      setAudioMeta({ peak: rendered.peakDbfs, evidenceClass: rendered.evidenceClass, leased: Boolean(session.admissionId) });
      const nextProgress: PlaybackProgress = {
        mode: session.mode,
        totalSeconds: session.totalSeconds,
        playedOffsetSeconds: offset,
        currentSliceSeconds: rendered.sliceSeconds,
        slicesRendered: session.slicesRendered,
        peak: rendered.peakDbfs,
        evidenceClass: rendered.evidenceClass,
        leased: Boolean(session.admissionId),
        completed: false,
        prefetchedNext: false,
      };
      setPlayback(nextProgress);
      scheduleSinglePrefetch(session, nextProgress);
    } catch {
      if (playbackRef.current?.runId === runId) {
        stopPlayback(null);
        setError(true);
      }
    }
  };

  /** Daytime cue audition never invokes the overnight EEG sleep-stage gate. */
  const auditionDaytimeCue = async (cue: TmrCueId) => {
    stopPlayback(null);
    const controller = new AbortController();
    setBusy(true); setError(false);
    try {
      const rendered = await client.renderSleepAudio({
        session_type: "tmr_cue",
        cue_id: cue,
        cue_context: "daytime_audition",
      }, controller.signal);
      attachAudioBlob(rendered.blob);
      setAudioMeta({ peak: rendered.peakDbfs, evidenceClass: rendered.evidenceClass, leased: false });
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  };

  /** Deliver a consent-bound open-loop overnight cue tied to the saved owner plan. */
  const deliverOpenLoopCue = async (planId: string, cue: TmrCueId, optIn: boolean, ack: boolean) => {
    stopPlayback(null);
    const controller = new AbortController();
    setBusy(true); setError(false);
    try {
      const rendered = await client.renderSleepAudio({
        session_type: "tmr_cue",
        plan_id: planId,
        cue_id: cue,
        cue_context: "open_loop_sleep",
        open_loop_opt_in: optIn,
        open_loop_warning_acknowledged: ack,
      }, controller.signal);
      attachAudioBlob(rendered.blob);
      setAudioMeta({ peak: rendered.peakDbfs, evidenceClass: rendered.evidenceClass, leased: false });
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  };

  const createPlan = async () => {
    const controller = new AbortController();
    setBusy(true); setError(false);
    try {
      const created = await client.createTmrPlan({
        cue_id: cueId,
        learning_label: topic,
        mode: replayMode,
        open_loop_opt_in: openLoopOptIn,
        open_loop_warning_acknowledged: openLoopAck,
      }, controller.signal);
      const next = await client.loadTmr(controller.signal);
      setTmr(next);
      setSelectedId(created.plan_id);
        setCreating(false);
      setTopic("");
      setReplayMode("gated_eeg");
      setOpenLoopOptIn(false);
      setOpenLoopAck(false);
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  };

  const saveRecall = async (planId: string) => {
    const controller = new AbortController();
    setBusy(true); setError(false);
    try {
      await client.logTmrRecall(planId, recallNotes, confidence, disrupted, controller.signal);
      setTmr(await client.loadTmr(controller.signal));
      setRecallNotes("");
      setConfidence(3);
      setDisrupted(false);
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  };

  const removePlan = async (planId: string) => {
    const controller = new AbortController();
    setBusy(true); setError(false);
    try {
      await client.deleteTmrPlan(planId, controller.signal);
      setTmr(await client.loadTmr(controller.signal));
      setSelectedId("");
      } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  };

  const canStopAudio = startingAudio || audioUrl !== null;

  return <section aria-label={m.audioTitle} className="space-y-5 rounded-xl border border-border bg-surface p-5">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="text-xl font-semibold">{m.audioTitle}</h2>
      <span className="inline-flex items-center rounded-full border border-amber-500/60 bg-amber-500/10 px-2.5 py-0.5 text-xs font-medium text-amber-300">
        {m.evidenceContested}
      </span>
    </div>
    <p lang="en" translate="no" className="text-sm text-muted">{m.tmrCapsSummary}</p>
    {error && <p role="alert">{m.audioError}</p>}

    <div className="flex flex-wrap items-end gap-3">
      <label className="min-w-0 max-w-full">
        {m.audioMode}
        <select
          className="mt-1 block min-h-11 rounded border border-border p-2"
          value={audioMode}
          disabled={busy || startingAudio}
          onChange={(event) => setAudioMode(event.target.value as SleepAudioMode)}
        >
          {SLEEP_AUDIO_MODES.map((mode) => <option key={mode} value={mode}>{m[mode]}</option>)}
        </select>
      </label>
      <label className="min-w-0 max-w-full">
        {m.audioDuration}
        <select
          className="mt-1 block min-h-11 rounded border border-border p-2"
          value={durationMin}
          disabled={busy || startingAudio}
          onChange={(event) => setDurationMin(Number(event.target.value))}
        >
          {[10, 20, 60, 120, 480].map((min) => <option key={min} value={min}>{min}</option>)}
        </select>
      </label>
      <button
        type="button"
        className="min-h-11 rounded border border-border px-4"
        disabled={busy || startingAudio}
        onClick={() => { void renderProgramme(); }}
      >
        {m.audioRender}
      </button>
      {canStopAudio && <button
        type="button"
        className="min-h-11 rounded border border-border px-4"
        onClick={() => stopPlayback(m.audioCancelled)}
      >
        {m.audioStop}
      </button>}
    </div>

    {playback && <p role="status" className="text-xs text-muted">
      {playback.completed
        ? `${m.audioCompleted} (${playback.slicesRendered} · ${playback.totalSeconds} s)`
        : `${m.audioProgress} #${playback.slicesRendered} · ${playback.playedOffsetSeconds}–${Math.min(playback.totalSeconds, Number((playback.playedOffsetSeconds + playback.currentSliceSeconds).toFixed(3)))} s / ${playback.totalSeconds} s${playback.prefetchedNext ? ` · ${m.audioPrefetching}` : ""}`}
    </p>}

    {statusNote && <p role="status" className="text-xs text-amber-300">{statusNote}</p>}

    {audioUrl && <div className="space-y-1">
      <audio
        key={audioUrl}
        ref={bindAudioElement}
        controls
        src={audioUrl}
        onEnded={() => { void handleAudioEnded(); }}
        className="w-full"
      />
      {audioMeta && <p className="text-xs text-muted">
        {audioMeta.leased ? m.audioLeaseActive : m.audioLeaseDirect} · {audioMeta.peak} dBFS · {audioMeta.evidenceClass}
      </p>}
    </div>}

    <div className="space-y-3 border-t border-border pt-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-lg font-medium">{m.tmrHeading}</h3>
        <div className="flex flex-wrap gap-2">
          {!tmr && <button
            type="button"
            className="min-h-11 rounded border border-border px-3"
            disabled={busy}
            onClick={loadTmrPlans}
          >
            {m.tmrLoadPlans}
          </button>}
          <button
            type="button"
            className="min-h-11 rounded border border-border px-3"
            disabled={busy}
            onClick={() => setCreating((open) => !open)}
          >
            {creating ? m.tmrCancelNew : m.tmrNewPlan}
          </button>
        </div>
      </div>

      {creating && <form
        className="space-y-3 rounded-lg border border-border p-4"
        onSubmit={(event) => { event.preventDefault(); void createPlan(); }}
      >
        <label className="block">
          {m.tmrTopic}
          <input
            type="text"
            value={topic}
            maxLength={160}
            disabled={busy}
            onChange={(event) => setTopic(event.target.value)}
            className="mt-1 block min-h-11 w-full rounded border border-border p-2"
          />
        </label>
        <div className="flex flex-wrap gap-3">
          <label className="min-w-0 max-w-full">
            {m.tmrCuePreset}
            <select
              className="mt-1 block min-h-11 rounded border border-border p-2"
              value={cueId}
              disabled={busy}
              onChange={(event) => setCueId(event.target.value as TmrCueId)}
            >
              {TMR_CUES.map((id) => <option key={id} value={id}>{tmr?.cues.find((c) => c.cue_id === id)?.label ?? id}</option>)}
            </select>
          </label>
          <label className="min-w-0 max-w-full">
            {m.tmrMode}
            <select
              className="mt-1 block min-h-11 rounded border border-border p-2"
              value={replayMode}
              disabled={busy}
              onChange={(event) => {
                const next = event.target.value as TmrMode;
                setReplayMode(next);
                if (next !== "open_loop") { setOpenLoopOptIn(false); setOpenLoopAck(false); }
              }}
            >
              {TMR_MODES.map((mode) => <option key={mode} value={mode}>{mode === "gated_eeg" ? m.tmrGatedMode : m.tmrOpenLoopMode}</option>)}
            </select>
          </label>
        </div>

        {replayMode === "open_loop" && <div lang="en" translate="no" className="space-y-2 rounded border border-amber-500/60 bg-amber-500/10 p-3 text-sm">
          <p role="alert">{tmr?.open_loop_warning}</p>
          <label className="flex min-h-11 items-center gap-2">
            <input type="checkbox" checked={openLoopOptIn} disabled={busy} onChange={(event) => setOpenLoopOptIn(event.target.checked)} />
            {m.tmrOpenLoopOptIn}
          </label>
          <label className="flex min-h-11 items-center gap-2">
            <input type="checkbox" checked={openLoopAck} disabled={busy} onChange={(event) => setOpenLoopAck(event.target.checked)} />
            {m.tmrOpenLoopAck}
          </label>
        </div>}

        <button type="submit" className="min-h-11 rounded border border-border px-4" disabled={busy || !topic.trim() || openLoopBlocked}>
          {m.tmrCreatePlan}
        </button>
      </form>}

      {tmr && !tmr.plans.length && <p className="text-sm text-muted">{m.tmrEmpty}</p>}
      {tmr && tmr.plans.length > 0 && <label className="block">
        {m.tmrChoosePlan}
        <select
          className="mt-1 block min-h-11 max-w-full rounded border border-border p-2"
          value={selectedId}
          disabled={busy}
          onChange={(event) => { setSelectedId(event.target.value); }}
        >
          <option value="">{m.select}</option>
          {tmr.plans.map((plan) => <option key={plan.plan_id} value={plan.plan_id}>{plan.learning_label} · {plan.mode}</option>)}
        </select>
      </label>}

      {selectedPlan && <article aria-label={selectedPlan.learning_label} className="space-y-3 rounded-lg border border-border p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <strong>{selectedPlan.learning_label}</strong>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className="min-h-11 rounded border border-border px-3"
              disabled={busy}
              onClick={() => { void auditionDaytimeCue(selectedPlan.cue_id); }}
            >
              {m.tmrAuditionCue}
            </button>
            {selectedPlan.mode === "open_loop" && <button
              type="button"
              className="min-h-11 rounded border border-border px-3"
              disabled={busy}
              onClick={() => { void deliverOpenLoopCue(selectedPlan.plan_id, selectedPlan.cue_id, selectedPlan.open_loop_opt_in, selectedPlan.open_loop_warning_acknowledged); }}
            >
              {m.tmrOvernightOpenLoopDeliver}
            </button>}
            <button type="button" className="min-h-11 rounded border border-border px-3" disabled={busy} onClick={() => { void removePlan(selectedPlan.plan_id); }}>
              {m.tmrDeletePlan}
            </button>
          </div>
        </div>
        {selectedPlan.mode === "gated_eeg" && <p role="status" className="text-xs text-muted">
          <span lang="en" translate="no">{m.tmrGatedRequiresLiveEeg}</span>
        </p>}
        {selectedPlan.open_loop_warning && <p role="status" className="text-xs text-amber-300"><span lang="en" translate="no">{selectedPlan.open_loop_warning}</span></p>}
        <form className="space-y-2" onSubmit={(event) => { event.preventDefault(); void saveRecall(selectedPlan.plan_id); }}>
          <label className="block">
            {m.tmrRecallNotes}
            <textarea
              rows={3}
              value={recallNotes}
              maxLength={8000}
              disabled={busy}
              onChange={(event) => setRecallNotes(event.target.value)}
              className="mt-1 block w-full rounded border border-border p-2"
            />
          </label>
          <div className="flex flex-wrap items-center gap-3">
            <label>
              {m.tmrConfidence}
              <select className="ml-2 min-h-11 rounded border border-border p-2" value={confidence} disabled={busy} onChange={(event) => setConfidence(Number(event.target.value))}>
                {[1, 2, 3, 4, 5].map((rating) => <option key={rating} value={rating}>{rating}</option>)}
              </select>
            </label>
            <label className="flex min-h-11 items-center gap-2">
              <input type="checkbox" checked={disrupted} disabled={busy} onChange={(event) => setDisrupted(event.target.checked)} />
              {m.tmrDisrupted}
            </label>
            <button type="submit" className="min-h-11 rounded border border-border px-4" disabled={busy}>{m.tmrLogRecall}</button>
          </div>
        </form>
        {selectedPlan.recall_logs.length === 0 ? <p className="text-sm text-muted">{m.tmrRecallEmpty}</p>
          : <ul className="space-y-1 text-sm">{selectedPlan.recall_logs.map((entry) => <li key={entry.log_id}>{entry.confidence_rating}/5 · {entry.recall_notes}</li>)}</ul>}
      </article>}
    </div>
  </section>;
}
