// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Shared telemetry snapshots and worklet event delivery

import type { SensorRoutingTier } from "../sensor-bus";
import type {
  ClosedLoopWorkletMode,
  WorkletTrustState,
  WorkletRouteRefusal,
  ClosedLoopWorkletTelemetry,
  ClosedLoopTelemetryReader,
  WorkletNodeLike,
  ClosedLoopWorkletSessionOptions,
  ClosedLoopSafetyDecision,
} from "./contracts";
import { refusalMessageFor } from "./route";

/** Number of f64 fields in the exported WASM worklet telemetry vector. */
export const CLOSEDLOOP_TELEMETRY_F64_LEN = 16;

/** Byte size of the SharedArrayBuffer seqlock telemetry segment (8-byte Int32 header + 16 f64s). */
export const CLOSEDLOOP_TELEMETRY_SAB_BYTES = 8 + CLOSEDLOOP_TELEMETRY_F64_LEN * 8;

/**
 * Main-thread interval, in milliseconds, at which `onTelemetry` reads the shared seqlock.
 *
 * With a `SharedArrayBuffer` the worklet posts no telemetry messages (no allocation or
 * structured clone on the audio thread), so a callback is fed from this poll instead; it
 * matches the port cadence of 18 quanta of 128 frames at 48 kHz.
 */
export const CLOSEDLOOP_TELEMETRY_POLL_MS = 48;

/**
 * Decode a 16-element raw `f64` worklet telemetry array into a structured object.
 *
 * @param values 16-element numeric telemetry slice emitted by `ClosedLoopAudioEngine`.
 * @returns Strongly typed telemetry snapshot with caller-safe refusal messaging.
 */
export function decodeClosedLoopTelemetry(
  values: Float64Array | readonly number[],
): ClosedLoopWorkletTelemetry {
  const modeNum = Math.trunc(values[0] ?? 0);
  const mode: ClosedLoopWorkletMode =
    modeNum === 1 ? "theta_gamma_pac" : modeNum === 2 ? "rsa_baroreflex" : "sws_plas";

  const trustNum = Math.trunc(values[1] ?? 1);
  const trustState: WorkletTrustState =
    trustNum === 0 ? "admit" : trustNum === 2 ? "off" : "hold";

  const tierNum = Math.trunc(values[2] ?? 0);
  const routingTier: SensorRoutingTier =
    tierNum === 1
      ? "tier1_sub_cycle_phase_lock"
      : tierNum === 2
        ? "tier2_macro_control"
        : "inactive";

  const refNum = Math.trunc(values[3] ?? 0);
  const routeRefusal: WorkletRouteRefusal =
    refNum === 1
      ? "bluetooth_a2dp_refused"
      : refNum === 2
        ? "total_latency_exceeded_40ms"
        : refNum === 3
          ? "tier2_insufficient_for_sub_cycle"
          : refNum === 4
            ? "route_latency_unmeasured"
            : refNum === 5
              ? "missing_oscillator_role"
              : "none";

  return {
    mode,
    trustState,
    routingTier,
    routeRefusal,
    refusalReason: refusalMessageFor(routeRefusal),
    sensorPhaseRad: Number(values[4] ?? 0),
    predictedEarPhaseRad: Number(values[5] ?? 0),
    sensorQuality: Number(values[6] ?? 0),
    phaseUncertaintyRad: Number(values[7] ?? 0),
    kuramotoOrderR: Number(values[8] ?? 0),
    totalLatencyMs: Number(values[9] ?? 0),
    actuationLatencyMs: Number(values[10] ?? 0),
    plasBurstCount: Math.trunc(Number(values[11] ?? 0)),
    envelopeGain: Number(values[12] ?? 0),
    effectiveRhythmHz: Number(values[13] ?? 0),
    renderedFrames: Math.trunc(Number(values[14] ?? 0)),
    ingestedPackets: Math.trunc(Number(values[15] ?? 0)),
  };
}

/**
 * Create a seqlock telemetry reader over a `SharedArrayBuffer` shared with the worklet.
 *
 * @param existingBuffer Optional pre-allocated `SharedArrayBuffer` of at least `CLOSEDLOOP_TELEMETRY_SAB_BYTES`.
 * @returns Seqlock telemetry reader, or `null` when `SharedArrayBuffer` is unavailable.
 */
