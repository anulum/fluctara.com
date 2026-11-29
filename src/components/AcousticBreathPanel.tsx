// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Opt-in local acoustic breath-phase microphone panel

"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  classifyBreathPhaseLabel,
  isAcousticBreathSupported,
  localAcousticBreathBus,
  startAcousticBreathSession,
  type AcousticBreathRuntimeHooks,
  type AcousticBreathSession,
  type AcousticBreathSignalFrameV1,
  type AcousticBreathTelemetry,
  type LocalAcousticBreathBus,
} from "@/lib/sensors/acoustic-breath";

/** Props for the zero-hardware local acoustic breath-phase panel. */
export interface AcousticBreathPanelProps {
  /** Optional callback receiving each validated acoustic breath frame. */
  onBreathFrame?: (
    telemetry: AcousticBreathTelemetry,
    frame: AcousticBreathSignalFrameV1,
  ) => void;
  /** Optional callback invoked whenever capture stops or unmounts. */
  onStopped?: () => void;
  /** Optional local in-browser SensorBus channel (defaults to localAcousticBreathBus). */
  sensorBus?: LocalAcousticBreathBus;
  /** Optional runtime hooks for deterministic testing. */
  runtimeHooks?: AcousticBreathRuntimeHooks;
}

const REASON_LABELS: Record<AcousticBreathTelemetry["reason"], string> = {
  warming_up: "Listening for breath cadence…",
  locked: "Locked (Tier-2 macro pacing)",
  low_signal_floor: "Airflow too quiet — move closer to microphone",
  low_periodicity_snr: "Low periodicity SNR — keeping Tier-3 observational",
  no_periodic_breath: "No steady breathing cycle detected yet",
  input_clipped: "Input clipped or bumped — holding safe idle",
};

/**
 * Zero-hardware local microphone acoustic breath-phase extractor panel.
 *
 * Processes 200-2400 Hz airflow envelopes exclusively inside an integrity-verified
 * in-browser AudioWorklet with zero network uploads, strict Tier-2/Tier-3 trust bounds,
 * and one unified AbortSignal-backed startup and route-unmount teardown lifetime.
 */
