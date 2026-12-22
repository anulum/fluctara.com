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
import { AppHeader } from "@/components/AppHeader";
import { DualLensToggle } from "@/components/DualLensToggle";
import { EvidencePill } from "@/components/EvidencePill";
import { usePresentationLens } from "@/lib/presentation-lens";
import {
  resolveReviewedEvidence,
  useReviewedClaimDisclosures,
} from "@/lib/reviewed-evidence";
import { UltradianTimetable } from "@/components/UltradianTimetable";
import { api, type AudioScheduleWeek } from "@/lib/api";
import { FunctionalCarrierPanel } from "@/components/FunctionalCarrierPanel";
import { ListeningAllowance } from "@/components/ListeningAllowance";
import { TactileStemPanel } from "@/components/TactileStemPanel";
import { AmbientControls } from "@/components/ambient/AmbientControls";
import { CalibrationStatus } from "@/components/calibration/CalibrationStatus";
import { alphaSceneCount, iafAnchor, withIafAlpha, type IafAnchor } from "@/lib/calibration-iaf";
import { calibrationMessages } from "@/lib/calibration-messages";
import type { CalibrationPassport } from "@/lib/calibration-passport-contracts";
import { ListeningClient } from "@/lib/listening-client";
import { bandForBeat } from "@/lib/bands";
import { getBuiltInPlan, PLAN_CATALOGUE, type Scene } from "@/lib/session-plans";
import {
  seekPlanSession,
  selectPlan,
  setPlanAlphaTuning,
  setPlanAmbient,
  setPlanBalance,
  setPlanVolume,
  startPlanSession,
  stopPlanSession,
  togglePlanPause,
  usePlanSession,
} from "@/lib/plan-session";
import { nextScene, totalPlanDurationMs } from "@/lib/session-timeline";
import { tactileRhythmFromScene } from "@/lib/tactile-stem";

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

/** Reset the passport and schedule together when the signed-in account changes. */
export default function PlansPage() {
  const { user, hydrated } = useAuth();
  const router = useRouter();
  useEffect(() => {
    if (hydrated && !user) router.replace("/login");
  }, [hydrated, user, router]);

  if (!hydrated || !user) {
    return (
      <div className="flex-1 flex items-center justify-center text-muted">Loading…</div>
    );
  }

  return <AccountPlans key={user.id} accountId={user.id} />;
}

