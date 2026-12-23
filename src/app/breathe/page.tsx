// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Breathe: a visual paced-breathing guide. The expanding/contracting
// circle follows the selected pattern's phase timings (from the breath-pacer
// catalogue) and optionally adapts macro cadence from the local acoustic breath SensorBus.
"use client";

import { failureText } from "@/lib/failure-text";
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth";
import { phasesOf } from "@/lib/breath-phases";
import { AppHeader } from "@/components/AppHeader";
import { api, type BreathPattern } from "@/lib/api";
import { calibrationPassportApi } from "@/lib/calibration-passport-api";
import { onWithdrawal } from "@/lib/privacy-choice";
import { PASSPORT_RESONANCE_PATTERN_ID, resonancePattern } from "@/lib/calibration-values";
import { canVibrate, sendBreathCue, stopVibration } from "@/lib/haptic-bridge";
import { isHapticCuesAllowed } from "@/lib/sensory-axes";
import {
  clearSensoryChannelDemand,
  readLiveGovernedSensoryLoad,
  serverSensoryLoadSnapshot,
  setSensoryChannelDemand,
  subscribeLiveSensoryLoad,
} from "@/lib/sensory-load-governor";
import { AcousticBreathPanel } from "@/components/AcousticBreathPanel";
import {
  computeMacroBreathPacing,
  localAcousticBreathBus,
  type LocalAcousticBreathEvent,
} from "@/lib/sensors/acoustic-breath";

const noSubscription = () => () => {};
const VocalToningPanel = lazy(() =>
  import("@/components/VocalToningPanel").then((m) => ({ default: m.VocalToningPanel })),
);

/** Authenticated visual breath pacer with optional local acoustic SensorBus macro pacing. */
export default function BreathePage() {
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

  return <AccountPacer key={user.id} />;
}