export function AcousticBreathPanel({
  onBreathFrame,
  onStopped,
  sensorBus = localAcousticBreathBus,
  runtimeHooks,
}: AcousticBreathPanelProps) {
  const supported = isAcousticBreathSupported(runtimeHooks);
  const [active, setActive] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [telemetry, setTelemetry] = useState<AcousticBreathTelemetry | null>(null);

  const mountedRef = useRef(true);
  const startEpochRef = useRef(0);
  const abortControllerRef = useRef<AbortController | null>(null);
  const sessionRef = useRef<AcousticBreathSession | null>(null);
  const busRef = useRef(sensorBus);
  const onStoppedRef = useRef(onStopped);

  useEffect(() => {
    busRef.current = sensorBus;
    onStoppedRef.current = onStopped;
  }, [sensorBus, onStopped]);

  const teardownCapture = useCallback(async () => {
    startEpochRef.current += 1;
    const pendingAbort = abortControllerRef.current;
    abortControllerRef.current = null;
    if (pendingAbort) {
      pendingAbort.abort();
    }
    const current = sessionRef.current;
    sessionRef.current = null;
    if (mountedRef.current) {
      setBusy(false);
      setActive(false);
      setTelemetry(null);
    }
    busRef.current.clear();
    onStoppedRef.current?.();
    if (current) {
      await current.stop();
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      void teardownCapture();
    };
  }, [teardownCapture]);

  const handleStart = useCallback(async () => {
    await teardownCapture();
    if (!mountedRef.current) return;

    const epoch = ++startEpochRef.current;
    const controller = new AbortController();
    abortControllerRef.current = controller;
    setBusy(true);
    setErrorMessage(null);

    const result = await startAcousticBreathSession({
      ...runtimeHooks,
      signal: controller.signal,
      onTelemetry: (next, frame) => {
        if (!mountedRef.current || startEpochRef.current !== epoch || controller.signal.aborted) {
          return;
        }
        setTelemetry(next);
        busRef.current.publish({ telemetry: next, frame });
        onBreathFrame?.(next, frame);
      },
    });

    if (!mountedRef.current || startEpochRef.current !== epoch || controller.signal.aborted) {
      if (result.status === "connected") {
        await result.session.stop();
      }
      return;
    }

    setBusy(false);
    if (result.status === "connected") {
      sessionRef.current = result.session;
      setActive(true);
    } else if (result.status === "aborted") {
      setActive(false);
    } else {
      abortControllerRef.current = null;
      setErrorMessage(result.message);
      setActive(false);
    }
  }, [onBreathFrame, runtimeHooks, teardownCapture]);

  const stage = telemetry?.valid ? classifyBreathPhaseLabel(telemetry.phaseRad) : null;

  return (
    <section
      aria-label="Acoustic breath microphone sensor"
      className="mt-6 rounded-xl border border-border bg-surface p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold">Zero-Hardware Acoustic Breath Sensor</h3>
          <p className="mt-0.5 text-xs text-muted">
            100% local in your browser — raw microphone audio is never recorded, stored, or uploaded.
            Bounded to Tier-2 / Tier-3 macro breath pacing only.
          </p>
        </div>
        {active ? (
          <button
            type="button"
            onClick={() => void teardownCapture()}
            className="rounded-full border border-border px-4 py-1.5 text-xs font-medium text-muted hover:text-foreground"
          >
            Stop Acoustic Sensor
          </button>
        ) : busy ? (
          <button
            type="button"
            onClick={() => void teardownCapture()}
            className="rounded-full border border-border px-4 py-1.5 text-xs font-medium text-muted hover:text-foreground"
          >
            Cancel Startup
          </button>
        ) : (
          <button
            type="button"
            disabled={!supported}
            onClick={() => void handleStart()}
            className="rounded-full bg-accent px-4 py-1.5 text-xs font-medium text-white disabled:opacity-50"
          >
            Enable Acoustic Breath Sensor
          </button>
        )}
      </div>

      {!supported && (
        <p role="note" className="mt-3 text-xs text-muted">
          Your browser does not expose local microphone capture with AudioWorklet. Use the visual pacer
          above or connect a desktop browser supporting AudioWorklet.
        </p>
      )}

      {errorMessage && (
        <p
          role="alert"
          className="mt-3 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-400"
        >
          {errorMessage}
        </p>
      )}

      {active && (
        <div
          role="status"
          data-testid="acoustic-breath-telemetry"
          className="mt-3 grid grid-cols-2 gap-3 rounded-lg border border-border/60 bg-background/50 p-3 text-xs sm:grid-cols-4"
        >
          <div>
            <p className="text-muted">Rate</p>
            <p className="font-mono font-medium">
              {telemetry?.valid ? `${telemetry.breathRateBpm.toFixed(1)} bpm` : "—"}
            </p>
          </div>
          <div>
            <p className="text-muted">Phase</p>
            <p className="font-mono font-medium">
              {stage ? `${stage} (${telemetry!.phaseRad.toFixed(2)} rad)` : "—"}
            </p>
          </div>
          <div>
            <p className="text-muted">SNR / Trust</p>
            <p className="font-mono font-medium">
              {telemetry
                ? `${telemetry.snrDb.toFixed(1)} dB · ${telemetry.trustClass === "tier2_macro_control" ? "Tier-2" : "Tier-3"}`
                : "Warming up…"}
            </p>
          </div>
          <div>
            <p className="text-muted">State</p>
            <p className="font-medium">
              {telemetry ? REASON_LABELS[telemetry.reason] : REASON_LABELS.warming_up}
            </p>
          </div>
        </div>
      )}
    </section>
  );
}
