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

// The numeric order is the Rust worklet_engine wire ABI.
const MODES: readonly ClosedLoopWorkletMode[] = ["sws_plas", "theta_gamma_pac", "rsa_baroreflex"];
const TRUST: readonly WorkletTrustState[] = ["admit", "hold", "off"];
const TIERS: readonly SensorRoutingTier[] = ["inactive", "tier1_sub_cycle_phase_lock", "tier2_macro_control"];
const REFUSALS: readonly WorkletRouteRefusal[] = [
  "none", "bluetooth_a2dp_refused", "total_latency_exceeded_40ms",
  "tier2_insufficient_for_sub_cycle", "route_latency_unmeasured",
  "missing_oscillator_role", "sleep_gate_vetoed",
];

/** Check numeric domains without filling holes or coercing malformed port values. */
function validFields(values: Float64Array | readonly number[]): boolean {
  if (values.length !== CLOSEDLOOP_TELEMETRY_F64_LEN) return false;
  for (let i = 0; i < values.length; i++) {
    if (!Number.isFinite(values[i])) return false;
  }
  for (const i of [11, 14, 15]) {
    if (!Number.isSafeInteger(values[i]) || values[i] < 0) return false;
  }
  for (const i of [6, 8, 12]) {
    if (values[i] < 0 || values[i] > 1) return false;
  }
  return values[7] >= 0 && values[9] >= 0 && values[10] >= 0 && values[13] >= 0;
}

/**
 * Decode an entire worklet report or reject it without synthesizing a trust decision.
 *
 * @param values Exact 16-element numeric telemetry slice emitted by ClosedLoopAudioEngine.
 * @returns Valid snapshot with refusal messaging, or null for malformed data.
 */
export function decodeClosedLoopTelemetry(
  values: Float64Array | readonly number[],
): ClosedLoopWorkletTelemetry | null {
  if (!validFields(values)) return null;
  const mode = MODES[values[0]];
  const trustState = TRUST[values[1]];
  const routingTier = TIERS[values[2]];
  const routeRefusal = REFUSALS[values[3]];
  if (!mode || !trustState || !routingTier || !routeRefusal) return null;

  return {
    mode,
    trustState,
    routingTier,
    routeRefusal,
    refusalReason: refusalMessageFor(routeRefusal),
    sensorPhaseRad: values[4],
    predictedEarPhaseRad: values[5],
    sensorQuality: values[6],
    phaseUncertaintyRad: values[7],
    kuramotoOrderR: values[8],
    totalLatencyMs: values[9],
    actuationLatencyMs: values[10],
    plasBurstCount: values[11],
    envelopeGain: values[12],
    effectiveRhythmHz: values[13],
    renderedFrames: values[14],
    ingestedPackets: values[15],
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

/** Use only the selected telemetry transport. Faults and lifecycle events always use the port. */
export function attachTelemetry(
  node: WorkletNodeLike,
  telemetryReader: ClosedLoopTelemetryReader | null,
  options: ClosedLoopWorkletSessionOptions,
) {
  let stopped = false;
  let portSnapshot: ClosedLoopWorkletTelemetry | null = null;
  // With the shared seqlock, `onTelemetry` is fed by a main-thread poll; a snapshot whose
  // rendered-frame count has not moved is not delivered twice.
  let lastPolledFrames = -1;
  const telemetryPoll =
    telemetryReader && options.onTelemetry
      ? setInterval(() => {
          const snapshot = telemetryReader.read();
          if (!snapshot || snapshot.renderedFrames === lastPolledFrames) return;
          lastPolledFrames = snapshot.renderedFrames;
          options.onTelemetry?.(snapshot);
        }, CLOSEDLOOP_TELEMETRY_POLL_MS)
      : null;
  node.port.onmessage = (event) => {
    if (stopped) return;
    const payload = event.data as {
      type?: string;
      values?: number[];
      mode?: unknown;
      reason?: string;
      droppedSlots?: number;
      totalDroppedSlots?: number;
    } | null;
    if (payload?.type === "telemetry") {
      if (telemetryReader) return;
      portSnapshot = Array.isArray(payload.values) ? decodeClosedLoopTelemetry(payload.values) : null;
      if (portSnapshot) options.onTelemetry?.(portSnapshot);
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
    /** Never substitute an older admission for an unreadable report. */
    readTelemetry(): ClosedLoopWorkletTelemetry | null {
      if (stopped) return null;
      return telemetryReader ? telemetryReader.read() : portSnapshot;
    },
    /** Invalidate both transports before the asynchronous audio fade starts. */
    stopPolling(): void {
      stopped = true;
      portSnapshot = null;
      if (telemetryPoll !== null) clearInterval(telemetryPoll);
    },
  };
}