/** Keep pacing, capture sessions and calibration reads local to one signed-in account. */
function AccountPacer() {

  const [patterns, setPatterns] = useState<BreathPattern[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  const [phaseIdx, setPhaseIdx] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [revision, setRevision] = useState(0);
  const [reading, setReading] = useState<{ revision: number; pattern: BreathPattern | null } | null>(null);
  const resonance = reading?.revision === revision ? reading.pattern : null;
  const vibrationAvailable = useSyncExternalStore(noSubscription, () => canVibrate(navigator), () => false);
  const governedSensory = useSyncExternalStore(
    subscribeLiveSensoryLoad,
    readLiveGovernedSensoryLoad,
    serverSensoryLoadSnapshot,
  );
  const [vibrate, setVibrate] = useState(false);
  const [busEvent, setBusEvent] = useState<LocalAcousticBreathEvent | null>(null);
  const [busFramesReceived, setBusFramesReceived] = useState(0);
  const [adaptPacerTempo, setAdaptPacerTempo] = useState(false);
  const [activeTab, setActiveTab] = useState<"paced" | "vocal">("paced");

  // Subscribe to the local in-browser acoustic breath SensorBus (zero network egress).
  useEffect(() => {
    const unsubscribe = localAcousticBreathBus.subscribe((event) => {
      if (!event) {
        setBusEvent(null);
        setBusFramesReceived(0);
        return;
      }
      setBusEvent(event);
      setBusFramesReceived((n) => n + 1);
    });
    return () => {
      unsubscribe();
      localAcousticBreathBus.clear();
    };
  }, []);

  const load = useCallback(() => {
    api
      .breathPatterns()
      .then((d) => {
        const list = Object.values(d.patterns);
        setPatterns(list);
        setSelectedId((prev) => prev ?? list[0]?.id ?? null);
      })
      .catch((e) => setError(failureText(e, "Could not load patterns")));
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  // A resonance rate in the calibration passport becomes its own pattern; without one the list is unchanged.
  useEffect(() => {
    const controller = new AbortController();
    calibrationPassportApi.read(controller.signal).then(
      (passport) => {
        if (!controller.signal.aborted) setReading({ revision, pattern: resonancePattern(passport) });
      },
      () => undefined,
    );
    return () => controller.abort();
  }, [revision]);

  const listed = useMemo(() => (resonance ? [resonance, ...patterns] : patterns), [resonance, patterns]);
  const selected = listed.find((p) => p.id === selectedId) ?? null;
  const phases = useMemo(() => (selected ? phasesOf(selected) : []), [selected]);

  const macroPacing = useMemo(() => {
    if (!busEvent) return null;
    return computeMacroBreathPacing(busEvent, selected?.breaths_per_min ?? 6.0);
  }, [busEvent, selected?.breaths_per_min]);

  const effectiveCycleScale =
    adaptPacerTempo && macroPacing?.locked && macroPacing.trustClass === "tier2_macro_control"
      ? macroPacing.suggestedCycleScale
      : 1.0;

  const phaseStartedAtRef = useRef<number>(0);

  useEffect(() => {
    if (!running || phases.length === 0) {
      phaseStartedAtRef.current = 0;
      return;
    }
    phaseStartedAtRef.current = Date.now();
  }, [running, phaseIdx, phases]);

  useEffect(() => {
    if (!running || phases.length === 0) return;
    const now = Date.now();
    if (phaseStartedAtRef.current === 0) {
      phaseStartedAtRef.current = now;
    }
    const targetMs = Math.max(
      250,
      Math.round(phases[phaseIdx % phases.length].secs * effectiveCycleScale * 1000),
    );
    const elapsedMs = Math.max(0, now - phaseStartedAtRef.current);
    const remainingMs = Math.max(0, targetMs - elapsedMs);
    const t = setTimeout(() => {
      phaseStartedAtRef.current = Date.now();
      setPhaseIdx((i) => (i + 1) % phases.length);
    }, remainingMs);
    return () => clearTimeout(t);
  }, [running, phaseIdx, phases, effectiveCycleScale]);

  // Publish active visual & haptic demands to the shared multimodal sensory-load coordinator.
  useEffect(() => {
    setSensoryChannelDemand("visual", "breathe-pacer", running ? 1 : 0);
    setSensoryChannelDemand("haptic", "breathe-pacer", running && vibrate ? 1 : 0);
    return () => {
      clearSensoryChannelDemand("visual", "breathe-pacer");
      clearSensoryChannelDemand("haptic", "breathe-pacer");
    };
  }, [running, vibrate]);

  // Optional cue at the start of each phase; never while hidden or with haptic cues switched off.
  useEffect(() => {
    if (!running || !vibrate || phases.length === 0) return;
    sendBreathCue(navigator, phases[phaseIdx % phases.length].kind, document.visibilityState === "visible", isHapticCuesAllowed(document));
  }, [running, vibrate, phaseIdx, phases]);

  // Vibration is chosen for one session; ending it silences and clears the choice.
  const endVibration = useCallback(() => {
    setVibrate(false);
  }, []);

  const stop = useCallback(() => {
    setRunning(false);
    setPhaseIdx(0);
    endVibration();
  }, [endVibration]);

  // Cancel outstanding physical cues when the account changes or the page closes.
  useEffect(() => () => {
    if (vibrate) stopVibration(navigator);
  }, [vibrate]);

  useEffect(() => {
    const refresh = () => {
      setReading(null);
      setRevision((current) => current + 1);
      if (selectedId === PASSPORT_RESONANCE_PATTERN_ID) {
        stop();
        setSelectedId(patterns[0]?.id ?? null);
      }
    };
    const stopBiometric = onWithdrawal("PUR-BIOMETRIC", refresh);
    const stopPersonalisation = onWithdrawal("PUR-PERSONALISE", refresh);
    return () => { stopBiometric(); stopPersonalisation(); };
  }, [patterns, selectedId, stop]);

  const start = useCallback(() => {
    setPhaseIdx(0);
    setRunning(true);
  }, []);

  // Switching pattern stops any run so phases stay consistent.
  const choose = useCallback(
    (id: string) => {
      setSelectedId(id);
      setRunning(false);
      setPhaseIdx(0);
      endVibration();
    },
    [endVibration],
  );

  const handleAcousticStopped = useCallback(() => {
    setBusEvent(null);
    setBusFramesReceived(0);
  }, []);

  const phase = running && phases.length > 0 ? phases[phaseIdx % phases.length] : null;
  const visualSuppressed = !governedSensory.allowVisualPulse;
  const governedVisualScale = governedSensory.visualLoad;
  const baseTarget = phase ? phase.target : 0.5;
  const excursion = 0.55 * (governedVisualScale > 0 ? governedVisualScale : 1);
  const scale = visualSuppressed ? 1 : 1 - excursion + excursion * baseTarget;
  const scaledPhaseSecs = phase ? +(phase.secs * effectiveCycleScale).toFixed(2) : 0;
  const transitionSecs = phase ? Math.max(scaledPhaseSecs, governedSensory.rampSeconds) : 0.4;
  const transition = visualSuppressed
    ? "none"
    : phase
      ? `transform ${transitionSecs}s linear`
      : "transform 0.4s ease";

  return (
    <div className="flex-1">
      <AppHeader />
      <main className="mx-auto max-w-2xl px-6 py-8">
        <h2 className="text-xl font-semibold">Breathe</h2>
        <p className="mt-1 text-sm text-muted">
          Follow the circle to pace slow, coherent breathing or practise local vocal toning and Bhramari humming.
        </p>

        <div role="tablist" aria-label="Breathing and vocal modes" className="mt-4 flex gap-2 border-b border-border pb-2">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "paced"}
            onClick={() => setActiveTab("paced")}
            className={`rounded-lg px-3 py-1.5 text-sm font-medium ${activeTab === "paced" ? "bg-accent text-white" : "text-muted hover:text-foreground"}`}
          >
            Paced Breathing
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "vocal"}
            onClick={() => {
              setRunning(false);
              endVibration();
              setActiveTab("vocal");
            }}
            className={`rounded-lg px-3 py-1.5 text-sm font-medium ${activeTab === "vocal" ? "bg-accent text-white" : "text-muted hover:text-foreground"}`}
          >
            Vocal Toning &amp; Bhramari
          </button>
        </div>

        {activeTab === "vocal" ? (
          <Suspense fallback={<p className="mt-6 text-xs text-muted">Loading vocal biofeedback…</p>}>
            <VocalToningPanel />
          </Suspense>
        ) : (
        <>

        {error && (
          <p role="alert" className="mt-4 rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-2 text-sm text-red-400">
            {error}
          </p>
        )}

        <div className="mt-6 flex flex-wrap gap-2">
          {listed.map((p) => (
            <button
              key={p.id}
              type="button"
              aria-pressed={p.id === selectedId}
              onClick={() => choose(p.id)}
              className={`rounded-full px-4 py-1.5 text-sm transition-colors ${
                p.id === selectedId
                  ? "bg-accent text-white"
                  : "border border-border text-muted hover:text-foreground"
              }`}
            >
              {p.name}
            </button>
          ))}
        </div>

        {selected && (
          <>
            <div className="mt-2 flex h-72 items-center justify-center">
              <div
                data-testid="pacer-circle"
                data-sensory-mode={governedSensory.mode}
                data-sensory-visual-suppressed={visualSuppressed ? "true" : "false"}
                data-pacer-scale={effectiveCycleScale.toFixed(3)}
                className="flex h-56 w-56 items-center justify-center rounded-full bg-gradient-to-br from-accent/30 to-accent-2/30 ring-1 ring-accent/40"
                style={{ transform: `scale(${scale})`, transition }}
              >
                <span className="text-lg font-medium">
                  {phase ? phase.label : "Ready"}
                </span>
              </div>
            </div>

            <div className="flex items-center justify-center gap-3">
              {running ? (
                <button
                  onClick={stop}
                  className="rounded-full border border-border px-8 py-2.5 text-sm text-muted hover:text-foreground"
                >
                  Stop
                </button>
              ) : (
                <button
                  onClick={start}
                  className="rounded-full bg-gradient-to-r from-accent to-accent-2 px-8 py-2.5 text-sm font-medium text-white"
                >
                  Start
                </button>
              )}
            </div>

            {vibrationAvailable && (
              <div className="mt-4 rounded-xl border border-border bg-surface p-4 text-sm">
                <label className="flex items-start gap-3">
                  <input
                    type="checkbox"
                    checked={vibrate}
                    onChange={(event) => {
                      if (event.target.checked) setVibrate(true);
                      else endVibration();
                    }}
                    className="h-[44px] w-[44px] shrink-0 accent-accent"
                  />
                  <span className="min-w-0 break-words">
                    Vibrate at each breath for this session: one pulse to breathe in, two to breathe out.
                  </span>
                </label>
                <p className="mt-2 text-xs text-muted">
                  If you have a pacemaker or an implanted defibrillator, keep the phone at least 15 cm away from it.
                  Stop if the vibration is uncomfortable.
                </p>
              </div>
            )}

            <section className="mt-8 rounded-xl border border-border bg-surface p-5">
              <p className="font-medium">{selected.name}</p>
              <p className="mt-1 text-sm text-muted">{selected.description}</p>
              <p className="mt-2 font-mono text-xs text-muted">
                {selected.breaths_per_min} breaths/min · in {selected.inhale}s
                {(selected.inhale2 ?? 0) > 0 ? ` · in again ${selected.inhale2}s` : ""}
                {selected.hold_in > 0 ? ` · hold ${selected.hold_in}s` : ""} · out{" "}
                {selected.exhale}s
                {selected.hold_out > 0 ? ` · hold ${selected.hold_out}s` : ""}
              </p>
              {selected.citation && (
                <p className="mt-2 text-xs text-muted">
                  Source: {selected.citation}
                  {selected.timing_source === "self_paced"
                    ? " The source sets the order of the phases, not their seconds; these are the app's default pace."
                    : ""}
                </p>
              )}
              {selected.benefits.length > 0 && (
                <ul className="mt-3 flex flex-wrap gap-2">
                  {selected.benefits.map((b) => (
                    <li
                      key={b}
                      className="rounded-full border border-border px-3 py-1 text-xs text-muted"
                    >
                      {b}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </>
        )}

        <AcousticBreathPanel
          sensorBus={localAcousticBreathBus}
          onStopped={handleAcousticStopped}
        />

        {macroPacing && (
          <section
            aria-label="Local SensorBus breath pacing consumer"
            data-testid="breathe-sensor-bus-consumer"
            data-trust-tier={macroPacing.trustClass}
            data-pacer-scale={effectiveCycleScale.toFixed(3)}
            className="mt-4 rounded-xl border border-border bg-surface p-4 text-xs"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-semibold text-foreground">Local SensorBus Consumer</p>
              <span className="font-mono text-muted">
                {macroPacing.streamId} · {macroPacing.frameId} · {busFramesReceived} frames · ±
                {(macroPacing.uncertaintyNs / 1_000_000).toFixed(0)} ms
              </span>
            </div>
            <p className="mt-1.5 text-muted">
              {macroPacing.locked
                ? `Tier-2 macro lock: measured ${macroPacing.measuredBpm!.toFixed(1)} bpm vs target ${macroPacing.targetBpm.toFixed(1)} bpm (${macroPacing.cadenceDeltaBpm! >= 0 ? "+" : ""}${macroPacing.cadenceDeltaBpm!.toFixed(1)} bpm).`
                : "Tier-3 observational only: holding nominal pacer tempo (1.00×) until steady periodicity lock holds."}
            </p>
            <label className="mt-3 flex items-center gap-3 text-foreground">
              <input
                type="checkbox"
                checked={adaptPacerTempo}
                onChange={(event) => setAdaptPacerTempo(event.target.checked)}
                className="h-5 w-5 shrink-0 accent-accent"
              />
              <span>
                Adapt pacer tempo to acoustic cadence (Tier-2 macro pacing, ±15% cap; current{" "}
                <strong className="font-mono">{effectiveCycleScale.toFixed(2)}×</strong>)
              </span>
            </label>
          </section>
        )}
        </>
        )}
      </main>
    </div>
  );
}