export function createClosedLoopTelemetryReader(
  existingBuffer?: SharedArrayBuffer,
): ClosedLoopTelemetryReader | null {
  if (typeof SharedArrayBuffer === "undefined") {
    return null;
  }
  let sab: SharedArrayBuffer;
  try {
    sab = existingBuffer ?? new SharedArrayBuffer(CLOSEDLOOP_TELEMETRY_SAB_BYTES);
  } catch {
    return null;
  }
  if (sab.byteLength < CLOSEDLOOP_TELEMETRY_SAB_BYTES) {
    throw new RangeError(
      `Telemetry SharedArrayBuffer must be at least ${CLOSEDLOOP_TELEMETRY_SAB_BYTES} bytes`,
    );
  }
  const seqView = new Int32Array(sab, 0, 2);
  const dataView = new Float64Array(sab, 8, CLOSEDLOOP_TELEMETRY_F64_LEN);
  const scratch = new Float64Array(CLOSEDLOOP_TELEMETRY_F64_LEN);

  return {
    buffer: sab,
    read(): ClosedLoopWorkletTelemetry | null {
      for (let attempt = 0; attempt < 2; attempt += 1) {
        const seq1 = Atomics.load(seqView, 0);
        if (seq1 === 0 || (seq1 & 1) !== 0) {
          return null;
        }
        for (let i = 0; i < CLOSEDLOOP_TELEMETRY_F64_LEN; i += 1) {
          scratch[i] = dataView[i];
        }
        const seq2 = Atomics.load(seqView, 0);
        if (seq1 === seq2) {
          return decodeClosedLoopTelemetry(scratch);
        }
      }
      return null;
    },
  };
}

/** Poll the shared reader when present and preserve the last port or shared snapshot. */
export function attachTelemetry(
  node: WorkletNodeLike,
  telemetryReader: ClosedLoopTelemetryReader | null,
  options: ClosedLoopWorkletSessionOptions,
) {
  let latestTelemetry: ClosedLoopWorkletTelemetry | null = null;
  // With the shared seqlock, `onTelemetry` is fed by a main-thread poll; a snapshot whose
  // rendered-frame count has not moved is not delivered twice.
  let lastPolledFrames = -1;
  const telemetryPoll =
    telemetryReader && options.onTelemetry
      ? setInterval(() => {
          const snapshot = telemetryReader.read();
          if (!snapshot || snapshot.renderedFrames === lastPolledFrames) return;
          lastPolledFrames = snapshot.renderedFrames;
          latestTelemetry = snapshot;
          options.onTelemetry?.(snapshot);
        }, CLOSEDLOOP_TELEMETRY_POLL_MS)
      : null;
  node.port.onmessage = (event) => {
    const payload = event.data as {
      type?: string;
      values?: number[];
      mode?: unknown;
      reason?: string;
      droppedSlots?: number;
      totalDroppedSlots?: number;
    } | null;
    if (payload?.type === "telemetry" && Array.isArray(payload.values)) {
      latestTelemetry = decodeClosedLoopTelemetry(payload.values);
      options.onTelemetry?.(latestTelemetry);
    } else if (payload?.type === "trust_fault" && payload.reason === "ring_overflow") {
      options.onTrustFault?.({
        reason: "ring_overflow",
        droppedSlots: Math.max(1, Math.trunc(Number(payload.droppedSlots) || 1)),
        totalDroppedSlots: Math.max(1, Math.trunc(Number(payload.totalDroppedSlots) || 1)),
      });
    } else if (payload?.type === "stopped") {
      options.onStopped?.();
    } else if (payload?.type === "safety_decision" || payload?.type === "safety_fault") {
      const decision = payload as {
        optical?: unknown;
        audio?: unknown;
        haptic?: unknown;
        state?: unknown;
        resumed?: unknown;
        call?: unknown;
      };
      const state =
        decision.state === "grounding_ramp" || decision.state === "latched_idle"
          ? decision.state
          : "monitoring";
      const entry = (decision as { flightEntry?: ClosedLoopSafetyDecision["flightEntry"] }).flightEntry;
      const faultCall =
        payload.type === "safety_fault" && typeof decision.call === "string" && decision.call.length > 0
          ? decision.call
          : undefined;
      options.onSafety?.({
        optical: Number(decision.optical),
        audio: Number(decision.audio),
        haptic: Number(decision.haptic),
        state,
        resumed: decision.resumed === true,
        flightEntry: entry && typeof entry === "object" ? entry : null,
        ...(faultCall ? { faultCall } : {}),
      });
    } else if (payload?.type === "mode_refused" && payload.reason === "missing_oscillator_role") {
      const refusedMode: ClosedLoopWorkletMode | "unknown" =
        payload.mode === "theta_gamma_pac" || payload.mode === 1
          ? "theta_gamma_pac"
          : payload.mode === "rsa_baroreflex" || payload.mode === 2
            ? "rsa_baroreflex"
            : payload.mode === "sws_plas" || payload.mode === 0
              ? "sws_plas"
              : "unknown";
      options.onModeRefused?.({
        mode: refusedMode,
        reason: "missing_oscillator_role",
        message: refusalMessageFor("missing_oscillator_role") as string,
      });
    }
  };

  return {
    /** Prefer a consistent shared snapshot and otherwise return the last observed sample, if any. */
    readTelemetry(): ClosedLoopWorkletTelemetry | null {
      const fromSab = telemetryReader?.read() ?? null;
      if (fromSab) {
        latestTelemetry = fromSab;
      }
      return latestTelemetry;
    },
    /** Stop periodic shared reads without disconnecting the worklet message port. */
    stopPolling(): void {
      if (telemetryPoll !== null) clearInterval(telemetryPoll);
    },
  };
}