/** Display the signed-in listener's choices and the calibration for the current consent. */
function AccountPlans({ accountId }: { accountId: string }) {
  const lens = usePresentationLens();
  const listening = useMemo(() => new ListeningClient(accountId), [accountId]);
  // The session lives outside the page, so it keeps playing while the listener browses.
  const {
    accountId: adoptedAccount,
    planId,
    tuneAlpha,
    calibrationRevision,
    volume,
    balance,
    ambient,
    running,
    paused,
    seeking,
    position,
    monoDestination,
    multichannelHost,
    ambientStatus,
    ambientAdmission,
    error,
  } = usePlanSession(accountId);
  const [reading, setReading] = useState<{ revision: number; anchor: IafAnchor } | null>(null);
  const onPassport = useCallback((passport: CalibrationPassport | null) => {
    const anchor = iafAnchor(passport);
    setReading(anchor ? { revision: calibrationRevision, anchor } : null);
  }, [calibrationRevision]);
  if (reading && reading.revision !== calibrationRevision) setReading(null);
  const [scheduleWeek, setScheduleWeek] = useState<AudioScheduleWeek | null>(null);
  const scheduleEpochRef = useRef(0);

  useEffect(() => {
    if (typeof api.scheduleWeek !== "function") return;
    const epoch = ++scheduleEpochRef.current;
    Promise.resolve(api.scheduleWeek(undefined, { includeBrac: true }))
      .then((loaded) => {
        if (scheduleEpochRef.current === epoch && loaded) setScheduleWeek(loaded);
      })
      .catch(() => {
        if (scheduleEpochRef.current === epoch) setScheduleWeek(null);
      });
    return () => {
      scheduleEpochRef.current += 1;
    };
  }, []);

  const plan = useMemo(() => getBuiltInPlan(planId), [planId]);
  const { items: claimDisclosures, state: claimsState } = useReviewedClaimDisclosures(
    true,
    accountId,
    plan ? { sourceIds: [plan.id, ...plan.scenes.map((scene) => scene.id)] } : undefined,
  );
  const totalMs = plan ? totalPlanDurationMs(plan) : 0;
  const anchor = reading?.anchor ?? null;
  const alphaScenes = useMemo(() => (plan ? alphaSceneCount(plan) : 0), [plan]);
  const tuneToAnchor = useMemo(
    () => (anchor !== null && alphaScenes > 0 && tuneAlpha ? anchor.hz : null),
    [anchor, alphaScenes, tuneAlpha],
  );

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

  const effectivePlan = tuneToAnchor === null ? plan : withIafAlpha(plan, tuneToAnchor);
  const start = () => {
    void startPlanSession(listening, effectivePlan, tuneToAnchor === null ? undefined : calibrationRevision);
  };
  const current = position ? effectivePlan.scenes[position.sceneIndex] : null;
  const upcoming = position ? nextScene(effectivePlan, position) : null;
  const progress = totalMs > 0 && position ? position.totalElapsedMs / totalMs : 0;
  const tactileRhythm = tactileRhythmFromScene(current);
  const planDisclosure = resolveReviewedEvidence({
    disclosures: claimDisclosures,
    claimsState,
    sourceIds: [plan.id, ...plan.scenes.map((scene) => scene.id)],
  });

  return (
    <div className="flex-1">
      <AppHeader />

      <main className="mx-auto max-w-3xl px-6 py-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-xl font-semibold">Session plans</h2>
            <EvidencePill disclosure={planDisclosure} />
          </div>
          <DualLensToggle />
        </div>
        {lens === "instrumentation" && (
          <dl
            data-testid="plans-instrumentation-panel"
            className="mt-3 grid gap-3 rounded-xl border border-border bg-surface p-3 text-xs sm:grid-cols-3 lg:grid-cols-6"
          >
            <div>
              <dt className="uppercase tracking-wide text-muted">Active scene</dt>
              <dd className="mt-0.5 font-mono text-foreground">
                {current ? sceneTag(current) : "Standby"}
              </dd>
            </div>
            <div>
              <dt className="uppercase tracking-wide text-muted">IAF anchor</dt>
              <dd className="mt-0.5 font-mono text-foreground">
                {anchor ? `${anchor.hz.toFixed(2)} Hz` : "Uncalibrated"}
              </dd>
            </div>
            <div>
              <dt className="uppercase tracking-wide text-muted">Duration</dt>
              <dd className="mt-0.5 font-mono text-foreground">{Math.round(totalMs / 1000)} s</dd>
            </div>
            <div>
              <dt className="uppercase tracking-wide text-muted">Gain / Balance</dt>
              <dd className="mt-0.5 font-mono text-foreground">
                {Math.round(volume * 100)}% · {balance.toFixed(2)}
              </dd>
            </div>
            <div>
              <dt className="uppercase tracking-wide text-muted">LAeq / R / SNR</dt>
              <dd className="mt-0.5 font-mono text-foreground">Unmeasured</dd>
            </div>
            <div>
              <dt className="uppercase tracking-wide text-muted">Citations</dt>
              <dd className="mt-0.5 font-mono text-foreground">None attached</dd>
            </div>
          </dl>
        )}
        <ListeningAllowance key={accountId} client={listening} localStarts />
        {adoptedAccount !== null && (
          <CalibrationStatus key={calibrationRevision} onPassport={onPassport} />
        )}
        <p className="mt-1 text-sm text-muted">
          Pre-baked arrangements of scenes — warmup, peak band, taper — stitched
          together with constant-power crossfades so the frequency never jumps.
        </p>

        {error && (
          <p role="alert" className="mt-4 rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-2 text-sm text-red-400">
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
              onChange={(e) => selectPlan(e.target.value)}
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
                onChange={(e) => setPlanAlphaTuning(e.target.checked)}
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
              onChange={(e) => setPlanVolume(Number(e.target.value))}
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
              onChange={(e) => setPlanBalance(Number(e.target.value))}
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
              onChange={(e) => void seekPlanSession(Number(e.target.value))}
              disabled={!running}
              aria-label="Session position"
              aria-valuetext={`${clock(position?.totalElapsedMs ?? 0)} of ${clock(totalMs)}`}
              className="w-full accent-accent disabled:opacity-50"
            />
          </label>

          <AmbientControls
            key={`ambient:${accountId}`}
            accountId={accountId}
            running={running}
            paused={paused}
            seeking={seeking}
            status={ambientStatus}
            admission={ambientAdmission}
            current={running ? ambient : undefined}
            onChange={setPlanAmbient}
          />

          <div className="mt-5 flex flex-wrap gap-3">
            <button
              onClick={() => (running ? stopPlanSession() : start())}
              className="rounded-full bg-gradient-to-r from-accent to-accent-2 px-6 py-2.5 text-sm font-medium text-white"
            >
              {running ? "Stop session" : "Start session"}
            </button>
            {running && (
              <button
                onClick={() => void togglePlanPause()}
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

        <TactileStemPanel
          key={`tactile:${accountId}`}
          sessionPlaying={running && !paused}
          rhythm={tactileRhythm}
          audioGraph={multichannelHost}
        />

        <FunctionalCarrierPanel key={`functional:${accountId}`} accountId={accountId} />

        {scheduleWeek?.ultradian_days && scheduleWeek.ultradian_days.length > 0 && (
          <UltradianTimetable
            mode="today"
            timeZone={scheduleWeek.time_zone}
            ultradianDays={scheduleWeek.ultradian_days}
            title="Today's 90-minute BRAC & solar timing"
          />
        )}
      </main>
    </div>
  );
}
