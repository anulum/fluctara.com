// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Route correspondence and Tier-1 admission checks for stored loopback receipts

import {
  LOOPBACK_MAX_JITTER_MS,
  LOOPBACK_MIN_PSLR_DB,
  LOOPBACK_ROUND_TRIP_UPPER_BOUND,
  LOOPBACK_ROUND_TRIP_UPPER_BOUND_BUDGET_ID,
  LOOPBACK_ROUND_TRIP_UPPER_BOUND_MEASURE_ID,
  LOOPBACK_TIER1_MAX_ROUND_TRIP_MS,
  loopbackAlignmentUncertaintyMs,
  type AudioLoopbackComponent,
} from "./calibration-passport-contracts";
import { isConcreteAudioSinkId } from "./loopback-sinks";

/** Options for evaluating whether a stored loopback receipt corresponds to an active route. */
export interface LoopbackRouteCheckOptions {
  /** Active `AudioContext` sample rate in hertz; required and must match exactly. */
  sampleRateHz?: number | null;
  /** Resolved concrete `audiooutput` sink ID bound to the active `AudioContext`. */
  sinkId?: string | null;
  /** Optional active sink label; when supplied, mismatches fail closed. */
  sinkLabel?: string | null;
  /** Reference wall-clock epoch milliseconds for expiry verification (defaults to `Date.now()`). */
  nowMs?: number;
}

/**
 * Determine whether a stored loopback component is unexpired and bound to the exact
 * active output sink (`output_sink_id`), sample rate, and report contract.
 *
 * Fails closed whenever resolved sink correspondence, sample rate, or report validity is absent.
 */
export function isLoopbackReceiptMatchingRoute(
  component: AudioLoopbackComponent | null | undefined,
  options: LoopbackRouteCheckOptions = {},
): boolean {
  if (!component) return false;
  if (component.provenance !== "user_attested_loopback") return false;
  if (component.qualification_kind !== LOOPBACK_ROUND_TRIP_UPPER_BOUND) return false;

  const report = component.timing_report;
  if (
    !report ||
    report.schema !== "fluctara.timing-qualification.v1" ||
    report.phase !== "loopback" ||
    report.budget.budget_id !== LOOPBACK_ROUND_TRIP_UPPER_BOUND_BUDGET_ID ||
    report.measure_qualification_id !== LOOPBACK_ROUND_TRIP_UPPER_BOUND_MEASURE_ID
  ) {
    return false;
  }

  const nowMs = options.nowMs ?? Date.now();
  const expiresMs = Date.parse(report.expires_at);
  if (!Number.isFinite(expiresMs) || expiresMs <= nowMs) {
    return false;
  }

  if (
    typeof options.sampleRateHz !== "number" ||
    !Number.isFinite(options.sampleRateHz) ||
    Math.trunc(options.sampleRateHz) !== component.sample_rate_hz
  ) {
    return false;
  }

  // Require concrete, matching resolved sink IDs on both receipt and active route.
  if (!isConcreteAudioSinkId(component.output_sink_id) || !isConcreteAudioSinkId(options.sinkId)) {
    return false;
  }
  if (component.output_sink_id.trim() !== options.sinkId.trim()) {
    return false;
  }

  // If a sink label is also present on the active route, verify label correspondence too.
  if (typeof options.sinkLabel === "string" && options.sinkLabel.trim().length > 0) {
    if (options.sinkLabel.trim().toLowerCase() !== component.output_device_label.trim().toLowerCase()) {
      return false;
    }
  }
  return true;
}

/**
 * Determine whether a stored user-attested acoustic loopback component conservatively qualifies
 * an audio output route under the strict `< 40 ms` Tier-1 phase-locking ceiling.
 *
 * Fails closed on low SNR (`< 18 dB`), conservative round-trip + alignment uncertainty
 * (`>= 40 ms`), excessive jitter (`> 5 ms`), expired reports, sample-rate mismatches, or
 * missing/mismatched concrete output sink identity.
 */
export function isLoopbackUpperBoundQualified(
  component: AudioLoopbackComponent | null | undefined,
  options: LoopbackRouteCheckOptions = {},
): boolean {
  if (!component || !isLoopbackReceiptMatchingRoute(component, options)) {
    return false;
  }
  if (!component.upper_bound_admitted || component.refusal_reason !== "none") return false;
  if (
    !Number.isFinite(component.peak_to_sidelobe_db) ||
    component.peak_to_sidelobe_db < LOOPBACK_MIN_PSLR_DB
  ) {
    return false;
  }
  const uncertaintyMs = loopbackAlignmentUncertaintyMs(component.sample_rate_hz);
  if (
    !Number.isFinite(component.round_trip_latency_ms) ||
    !Number.isFinite(component.max_round_trip_latency_ms) ||
    component.round_trip_latency_ms <= 0 ||
    component.round_trip_latency_ms + uncertaintyMs >= LOOPBACK_TIER1_MAX_ROUND_TRIP_MS ||
    component.max_round_trip_latency_ms <= 0 ||
    component.max_round_trip_latency_ms + uncertaintyMs >= LOOPBACK_TIER1_MAX_ROUND_TRIP_MS
  ) {
    return false;
  }
  if (
    !Number.isFinite(component.jitter_ms) ||
    component.jitter_ms < 0 ||
    component.jitter_ms > LOOPBACK_MAX_JITTER_MS
  ) {
    return false;
  }
  const actuator = component.timing_report.stages.find((stage) => stage.stage === "actuator");
  if (
    !actuator ||
    actuator.state !== "within_budget" ||
    actuator.maximum_latency_ns === null ||
    actuator.maximum_latency_ns >= 40_000_000
  ) {
    return false;
  }
  return true;
}

/**
 * Determine whether a slow (`>= 40 ms`) stored loopback receipt applies to refuse the active route.
 *
 * Enforces the exact same resolved sink identity, sample-rate, and expiry checks as admission so
 * an expired or unrelated-device receipt never poisons another route.
 */
export function isLoopbackSlowRefusalApplicable(
  component: AudioLoopbackComponent | null | undefined,
  options: LoopbackRouteCheckOptions = {},
): boolean {
  if (!component || !isLoopbackReceiptMatchingRoute(component, options)) {
    return false;
  }
  const uncertaintyMs = loopbackAlignmentUncertaintyMs(component.sample_rate_hz);
  return (
    component.refusal_reason === "round_trip_exceeded_40ms" &&
    Number.isFinite(component.round_trip_latency_ms) &&
    component.round_trip_latency_ms + uncertaintyMs >= LOOPBACK_TIER1_MAX_ROUND_TRIP_MS
  );
}
