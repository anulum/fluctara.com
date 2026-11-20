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
import { ChannelRouteError, type ChannelRouteV1 } from "@/lib/channel-route";
import type { ReadPlaybackSignal } from "@/lib/inspection/signal";
import { SignalInspector } from "@/components/inspection/SignalInspector";
import { AmbientControls } from "@/components/ambient/AmbientControls";
import type { AmbientPlanConfigV1 } from "@/lib/ambient/bed-adapter";
import type { AmbientStatus } from "@/lib/ambient/controller";
import type { BedAdmission } from "@/lib/ambient/headroom";
import { TimelineRouteControls } from "./TimelineRouteControls";
import { useAudioSession } from "@/lib/audio-session-bus";

/** Inputs owned by the current account's Studio editor. */
interface TimelinePreviewProps {
  revision: StudioProjectRevision<StudioTimelineContent> | null; selectedFrame: number | null;
  owner?: string;
  draft?: StudioTimelineContent;
  onEditScene?: (sceneId: string) => void;
}

/** Remount account-owned transport state when identity changes, preserving one player per account mount. */
export function TimelinePreview(props: TimelinePreviewProps) {
  return <OwnedTimelinePreview key={props.owner} {...props}/>;
}

/** Own one real player, retaining its immutable revision while subsequent drafts change. */
function OwnedTimelinePreview({ revision, selectedFrame, owner, draft, onEditScene }: TimelinePreviewProps) {
  const listening = useMemo(() => new ListeningClient(owner), [owner]);
  const lease = useRef<ListeningLease | null>(null);
  const intent = useRef<{ identity: string; id: string } | null>(null);
  const player = useRef<SessionPlayer | null>(null);
  const activeRecord = useRef<{ account: ListeningClient; player: SessionPlayer; revision: StudioProjectRevision<StudioTimelineContent> } | null>(null);
  const observation = useCallback(() => player.current?.getObservationSource() ?? null, []);
  const epoch = useRef(0);
  const activeRate = useRef(44100);
  const [activeFrames, setActiveFrames] = useState(0);
  const [active, setActive] = useState<number | null>(null);
  const [paused, setPaused] = useState(false);
  /** Title and sample rate of the revision that is playing, for the lock screen. */
  const [playingMeta, setPlayingMeta] = useState<{ title: string; rate: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [position, setPosition] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [routeRefusal, setRouteRefusal] = useState<string | null>(null);
  const [routeContext, setRouteContext] = useState(0);
  const [ambientStatus, setAmbientStatus] = useState<AmbientStatus | null>(null);
  const [ambientAdmission, setAmbientAdmission] = useState<BedAdmission | null>(null);
  const ambientConfig = useRef<AmbientPlanConfigV1 | null>(null);
  const cancellations = useRef(new Set<ListeningLease>());
  const account = useRef(listening);
  const mounted = useRef(false);
  const readSignal = useCallback<ReadPlaybackSignal>(page => {
    const current = player.current, record = activeRecord.current;
    if (!current || !record || record.player !== current || record.account !== listening || account.current !== listening || !lease.current) return null;
    const graph = current.getSignalGraph(page);
    return graph ? { graph, revision: record.revision, latency: current.getOutputLatency(), admission: "local-listening-lease" } : null;
  }, [listening]);
  // The account key remounts this entire owner, including its private cancellation set.
  const [unconfirmedCancellations, setUnconfirmedCancellations] = useState(0);
  /** Retry the same reservation when either cancellation or its allowance refresh is uncertain. */
  const release = useCallback(async (owned: ListeningLease) => {
    try { await owned.cancel(); cancellations.current.delete(owned); }
    catch { cancellations.current.add(owned); }
    finally {
      if (mounted.current) setUnconfirmedCancellations(cancellations.current.size);
    }
  }, []);
  /** Release an unstarted reservation and close only the transport owned by this mount. */
  const dispose = useCallback(() => {
    const owned = lease.current; lease.current = null;
    if (owned) void release(owned);
    player.current?.dispose(); player.current = null;
    activeRecord.current = null;
    setAmbientStatus(null); setAmbientAdmission(null);
  }, [release]);
  const applyAmbient = useCallback((nextConfig: AmbientPlanConfigV1 | null) => {
    ambientConfig.current = nextConfig;
    player.current?.setAmbient(nextConfig);
  }, []);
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
      setActive(null); setPaused(false); setRouteRefusal(null);
      let confirmed = false;
      /** Count audible completion once even if a short composition ends during start. */
      const confirm = () => {
        if (confirmed) return;
        confirmed = true;
        void admitted.started().catch(() => {
          if (player.current === next) setError("Audio is playing; listening allowance could not be refreshed.");
        });
      };
      const planToPlay = ambientConfig.current ? { ...compiled.plan, ambient: ambientConfig.current } : compiled.plan;
      const next: SessionPlayer = createSessionPlayer(planToPlay, {
        sceneVolume: compiled.sceneVolume,
        listeningAdmissionId: admitted.admissionId,
        onAmbientStatus: setAmbientStatus,
        onAmbientAdmission: setAmbientAdmission,
        contextFactory: () => {
          const context = new AudioContext({ sampleRate: saved.content.sample_rate_hz });
          if (context.sampleRate !== saved.content.sample_rate_hz) { void context.close(); throw new Error("This device cannot play the authored sample rate."); }
          return context;
        },
        onPosition: value => { if (player.current === next) setPosition(Math.round(value.totalElapsedMs * saved.content.sample_rate_hz / 1000)); },
        onEnded: () => { if (player.current === next) { confirm(); dispose(); setActive(null); setPaused(false); } },
      });
      player.current = next; activeRecord.current = { account: listening, player: next, revision: saved };
      setRouteContext(value => value + 1);
      activeRate.current = saved.content.sample_rate_hz;
      setActiveFrames(saved.content.scenes.reduce((sum, scene) => sum + scene.duration_frames, 0));
      await next.start();
      if (epoch.current === token && player.current === next) {
        intent.current = null;
        confirm();
        setActive(saved.revision);
        setPlayingMeta({ title: saved.content.title, rate: saved.content.sample_rate_hz });
      }
    } catch {
      if (epoch.current === token) {
        if (replaced) { intent.current = null; dispose(); setActive(null); }
        setError("Timeline playback could not start. Check your listening allowance, connection and audio device.");
      }
    } finally { if (epoch.current === token) setBusy(false); }
  };
  /** Apply the normal player's validated preview command; expected refusal never stops valid audio. */
  const applyRoute = (route: ChannelRouteV1) => {
    const current = player.current;
    if (!current || account.current !== listening || busy) return;
    try { current.setChannelRoute(route); setRouteRefusal(null); }
    catch (failure) {
      if (failure instanceof ChannelRouteError) setRouteRefusal(failure.message);
      else { dispose(); setActive(null); setError("Preview routing failed. Stop and play the saved timeline again."); }
    }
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
  const stopTimeline = () => { epoch.current++; intent.current = null; dispose(); setActive(null); setBusy(false); setPaused(false); };
  // The lock screen drives the same transport as the buttons, and like them waits while a command runs.
  useAudioSession(
    active !== null && playingMeta
      ? { title: playingMeta.title, playing: !paused, positionS: position / playingMeta.rate, durationS: activeFrames / playingMeta.rate }
      : null,
    {
      play: () => { if (!busy && paused) void transport(current => current.resume()); },
      pause: () => { if (!busy && !paused) void transport(current => current.pause()); },
      stop: stopTimeline,
      seekTo: seconds => { if (!busy) void transport(current => current.seek(seconds * 1000)); },
    },
  );
  return <section data-audio-workspace aria-label="Timeline playback" className="mt-5 rounded border border-border p-3">
    <p role="status" aria-label="Timeline transport">{active === null ? "No timeline playing" : `Playing saved revision ${active} · frame ${position}${paused ? " · paused" : ""}`}</p>
    <ListeningAllowance client={listening} localStarts />
    <div className="mt-3 flex flex-wrap gap-3">
      <button type="button" disabled={!revision || busy || unconfirmedCancellations > 0} onClick={revision ? () => void play(revision) : undefined}>Play saved timeline{revision ? ` r${revision.revision}` : ""}</button>
      <button type="button" disabled={active === null || busy} onClick={() => void transport(current => paused ? current.resume() : current.pause())}>{paused ? "Resume timeline" : "Pause timeline"}</button>
      <button type="button" disabled={active === null || busy || seekFrame === null} onClick={seekFrame === null ? undefined : () => void transport(current => current.seek(seekFrame * 1000 / activeRate.current))}>Seek to inspected frame</button>
      <button type="button" disabled={!busy && active === null} onClick={stopTimeline}>Stop timeline</button>
    </div>
    {error && <p role="alert">{error}</p>}
    {unconfirmedCancellations > 0 && <div>
      <p role="alert">The reservation cancellation or allowance update could not be confirmed. Retry before starting another timeline.</p>
      <button type="button" onClick={() => { for (const owned of cancellations.current) void release(owned); }}>Retry allowance update</button>
    </div>}
    <TimelineRouteControls key={`${owner}:${routeContext}`} disabled={active === null || busy} onApply={applyRoute}/>
    <AmbientControls key={`ambient:${owner}`} accountId={owner} running={active !== null} paused={paused} seeking={busy} status={ambientStatus} admission={ambientAdmission} onChange={applyAmbient}/>
    {(draft || revision) && <SignalInspector key={`inspector:${owner}`} read={readSignal} draft={draft ?? revision!.content} saved={revision} selectedFrame={selectedFrame} refusal={routeRefusal} onEditScene={onEditScene}/>}
    <SignalVisuals key={`visuals:${owner}`} source={observation}/>
    <p className="mt-3 text-sm text-muted">Playback retains the revision shown above while you edit. Play a saved revision to apply changes. New playback and saved exports use stereo identity; temporary preview routing uses the controls above. Optional background is separately controlled above. Signal visuals and the inspector observe the current playback without changing it.</p>
  </section>;
}
