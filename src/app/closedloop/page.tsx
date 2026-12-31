// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Closed-loop biofeedback: server macro adaptation and sub-5 ms WebAssembly AudioWorklet actuation.
"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth";
import { bandForBeat } from "@/lib/bands";
import { AppHeader } from "@/components/AppHeader";
import { DualLensToggle } from "@/components/DualLensToggle";
import { EvidencePill } from "@/components/EvidencePill";
import { TactileStemPanel } from "@/components/TactileStemPanel";
import { calibrationPassportApi } from "@/lib/calibration-passport-api";
import type { ClosedLoopEngineChoice } from "@/lib/closedloop-defaults";
import { closedLoopRoutePresetLatencyMs } from "@/lib/closedloop-output-routing";
import {
  CLOSEDLOOP_PARADIGM_OPTIONS,
  CLOSEDLOOP_CARRIER_HZ,
  confirmClosedLoopSafetyResume,
  eraseClosedLoopSafetyFlight,
  manualClosedLoopSafetyStop,
  pairClosedLoopBleSensor,
  pairClosedLoopSerialSensor,
  registerClosedLoopPageMount,
  resetClosedLoopTrustGate,
  selectClosedLoopOutputSink,
  selectClosedLoopParadigm,
  selectClosedLoopRoutePreset,
  setClosedLoopCoherence,
  setClosedLoopLoopbackCalibration,
  setClosedLoopOutputSinks,
  startClosedLoopSession,
  stopClosedLoopSession,
  unplugClosedLoopBleSensor,
  unplugClosedLoopSerialSensor,
  unregisterClosedLoopPageMount,
  useClosedLoopStore,
  type ClosedLoopRoutePreset,
} from "@/lib/closedloop-session-store";
import {
  closedLoopRouteEligibilityLabel,
  closedLoopTrustGateLabel,
} from "@/lib/cockpit-readiness";
import { listAudioOutputSinks } from "@/lib/loopback-calibration";
import { safetySupervisorEngaged, useRampedSafetyDose } from "@/lib/safety-actuator";
import { usePresentationLens } from "@/lib/presentation-lens";
import { resolveReviewedEvidence, useReviewedClaimDisclosures } from "@/lib/reviewed-evidence";
import { detectBrowserSensorSupport } from "@/lib/sensor-bus";

/** Steady rhythm the tactile stem follows for each actuation engine. */
function tactileRhythmHz(engine: ClosedLoopEngineChoice, targetHz: number): number {
  if (engine === "sws_plas") return 0.85;
  if (engine === "theta_gamma_pac") return 6;
  if (engine === "rsa_baroreflex") return 0.1;
  return targetHz;
}

