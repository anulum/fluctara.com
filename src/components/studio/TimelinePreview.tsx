// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Explicit saved-revision Studio transport
"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { SignalVisuals } from "@/components/visuals/SignalVisuals";
import { ListeningAllowance } from "@/components/ListeningAllowance";
import { ListeningClient, type ListeningLease } from "@/lib/listening-client";
import { createSessionPlayer, type SessionPlayer } from "@/lib/session-player";
import { compileStudioTimeline, StudioTimelineRefusal, type StudioTimelineContent } from "@/lib/studio-timeline";
import type { StudioProjectRevision } from "@/lib/studio-projects";

/** Own one real player, retaining its immutable revision while subsequent drafts change. */
export function TimelinePreview({ revision, selectedFrame, owner }: {
  revision: StudioProjectRevision<StudioTimelineContent> | null; selectedFrame: number | null;
  owner?: string;
}) {
  const listening = useMemo(() => new ListeningClient(owner), [owner]);
  const lease = useRef<ListeningLease | null>(null);
  const intent = useRef<{ identity: string; id: string } | null>(null);
  const player = useRef<SessionPlayer | null>(null);
  const observation = useCallback(() => player.current?.getObservationSource() ?? null, []);
  const epoch = useRef(0);
  const activeRate = useRef(44100);
  const [activeFrames, setActiveFrames] = useState(0);
  const [active, setActive] = useState<number | null>(null);
  const [paused, setPaused] = useState(false);
  const [busy, setBusy] = useState(false);
  const [position, setPosition] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const cancellations = useRef(new Set<ListeningLease>());
  const account = useRef(listening);
  const mounted = useRef(false);
  const [cancellationState, setCancellationState] = useState({ account: listening, count: 0 });
  const unconfirmedCancellations = cancellationState.account === listening ? cancellationState.count : 0;
  /** Retry the same reservation when either cancellation or its allowance refresh is uncertain. */
  const release = useCallback(async (owned: ListeningLease) => {
    try { await owned.cancel(); cancellations.current.delete(owned); }
    catch { if (account.current === listening) cancellations.current.add(owned); }
    finally {
      if (mounted.current && account.current === listening) setCancellationState({ account: listening, count: cancellations.current.size });
    }
  }, [listening]);
  /** Release an unstarted reservation and close only the transport owned by this mount. */
  const dispose = useCallback(() => {
    const owned = lease.current; lease.current = null;
    if (owned) void release(owned);
    player.current?.dispose(); player.current = null;
  }, [release]);
  useEffect(() => {
    account.current = listening; mounted.current = true;
    cancellations.current.clear();
    const ownedEpoch = epoch;
    return () => { mounted.current = false; ownedEpoch.current++; intent.current = null; dispose(); };
  }, [dispose, listening]);

  /** Admit the complete saved composition before replacing the current transport. */
  const play = async (revision: StudioProjectRevision<StudioTimelineContent>) => {
    const saved = structuredClone(revision);
    let compiled: ReturnType<typeof compileStudioTimeline>;
    try { compiled = compileStudioTimeline(saved.content); }
    catch (failure) { setError(failure instanceof StudioTimelineRefusal ? failure.message : "The saved timeline could not be validated. Check its scene parameters."); return; }
    if (!owner) { setError("Sign in to play a saved timeline."); return; }
    const token = ++epoch.current;
    setBusy(true); setError(null);
    let replaced = false;
    try {
      const identity = `${saved.project_id}.r${saved.revision}.${saved.sha256}`;
      if (intent.current?.identity !== identity) intent.current = { identity, id: crypto.randomUUID() };
      const durationS = compiled.plan.scenes.reduce((sum, scene) => sum + scene.durationMs, 0) / 1000;
      const admitted = await listening.local(intent.current.id, identity, durationS);
      if (epoch.current !== token) { await release(admitted); return; }
      dispose(); replaced = true; lease.current = admitted;
      setActive(null); setPaused(false);
      let confirmed = false;
      /** Count audible completion once even if a short composition ends during start. */
      const confirm = () => {
        if (confirmed) return;
        confirmed = true;
        void admitted.started().catch(() => {
          if (player.current === next) setError("Audio is playing; listening allowance could not be refreshed.");
        });
      };
      const next: SessionPlayer = createSessionPlayer(compiled.plan, {
        sceneVolume: compiled.sceneVolume,
        contextFactory: () => {
          const context = new AudioContext({ sampleRate: saved.content.sample_rate_hz });
          if (context.sampleRate !== saved.content.sample_rate_hz) { void context.close(); throw new Error("This device cannot play the authored sample rate."); }
          return context;
        },
        onPosition: value => { if (player.current === next) setPosition(Math.round(value.totalElapsedMs * saved.content.sample_rate_hz / 1000)); },
        onEnded: () => { if (player.current === next) { confirm(); dispose(); setActive(null); setPaused(false); } },
      });
      player.current = next; activeRate.current = saved.content.sample_rate_hz;
      setActiveFrames(saved.content.scenes.reduce((sum, scene) => sum + scene.duration_frames, 0));
      await next.start();
      if (epoch.current === token && player.current === next) {
        intent.current = null;
        confirm();
        setActive(saved.revision);
      }
    } catch {
      if (epoch.current === token) {
        if (replaced) { intent.current = null; dispose(); setActive(null); }
        setError("Timeline playback could not start. Check your listening allowance, connection and audio device.");
      }
    } finally { if (epoch.current === token) setBusy(false); }
  };

  /** Keep transport failures visible and stop the affected player instead of hiding them. */
  const transport = async (action: (current: SessionPlayer) => Promise<unknown>) => {
    const current = player.current, token = epoch.current;
    if (!current) return;
    setBusy(true); setError(null);
    try { await action(current); if (epoch.current === token) setPaused(current.isPaused); }
    catch { if (epoch.current === token) { dispose(); setActive(null); setError("Timeline transport failed. Stop and play the saved timeline again."); } }
    finally { if (epoch.current === token) setBusy(false); }
  };
  const seekFrame = selectedFrame !== null && Number.isSafeInteger(selectedFrame) && selectedFrame >= 0 && selectedFrame < activeFrames ? selectedFrame : null;
  return <section data-audio-workspace aria-label="Timeline playback" className="mt-5 rounded border border-border p-3">
    <p role="status" aria-label="Timeline transport">{active === null ? "No timeline playing" : `Playing saved revision ${active} · frame ${position}${paused ? " · paused" : ""}`}</p>
    <ListeningAllowance client={listening}/>
    <div className="mt-3 flex flex-wrap gap-3">
      <button type="button" disabled={!revision || busy || unconfirmedCancellations > 0} onClick={revision ? () => void play(revision) : undefined}>Play saved timeline{revision ? ` r${revision.revision}` : ""}</button>
      <button type="button" disabled={active === null || busy} onClick={() => void transport(current => paused ? current.resume() : current.pause())}>{paused ? "Resume timeline" : "Pause timeline"}</button>
      <button type="button" disabled={active === null || busy || seekFrame === null} onClick={seekFrame === null ? undefined : () => void transport(current => current.seek(seekFrame * 1000 / activeRate.current))}>Seek to inspected frame</button>
      <button type="button" disabled={!busy && active === null} onClick={() => { epoch.current++; intent.current = null; dispose(); setActive(null); setBusy(false); setPaused(false); }}>Stop timeline</button>
    </div>
    {error && <p role="alert">{error}</p>}
    {unconfirmedCancellations > 0 && <div>
      <p role="alert">The reservation cancellation or allowance update could not be confirmed. Retry before starting another timeline.</p>
      <button type="button" onClick={() => { for (const owned of cancellations.current) void release(owned); }}>Retry allowance update</button>
    </div>}
    <SignalVisuals key={owner} source={observation}/>
    <p className="mt-3 text-sm text-muted">Playback retains the revision shown above while you edit. Play a saved revision to apply changes. Stereo identity route; ambient unavailable. Signal visuals observe the current playback without changing it.</p>
  </section>;
}
