// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Session plans: pick a pre-baked plan and play it with the engine's
// scene-boundary crossfades, tracking the live scene/elapsed/next status.
"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth";
import { useAudioSession } from "@/lib/audio-session-bus";
import { AppHeader } from "@/components/AppHeader";
import { FunctionalCarrierPanel } from "@/components/FunctionalCarrierPanel";
import { ListeningAllowance } from "@/components/ListeningAllowance";
import { AmbientControls } from "@/components/ambient/AmbientControls";
import { CalibrationStatus } from "@/components/calibration/CalibrationStatus";
import { alphaSceneCount, iafAnchor, withIafAlpha } from "@/lib/calibration-iaf";
import { calibrationMessages } from "@/lib/calibration-messages";
import type { CalibrationPassport } from "@/lib/calibration-passport-contracts";
import type { AmbientPlanConfigV1 } from "@/lib/ambient/bed-adapter";
import type { AmbientStatus } from "@/lib/ambient/controller";
import type { BedAdmission } from "@/lib/ambient/headroom";
import { ListeningClient, type ListeningLease } from "@/lib/listening-client";
import { bandForBeat } from "@/lib/bands";
import { getBuiltInPlan, PLAN_CATALOGUE, type Scene } from "@/lib/session-plans";
import {
  createSessionPlayer,
  type SessionPlayer,
} from "@/lib/session-player";
import {
  nextScene,
  totalPlanDurationMs,
  type PlanPosition,
} from "@/lib/session-timeline";