/** Closed-loop biofeedback workspace supporting both server macro rules and sub-5 ms AudioWorklet modes. */
export default function ClosedLoopPage() {
  const { user, hydrated } = useAuth();
  const lens = usePresentationLens();
  const router = useRouter();
  const store = useClosedLoopStore();
  const [sensorSupport] = useState(() => detectBrowserSensorSupport());
  const mountTokenRef = useRef<number>(0);
  const { engineChoice } = store;
  const safetyDose = useRampedSafetyDose({
    engaged: safetySupervisorEngaged(store),
    optical: store.safety?.optical,
    firstDecisionMs: store.safetyFirstDecisionMs,
  });
  const calibratedSinkId = store.loopbackCalibration?.output_sink_id;
  const { items: claimDisclosures, state: claimsState } = useReviewedClaimDisclosures(
    Boolean(user),
    user?.id ?? null,
    { sourceIds: [engineChoice, `closedloop:${engineChoice}`] },
  );

  useEffect(() => {
    const token = registerClosedLoopPageMount();
    mountTokenRef.current = token;
    return () => {
      unregisterClosedLoopPageMount(token);
    };
  }, []);

  useEffect(() => {
    if (hydrated && !user) router.replace("/login");
  }, [hydrated, user, router]);

  useEffect(() => {
    if (!hydrated || !user) return;
    const controller = new AbortController();
    calibrationPassportApi
      .read(controller.signal)
      .then((passport) => {
        if (!controller.signal.aborted) {
          setClosedLoopLoopbackCalibration(passport?.components.audio_loopback ?? null);
        }
      })
      .catch(() => {
        // The passport is optional here; an uncalibrated route stays fail-closed.
      });
    return () => controller.abort();
  }, [hydrated, user]);

  useEffect(() => {
    let active = true;
    const refreshSinks = () => {
      void listAudioOutputSinks()
        .then((list) => {
          if (active) setClosedLoopOutputSinks(list);
        })
        .catch(() => {
          if (active) setClosedLoopOutputSinks([]);
        });
    };
    refreshSinks();
    // Effects run only in the browser; mediaDevices is absent outside secure contexts.
    const md = navigator.mediaDevices as MediaDevices | undefined;
    md?.addEventListener?.("devicechange", refreshSinks);
    return () => {
      active = false;
      md?.removeEventListener?.("devicechange", refreshSinks);
    };
  }, [calibratedSinkId]);

  if (!hydrated || !user) {
    return (
      <div className="flex-1 flex items-center justify-center text-muted">Loading…</div>
    );
  }

  const {
    running,
    starting,
    initialResolution,
    routePreset,
    coherence,
    targetHz,
    lastRr,
    log,
    error,
    choiceNeeded,
    bleSession,
    serialSession,
    liveProjection,
    workletTelemetry,
    trustFault,
    routeAssessment,
    workletSharedSab,
    multichannelHost,
    outputSinks,
    selectedSinkId,
    safety,
  } = store;

  const bleSupported = sensorSupport.webBluetooth;
  const serialSupported = sensorSupport.webSerial;
  const heartRate = lastRr ? Math.round(60000 / lastRr) : null;
  const isWorkletMode = engineChoice !== "server_macro";
  const tier1Selected = engineChoice === "sws_plas" || engineChoice === "theta_gamma_pac";
  const refusalNotice =
    (tier1Selected ? routeAssessment?.refusalReason : null) ??
    workletTelemetry?.refusalReason ?? null;
  const concreteOutputSinks = outputSinks.filter((s) => s.concrete);
  const presetLatencyMs = closedLoopRoutePresetLatencyMs(routePreset);
  const configuredRouteLabel =
    presetLatencyMs !== null
      ? `${presetLatencyMs.toFixed(1)} ms (configured preset)`
      : "Wired default (no override)";
  const liveWorklet = running && isWorkletMode;
  const measuredOutput =
    liveWorklet && presetLatencyMs === null && routeAssessment?.latencyMeasured
      ? `${routeAssessment.outputLatencyMs.toFixed(1)} ms (output)`
      : "Unmeasured";
  const actuationDelay =
    liveWorklet && workletTelemetry?.actuationLatencyMs
      ? `${workletTelemetry.actuationLatencyMs.toFixed(2)} ms (worklet)`
      : "Unmeasured";
  const routeEligibility = closedLoopRouteEligibilityLabel({
    running,
    engineChoice,
    error,
    workletTelemetry,
    routeAssessment,
  });
  const trustGateStatus = closedLoopTrustGateLabel({
    running,
    engineChoice,
    error,
    trustFault,
    workletTelemetry,
  });
  const closedLoopDisclosure = resolveReviewedEvidence({
    disclosures: claimDisclosures,
    claimsState,
    sourceIds: [engineChoice, `closedloop:${engineChoice}`],
  });

  return (
    <div className="flex-1">
      <AppHeader />

      <main className="mx-auto max-w-3xl px-6 py-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-xl font-semibold">Closed-loop biofeedback</h2>
            <EvidencePill disclosure={closedLoopDisclosure} />
          </div>
          <DualLensToggle />
        </div>
        {lens === "instrumentation" && (
          <dl
            data-testid="closedloop-instrumentation-panel"
            className="mt-3 grid gap-3 rounded-xl border border-border bg-surface p-3 text-xs sm:grid-cols-4"
          >
            <div>
              <dt className="uppercase tracking-wide text-muted">Carrier / Target</dt>
              <dd className="mt-0.5 font-mono text-foreground">
                {CLOSEDLOOP_CARRIER_HZ} Hz / {targetHz.toFixed(2)} Hz
              </dd>
            </div>
            <div>
              <dt className="uppercase tracking-wide text-muted">Engine</dt>
              <dd className="mt-0.5 font-mono text-foreground">{engineChoice}</dd>
            </div>
            <div>
              <dt className="uppercase tracking-wide text-muted">Configured route</dt>
              <dd className="mt-0.5 font-mono text-foreground">{configuredRouteLabel}</dd>
            </div>
            <div>
              <dt className="uppercase tracking-wide text-muted">Measured latency</dt>
              <dd className="mt-0.5 font-mono text-foreground">{measuredOutput}</dd>
            </div>
            <div>
              <dt className="uppercase tracking-wide text-muted">Actuation delay</dt>
              <dd className="mt-0.5 font-mono text-foreground">{actuationDelay}</dd>
            </div>
            <div>
              <dt className="uppercase tracking-wide text-muted">Route eligibility</dt>
              <dd className="mt-0.5 font-mono text-foreground">{routeEligibility}</dd>
            </div>
            <div>
              <dt className="uppercase tracking-wide text-muted">Sensor trust gate</dt>
              <dd className="mt-0.5 font-mono text-foreground">{trustGateStatus}</dd>
            </div>
            <div>
              <dt className="uppercase tracking-wide text-muted">Coherence R</dt>
              <dd className="mt-0.5 font-mono text-foreground">
                {running && workletTelemetry
                  ? workletTelemetry.kuramotoOrderR.toFixed(2)
                  : "Unmeasured"}
              </dd>
            </div>
            <div>
              <dt className="uppercase tracking-wide text-muted">Sensor quality</dt>
              <dd className="mt-0.5 font-mono text-foreground">
                {running && workletTelemetry
                  ? `${Math.round(workletTelemetry.sensorQuality * 100)}%`
                  : "Unmeasured"}
              </dd>
            </div>
            <div>
              <dt className="uppercase tracking-wide text-muted">SNR</dt>
              <dd className="mt-0.5 font-mono text-foreground">Unmeasured</dd>
            </div>
            <div>
              <dt className="uppercase tracking-wide text-muted">Loudness (LAeq)</dt>
              <dd className="mt-0.5 font-mono text-foreground">Unmeasured</dd>
            </div>
          </dl>
        )}
        <p className="mt-1 text-sm text-muted">
          Choose server-adapted macro tone rules or the local WebAssembly AudioWorklet engine for
          sub-5 ms slow-wave up-state clicks (SWS PLAS), EEG theta-gamma coupling (PAC), and 0.1 Hz
          cardiorespiratory baroreflex pacing.
        </p>

        {error && (
          <p role="alert" className="mt-4 rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-2 text-sm text-red-400">
            {error}
          </p>
        )}

        {choiceNeeded && (
          <p
            role="alert"
            className="mt-4 rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-300"
          >
            The paired sensor&apos;s readings need the biometric choice, so the loop took none of
            them. Give it on the{" "}
            <Link href="/privacy" className="underline">
              privacy page
            </Link>
            , or unplug the sensor to go back to the demonstration, which needs none.
          </p>
        )}

        {trustFault && (
          <div
            role="alert"
            className="mt-4 rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-300"
          >
            Sensor ring overflow dropped {trustFault.totalDroppedSlots} packet
            {trustFault.totalDroppedSlots === 1 ? "" : "s"} ({trustFault.reason}); closed-loop
            actuation is latched off until you reset the trust gate.
          </div>
        )}

        {refusalNotice && (
          <div
            role="alert"
            className="mt-4 rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-300"
          >
            {refusalNotice}
          </div>
        )}

        {routeAssessment?.isMonoDestination && (
          <p className="mt-3 rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-2 text-xs text-amber-300">
            Mono audio destination detected: dichotic left/right carrier separation requires stereo
            headphones with OS mono-audio disabled.
          </p>
        )}

        <div className="mt-6 grid gap-4 sm:grid-cols-3">
          <div className="rounded-xl border border-border bg-surface p-4">
            <p className="font-mono text-2xl">
              {isWorkletMode && workletTelemetry
                ? workletTelemetry.effectiveRhythmHz.toFixed(2)
                : targetHz.toFixed(2)}
            </p>
            <p className="text-[10px] uppercase tracking-wide text-muted">Target beat Hz</p>
          </div>
          <div className="rounded-xl border border-border bg-surface p-4">
            <p className="font-mono text-2xl">{bandForBeat(targetHz)}</p>
            <p className="text-[10px] uppercase tracking-wide text-muted">Band</p>
          </div>
          <div className="rounded-xl border border-border bg-surface p-4">
            <p className="font-mono text-2xl">{heartRate ?? "—"}</p>
            <p className="text-[10px] uppercase tracking-wide text-muted">
              {bleSession ? `Live HR bpm (${bleSession.label})` : "Sim. HR bpm"}
            </p>
          </div>
        </div>

        <div className="mt-6 rounded-xl border border-border bg-surface p-5">
          <div className="mb-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-medium uppercase tracking-wide text-muted">
                Actuation engine
              </p>
              <span
                role="status"
                className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                  initialResolution.localWasmCapable
                    ? "bg-emerald-500/15 text-emerald-300"
                    : "border border-amber-500/30 bg-amber-500/10 text-amber-300"
                }`}
              >
                {initialResolution.localWasmCapable
                  ? "Local WebAssembly AudioWorklet default (cross-origin isolated)"
                  : initialResolution.fallbackReason}
              </span>
            </div>
            {initialResolution.tier1QualificationNote && (
              <p className="mt-1.5 text-xs text-muted">
                {initialResolution.tier1QualificationNote}
              </p>
            )}
            <div className="mt-2 flex flex-wrap gap-2" role="group" aria-label="Actuation engine">
              {CLOSEDLOOP_PARADIGM_OPTIONS.map((opt) => {
                const selected = engineChoice === opt.id;
                const lockedWhileMacro =
                  (running || starting) &&
                  ((engineChoice === "server_macro" && opt.id !== "server_macro") ||
                    (engineChoice !== "server_macro" && opt.id === "server_macro"));
                return (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={lockedWhileMacro}
                    aria-pressed={selected}
                    onClick={() => selectClosedLoopParadigm(opt.id)}
                    className={`rounded-full border px-3.5 py-1.5 text-xs font-medium transition ${
                      selected
                        ? "border-accent bg-accent/15 text-accent"
                        : "border-border text-muted hover:text-foreground disabled:opacity-40"
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {isWorkletMode && (
            <label className="mb-4 flex flex-wrap items-center gap-3 text-sm text-muted">
              <span className="w-32 shrink-0">Audio route</span>
              <select
                aria-label="Audio output route"
                value={routePreset}
                onChange={(e) => selectClosedLoopRoutePreset(e.target.value as ClosedLoopRoutePreset)}
                className="flex-1 rounded-lg border border-border bg-background px-3 py-1.5 text-xs text-foreground"
              >
                <option value="wired">Wired / USB headphones</option>
                <option value="bluetooth_a2dp">Bluetooth A2DP (no Tier-1)</option>
                <option value="high_latency_wired">Buffered output (65 ms preset)</option>
              </select>
            </label>
          )}

          {isWorkletMode && concreteOutputSinks.length > 0 && (
            <label className="mb-4 flex flex-wrap items-center gap-3 text-sm text-muted">
              <span className="w-32 shrink-0">Output sink</span>
              <select
                aria-label="Pinned audio output sink"
                value={selectedSinkId}
                onChange={(e) => selectClosedLoopOutputSink(e.target.value)}
                className="flex-1 rounded-lg border border-border bg-background px-3 py-1.5 text-xs text-foreground"
              >
                {concreteOutputSinks.map((sink) => (
                  <option key={sink.deviceId} value={sink.deviceId}>
                    {sink.label}
                  </option>
                ))}
              </select>
            </label>
          )}

          <label className="flex items-center gap-3 text-sm text-muted">
            <span className="w-24 shrink-0">Coherence</span>
            <input
              type="range"
              min={0}
              max={1}
              step={0.01}
              value={coherence}
              onChange={(e) => setClosedLoopCoherence(Number(e.target.value))}
              aria-label="Coherence"
              className="flex-1 accent-accent"
            />
            <span className="w-10 text-right font-mono">{Math.round(coherence * 100)}%</span>
          </label>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <button
              onClick={() =>
                running || starting ? stopClosedLoopSession() : void startClosedLoopSession()
              }
              className="rounded-full bg-gradient-to-r from-accent to-accent-2 px-6 py-2.5 text-sm font-medium text-white"
            >
              {running || starting ? "Stop session" : "Start session"}
            </button>
            {bleSession ? (
              <button
                type="button"
                onClick={() => void unplugClosedLoopBleSensor()}
                className="rounded-full border border-border px-4 py-2 text-xs font-medium text-muted hover:text-foreground"
              >
                Unplug BLE sensor
              </button>
            ) : (
              <button
                type="button"
                disabled={!bleSupported}
                onClick={() => void pairClosedLoopBleSensor(mountTokenRef.current)}
                className="rounded-full border border-border px-4 py-2 text-xs font-medium text-foreground hover:border-accent disabled:opacity-40"
              >
                Connect BLE heart rate
              </button>
            )}
            {serialSession ? (
              <button
                type="button"
                onClick={() => void unplugClosedLoopSerialSensor()}
                className="rounded-full border border-border px-4 py-2 text-xs font-medium text-muted hover:text-foreground"
              >
                Unplug WebSerial sensor
              </button>
            ) : (
              <button
                type="button"
                disabled={!serialSupported}
                onClick={() => void pairClosedLoopSerialSensor(mountTokenRef.current)}
                className="rounded-full border border-border px-4 py-2 text-xs font-medium text-foreground hover:border-accent disabled:opacity-40"
              >
                Connect WebSerial sensor
              </button>
            )}
            {workletTelemetry?.trustState === "off" && (
              <button
                type="button"
                onClick={() => resetClosedLoopTrustGate()}
                className="rounded-full border border-amber-500/40 px-4 py-2 text-xs font-medium text-amber-300 hover:border-amber-400"
              >
                Reset trust gate
              </button>
            )}
            {running && (
              <button
                type="button"
                onClick={() => manualClosedLoopSafetyStop()}
                className="rounded-full border border-border px-4 py-2 text-xs font-medium text-foreground"
              >
                Safety stop
              </button>
            )}
            {safety && safety.state !== "monitoring" && (
              <button
                type="button"
                onClick={() => confirmClosedLoopSafetyResume()}
                className="rounded-full border border-border px-4 py-2 text-xs font-medium text-foreground"
              >
                Confirm resume
              </button>
            )}
            {running && (
              <button
                type="button"
                onClick={() => eraseClosedLoopSafetyFlight()}
                className="rounded-full border border-border px-4 py-2 text-xs font-medium text-muted"
              >
                Erase safety record
              </button>
            )}
          </div>
          {safetyDose.status ? (
            <p className="mt-3 text-sm text-foreground" role="status" data-testid="safety-dose-status">
              {safetyDose.status}
            </p>
          ) : null}
          {safety && (
            <p className="mt-3 font-mono text-xs text-muted" data-testid="safety-optical">
              optical {safetyDose.opticalScale.toFixed(2)} audio {safety.audio.toFixed(2)} haptic{" "}
              {safety.haptic.toFixed(2)} {safety.state}
            </p>
          )}

          {isWorkletMode && workletTelemetry && (
            <div className="mt-4 grid gap-3 rounded-lg border border-border bg-background/60 p-3 font-mono text-xs sm:grid-cols-4">
              <div>
                <p className="text-[10px] uppercase text-muted">Trust gate</p>
                <p>{workletTelemetry.trustState}</p>
              </div>
              <div>
                <p className="text-[10px] uppercase text-muted">
                  Worklet ({workletSharedSab ? "SAB ring" : "Port"})
                </p>
                <p>{actuationDelay}</p>
              </div>
              <div>
                <p className="text-[10px] uppercase text-muted">Ear φ · Kuramoto R</p>
                <p>
                  {workletTelemetry.predictedEarPhaseRad.toFixed(2)} rad ·{" "}
                  {workletTelemetry.kuramotoOrderR.toFixed(2)}
                </p>
              </div>
              <div>
                <p className="text-[10px] uppercase text-muted">
                  {workletTelemetry.mode === "sws_plas" ? "PLAS bursts" : "Envelope"}
                </p>
                <p>
                  {workletTelemetry.mode === "sws_plas"
                    ? workletTelemetry.plasBurstCount
                    : `${Math.round(workletTelemetry.envelopeGain * 100)}%`}
                </p>
              </div>
            </div>
          )}

          {liveProjection && (
            <p className="mt-3 font-mono text-xs text-muted">
              Sensor bus: {liveProjection.tier} · φ {liveProjection.phase_rad.toFixed(2)} rad · q{" "}
              {Math.round(liveProjection.quality * 100)}%
            </p>
          )}
        </div>

        <TactileStemPanel
          sessionPlaying={running}
          audioGraph={multichannelHost}
          rhythm={{ kind: "steady", rhythmHz: tactileRhythmHz(engineChoice, targetHz) }}
        />

        <section className="mt-8">
          <h3 className="text-sm font-semibold uppercase tracking-wide text-muted">
            Adaptations
          </h3>
          {log.length === 0 ? (
            <p className="mt-3 text-sm text-muted">No adaptations yet.</p>
          ) : (
            <ul className="mt-3 divide-y divide-border overflow-hidden rounded-xl border border-border">
              {log.map((a) => (
                <li
                  key={a.at}
                  className="flex items-center justify-between px-4 py-2 text-sm"
                >
                  <span className="font-mono">{a.targetHz.toFixed(2)} Hz</span>
                  <span className="rounded-full bg-accent/15 px-2 py-0.5 text-xs text-accent">
                    {bandForBeat(a.targetHz)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </main>
    </div>
  );
}