function clock(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/** A short human label for what a scene voices (band for tonal scenes). */
function sceneTag(scene: Scene): string {
  switch (scene.body.type) {
    case "binaural":
      return `Binaural · ${bandForBeat(scene.body.beatHz)}`;
    case "isochronic":
      return `Isochronic · ${scene.body.pulseHz} Hz`;
    case "solfeggio":
      return `Solfeggio · ${scene.body.frequencyHz} Hz`;
    case "noise":
      return `${scene.body.color} noise`;
  }
}

export default function PlansPage() {
  const { user, hydrated } = useAuth();
  const listening = useMemo(() => new ListeningClient(user?.id), [user?.id]);
  const router = useRouter();
  const [planId, setPlanId] = useState(PLAN_CATALOGUE[0].id);
  const [running, setRunning] = useState(false);
  const [paused, setPaused] = useState(false);
  const [position, setPosition] = useState<PlanPosition | null>(null);
  const [volume, setVolume] = useState(0.8);
  const [balance, setBalance] = useState(0);
  const [monoDestination, setMonoDestination] = useState(false);
  const [seeking, setSeeking] = useState(false);
  const [ambientStatus, setAmbientStatus] = useState<AmbientStatus | null>(null);
  const [ambientAdmission, setAmbientAdmission] = useState<BedAdmission | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [passport, setPassport] = useState<CalibrationPassport | null>(null);
  const [tuneAlpha, setTuneAlpha] = useState(false);
  const ambientConfigRef = useRef<AmbientPlanConfigV1 | null>(null);
  const playerRef = useRef<SessionPlayer | null>(null);
  const generationRef = useRef(0);
  const startingRef = useRef(false);
  const intentRef = useRef<string | null>(null);
  const leaseRef = useRef<ListeningLease | null>(null);

  const plan = useMemo(() => getBuiltInPlan(planId), [planId]);
  const totalMs = plan ? totalPlanDurationMs(plan) : 0;
  const anchor = useMemo(() => iafAnchor(passport), [passport]);
  const alphaScenes = useMemo(() => (plan ? alphaSceneCount(plan) : 0), [plan]);
  const tuneToAnchor = useMemo(
    () => (anchor !== null && alphaScenes > 0 && tuneAlpha ? anchor.hz : null),
    [anchor, alphaScenes, tuneAlpha],
  );

  useEffect(() => {
    if (hydrated && !user) router.replace("/login");
  }, [hydrated, user, router]);

  const teardown = useCallback(() => {
    generationRef.current += 1;
    startingRef.current = false;
    intentRef.current = null;
    const lease = leaseRef.current;
    leaseRef.current = null;
    if (lease) void lease.cancel().catch(() => undefined);
    playerRef.current?.dispose();
    playerRef.current = null;
  }, []);

  useEffect(() => () => teardown(), [teardown, listening]);

  const stop = useCallback(() => {
    teardown();
    setRunning(false);
    setPaused(false);
    setSeeking(false);
    setMonoDestination(false);
    setAmbientStatus(null);
    setAmbientAdmission(null);
    setPosition(null);
  }, [teardown]);

  const onAmbientChange = useCallback((nextConfig: AmbientPlanConfigV1 | null) => {
    ambientConfigRef.current = nextConfig;
    if (!nextConfig) {
      setAmbientStatus(null);
      setAmbientAdmission(null);
    }
    playerRef.current?.setAmbient?.(nextConfig);
  }, []);

  const start = useCallback(async () => {
    if (!plan || startingRef.current || playerRef.current) return;
    setError(null);
    startingRef.current = true;
    setRunning(true);
    const generation = generationRef.current;
    intentRef.current ??= crypto.randomUUID();
    try {
      const lease = await listening.local(intentRef.current, plan.id, totalMs / 1000);
      if (generation !== generationRef.current) {
        void lease.cancel().catch(() => undefined);
        return;
      }
      leaseRef.current = lease;
      const tuned = tuneToAnchor === null ? plan : withIafAlpha(plan, tuneToAnchor);
      const planToPlay = ambientConfigRef.current
        ? { ...tuned, ambient: ambientConfigRef.current }
        : tuned;
      const player = createSessionPlayer(planToPlay, {
        listeningAdmissionId: lease.admissionId,
        onPosition: setPosition,
        onAmbientStatus: setAmbientStatus,
        onAmbientAdmission: setAmbientAdmission,
        onEnded: () => {
          teardown();
          setRunning(false);
          setPaused(false);
          setSeeking(false);
          setMonoDestination(false);
          setAmbientStatus(null);
          setAmbientAdmission(null);
          setPosition(null);
        },
      });
      player.setVolume(volume);
      player.setPan(balance);
      playerRef.current = player;
      await player.start();
      if (generation !== generationRef.current) return;
      setMonoDestination(Boolean(player.isMonoDestination));
      void lease.started().catch(() => undefined);
    } catch (e) {
      if (generation === generationRef.current) {
        setError(e instanceof Error ? e.message : "Could not start the session");
        if (leaseRef.current) stop();
        else setRunning(false); // Retain the intent after an uncertain network response.
      }
    } finally {
      if (generation === generationRef.current) startingRef.current = false;
    }
  }, [plan, tuneToAnchor, totalMs, listening, volume, balance, teardown, stop]);

  const onVolume = useCallback((v: number) => {
    setVolume(v);
    playerRef.current?.setVolume(v);
  }, []);

  const togglePause = useCallback(async () => {
    const player = playerRef.current;
    if (!player) return;
    setError(null);
    try {
      if (paused) {
        await player.resume();
        setPaused(false);
      } else {
        await player.pause();
        setPaused(true);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not change playback state");
    }
  }, [paused]);

  const onSeek = useCallback(async (valueMs: number) => {
    const player = playerRef.current;
    if (!player) return;
    setError(null);
    setSeeking(true);
    try {
      await player.seek(valueMs);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not seek the session");
    } finally {
      setSeeking(false);
    }
  }, []);

  const onBalance = useCallback((value: number) => {
    setBalance(value);
    try {
      playerRef.current?.setPan(value);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not change channel balance");
    }
  }, []);

  // The lock screen and media keys drive the same controls as the page.
  useAudioSession(
    running && plan
      ? {
          title: plan.name,
          playing: !paused,
          positionS: (position?.totalElapsedMs ?? 0) / 1000,
          durationS: totalMs / 1000,
        }
      : null,
    {
      play: () => {
        if (paused) void togglePause();
      },
      pause: () => {
        if (!paused) void togglePause();
      },
      stop,
      seekTo: (seconds) => void onSeek(Math.round(seconds * 1000)),
    },
  );

  if (!hydrated || !user) {
    return (
      <div className="flex-1 flex items-center justify-center text-muted">Loading…</div>
    );
  }

  if (!plan) {
    return (
      <div className="flex-1">
        <AppHeader />
        <main className="mx-auto max-w-3xl px-6 py-8">
          <p className="text-sm text-muted">Unknown plan.</p>
        </main>
      </div>
    );
  }

  const current = position ? plan.scenes[position.sceneIndex] : null;
  const upcoming = position ? nextScene(plan, position) : null;
  const progress = totalMs > 0 && position ? position.totalElapsedMs / totalMs : 0;

  return (
    <div className="flex-1">
      <AppHeader />

      <main className="mx-auto max-w-3xl px-6 py-8">
        <h2 className="text-xl font-semibold">Session plans</h2>
        <ListeningAllowance key={user.id} client={listening} />
        <CalibrationStatus key={`calibration-${user.id}`} onPassport={setPassport} />
        <p className="mt-1 text-sm text-muted">
          Pre-baked arrangements of scenes — warmup, peak band, taper — stitched
          together with constant-power crossfades so the frequency never jumps.
        </p>

        {error && (
          <p className="mt-4 rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-2 text-sm text-red-400">
            {error}
          </p>
        )}
        {monoDestination && (
          <p
            data-testid="mono-destination-warning"
            className="mt-4 rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-2 text-sm text-amber-400"
          >
            Mono audio output detected (1 channel). Stereo headphones with system Mono Audio turned off are required to preserve left/right binaural separation.
          </p>
        )}

        <div className="mt-6 rounded-xl border border-border bg-surface p-5">
          <label className="block text-sm text-muted">
            <span className="mb-2 block">Plan</span>
            <select
              value={planId}
              onChange={(e) => {
                stop();
                setPlanId(e.target.value);
              }}
              disabled={running}
              aria-label="Plan"
              className="w-full rounded-lg border border-border bg-surface-2 px-3 py-2 text-foreground disabled:opacity-50"
            >
              {PLAN_CATALOGUE.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
          <p className="mt-2 text-xs text-muted">{plan.description}</p>
          {anchor !== null && alphaScenes > 0 && (
            <label className="mt-3 flex min-h-11 items-center gap-3 text-sm text-muted">
              <input
                type="checkbox"
                checked={tuneAlpha}
                onChange={(e) => setTuneAlpha(e.target.checked)}
                disabled={running}
                className="accent-accent"
              />
              <span>
                Tune the {alphaScenes === 1 ? "alpha scene" : `${alphaScenes} alpha scenes`} to my alpha frequency
                ({anchor.hz.toFixed(2)} Hz, {calibrationMessages("en").provenance[anchor.provenance]})
              </span>
            </label>
          )}

          <label className="mt-5 flex items-center gap-3 text-sm text-muted">
            <span className="w-24 shrink-0">Volume</span>
            <input
              type="range"
              min={0}
              max={1}
              step={0.01}
              value={volume}
              onChange={(e) => onVolume(Number(e.target.value))}
              aria-label="Volume"
              className="flex-1 accent-accent"
            />
            <span className="w-10 text-right font-mono">{Math.round(volume * 100)}%</span>
          </label>

          <label className="mt-4 flex items-center gap-3 text-sm text-muted">
            <span className="w-24 shrink-0">Balance</span>
            <input
              type="range"
              min={-0.95}
              max={0.95}
              step={0.05}
              value={balance}
              onChange={(e) => onBalance(Number(e.target.value))}
              aria-label="Channel balance"
              className="flex-1 accent-accent"
            />
            <span className="w-14 text-right font-mono">
              {balance === 0 ? "Centre" : balance < 0 ? `L${Math.round(-balance * 100)}` : `R${Math.round(balance * 100)}`}
            </span>
          </label>
          <p className="mt-1 text-xs text-muted">
            Stereo identity is preserved; binaural channels are never summed or swapped.
          </p>

          <label className="mt-4 block text-sm text-muted">
            <span className="mb-1 flex items-center justify-between">
              <span>Position</span>
              <span className="font-mono">
                {clock(position?.totalElapsedMs ?? 0)} / {clock(totalMs)}
              </span>
            </span>
            <input
              type="range"
              min={0}
              max={Math.max(0, totalMs)}
              step={1000 / 48_000}
              value={Math.min(totalMs, position?.totalElapsedMs ?? 0)}
              onChange={(e) => void onSeek(Number(e.target.value))}
              disabled={!running}
              aria-label="Session position"
              aria-valuetext={`${clock(position?.totalElapsedMs ?? 0)} of ${clock(totalMs)}`}
              className="w-full accent-accent disabled:opacity-50"
            />
          </label>

          <AmbientControls
            key={`ambient:${user.id}`}
            accountId={user.id}
            running={running}
            paused={paused}
            seeking={seeking}
            status={ambientStatus}
            admission={ambientAdmission}
            onChange={onAmbientChange}
          />

          <div className="mt-5 flex flex-wrap gap-3">
            <button
              onClick={() => (running ? stop() : void start())}
              className="rounded-full bg-gradient-to-r from-accent to-accent-2 px-6 py-2.5 text-sm font-medium text-white"
            >
              {running ? "Stop session" : "Start session"}
            </button>
            {running && (
              <button
                onClick={() => void togglePause()}
                className="rounded-full border border-border bg-surface-2 px-6 py-2.5 text-sm font-medium text-foreground"
              >
                {paused ? "Resume session" : "Pause session"}
              </button>
            )}
          </div>
        </div>

        <div className="mt-6 grid gap-4 sm:grid-cols-3">
          <div className="rounded-xl border border-border bg-surface p-4">
            <p className="font-mono text-lg">{current ? current.label : "—"}</p>
            <p className="text-[10px] uppercase tracking-wide text-muted">
              {current ? sceneTag(current) : "Current scene"}
            </p>
          </div>
          <div className="rounded-xl border border-border bg-surface p-4">
            <p className="font-mono text-lg">
              {clock(position?.totalElapsedMs ?? 0)} / {clock(totalMs)}
            </p>
            <p className="text-[10px] uppercase tracking-wide text-muted">Elapsed</p>
          </div>
          <div className="rounded-xl border border-border bg-surface p-4">
            <p className="font-mono text-lg">{upcoming ? upcoming.label : "—"}</p>
            <p className="text-[10px] uppercase tracking-wide text-muted">Next scene</p>
          </div>
        </div>

        <div className="mt-4 h-2 overflow-hidden rounded-full bg-surface-2">
          <div
            className="h-full bg-gradient-to-r from-accent to-accent-2 transition-[width] duration-200"
            style={{ width: `${Math.min(100, Math.max(0, progress * 100))}%` }}
            role="progressbar"
            aria-valuenow={Math.round(progress * 100)}
            aria-valuemin={0}
            aria-valuemax={100}
          />
        </div>

        <section className="mt-8">
          <h3 className="text-sm font-semibold uppercase tracking-wide text-muted">
            Scenes
          </h3>
          <ul className="mt-3 divide-y divide-border overflow-hidden rounded-xl border border-border">
            {plan.scenes.map((s, i) => {
              const isActive = position?.sceneIndex === i;
              return (
                <li
                  key={s.id}
                  aria-current={isActive ? "step" : undefined}
                  className={`flex items-center justify-between px-4 py-2.5 text-sm ${
                    isActive ? "bg-accent/10" : ""
                  }`}
                >
                  <span className="flex items-center gap-3">
                    <span className="font-mono text-xs text-muted">
                      {clock(s.durationMs)}
                    </span>
                    <span className={isActive ? "text-foreground" : "text-muted"}>
                      {s.label}
                    </span>
                  </span>
                  <span className="rounded-full bg-accent/15 px-2 py-0.5 text-xs text-accent">
                    {sceneTag(s)}
                  </span>
                </li>
              );
            })}
          </ul>
        </section>

        <FunctionalCarrierPanel key={`functional:${user.id}`} accountId={user.id} />
      </main>
    </div>
  );
}
