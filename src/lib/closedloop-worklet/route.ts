// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Audio route measurements and latency admission

import { isLoopbackSlowRefusalApplicable, isLoopbackUpperBoundQualified } from "../loopback-calibration";
import type { WorkletRouteRefusal, AudioRouteProbeInput, AudioRouteAssessment } from "./contracts";

/** Maximum combined sensor-to-ear latency (ms) admitted for Tier-1 sub-cycle cortical modes. */
export const TIER1_MAX_ROUTE_LATENCY_MS = 40;

const BLUETOOTH_A2DP_LABEL_PATTERN =
  /\b(a2dp|bluetooth|airpods|wireless|wh-1000|wf-1000|buds|hands-free|hfp)\b/i;

/** Translate a route or worklet refusal into the public status message. */
export function refusalMessageFor(code: WorkletRouteRefusal): string | null {
  switch (code) {
    case "bluetooth_a2dp_refused":
      return "Bluetooth A2DP wireless output introduces variable codec buffering above 40 ms; connect wired headphones for millisecond phase-locked stimulation, or switch to 0.1 Hz RSA baroreflex pacing.";
    case "total_latency_exceeded_40ms":
      return "Combined sensor and audio output latency exceeds the 40 ms Tier-1 phase-locking bound; sub-cycle cortical stimulation is held until a lower-latency route is active.";
    case "tier2_insufficient_for_sub_cycle":
      return "Sensor timing jitter exceeds 30 degrees of phase uncertainty (Tier 2); sub-cycle cortical stimulation is held until phase lock improves.";
    case "route_latency_unmeasured":
      return "Audio output latency could not be measured on this browser or route (route_latency_unmeasured); verify a wired route under 40 ms via calibrated acoustic loopback before enabling Tier-1 cortical stimulation, or switch to 0.1 Hz RSA baroreflex pacing.";
    case "sleep_gate_vetoed":
      return "The sleep gate has paused audio cues until its conditions are met.";
    case "missing_oscillator_role":
      return "Loaded oscillator network does not declare the rhythm node role required for the selected closed-loop mode; stimulation is held until a compatible network or mode is selected.";
    default:
      return null;
  }
}

function nonNegativeFinite(value: number | undefined): number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : 0;
}

function isNonNegativeFinite(value: number | undefined): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

/** Require a measured, strictly positive duration. */
export function isPositiveFinite(value: number | undefined): value is number {
  return typeof value === "number" && Number.isFinite(value) && value > 0;
}

function measureOutputLatency(input: AudioRouteProbeInput) {
  const safeRate =
    Number.isFinite(input.sampleRateHz) && input.sampleRateHz > 0 ? input.sampleRateHz : 48_000;
  const baseMeasured = isNonNegativeFinite(input.baseLatencyS);
  const outputMeasured = isPositiveFinite(input.outputLatencyS);
  const loopback = input.loopbackCalibration ?? null;
  const loopbackCheckOpts = {
    sampleRateHz: safeRate,
    sinkId: input.sinkId ?? null,
    sinkLabel: input.sinkLabel,
    nowMs: input.nowMs,
  };
  const loopbackQualified = isLoopbackUpperBoundQualified(loopback, loopbackCheckOpts);
  const loopbackOver40Ms = isLoopbackSlowRefusalApplicable(loopback, loopbackCheckOpts);
  const rawLoopbackMs = input.calibratedLoopbackMs ?? undefined;
  const explicitLoopbackMs = isPositiveFinite(rawLoopbackMs) ? rawLoopbackMs : null;
  const explicitLoopbackQualified =
    explicitLoopbackMs !== null && explicitLoopbackMs < TIER1_MAX_ROUTE_LATENCY_MS;
  const explicitLoopbackOver40Ms =
    explicitLoopbackMs !== null && explicitLoopbackMs >= TIER1_MAX_ROUTE_LATENCY_MS;
  const calibratedLoopback = loopbackQualified || explicitLoopbackQualified;
  const latencyMeasured =
    (baseMeasured && outputMeasured) ||
    calibratedLoopback ||
    loopbackOver40Ms ||
    explicitLoopbackOver40Ms;

  const baseS = isNonNegativeFinite(input.baseLatencyS) ? input.baseLatencyS : 0;
  const outS = isPositiveFinite(input.outputLatencyS) ? input.outputLatencyS : 0;
  const quantumMs = (128 / safeRate) * 1000;
  const browserOutputLatencyMs = (baseS + outS) * 1000 + quantumMs;
  const passportLoopbackMs =
    loopbackQualified && loopback !== null
      ? loopback.max_round_trip_latency_ms
      : loopbackOver40Ms && loopback !== null
        ? loopback.round_trip_latency_ms
        : null;
  let measuredOutputMs: number | null =
    baseMeasured && outputMeasured ? browserOutputLatencyMs : null;
  if (passportLoopbackMs !== null) {
    measuredOutputMs =
      measuredOutputMs !== null
        ? Math.max(measuredOutputMs, passportLoopbackMs)
        : passportLoopbackMs;
  }
  if (explicitLoopbackMs !== null) {
    measuredOutputMs =
      measuredOutputMs !== null
        ? Math.max(measuredOutputMs, explicitLoopbackMs)
        : explicitLoopbackMs;
  }
  const outputLatencyMs = measuredOutputMs ?? browserOutputLatencyMs;
  return {
    outputLatencyMs,
    latencyMeasured,
    calibratedLoopback,
    slowLoopback: explicitLoopbackOver40Ms || loopbackOver40Ms,
  };
}

/**
 * Assess audio output latency and Bluetooth A2DP wireless buffering against the 40 ms Tier-1 limit.
 *
 * Unmeasured routes (missing, non-finite, or zero `outputLatencyS`, or missing/non-finite/negative
 * `baseLatencyS`) are refused with `route_latency_unmeasured` unless an explicit positive numeric
 * `calibratedLoopbackMs` (`< 40 ms`) or a qualified `loopbackCalibration` receipt is supplied.
 * Bare boolean `calibratedLoopbackUnder40Ms` without a numeric latency value is refused fail-closed
 * so Safari/Firefox routes never collapse their phase-prediction horizon to one 2.67 ms quantum.
 *
 * @param input Observed `AudioContext` latencies, channel count, and route metadata.
 * @param requireLoopback Ignore browser-only measurements while the new transport is unknown.
 * @returns Route latency assessment with caller-safe refusal messaging.
 */
export function assessAudioRouteLatency(input: AudioRouteProbeInput, requireLoopback = false): AudioRouteAssessment {
  const { outputLatencyMs, latencyMeasured: outputMeasured, calibratedLoopback, slowLoopback } =
    measureOutputLatency(input);
  const latencyMeasured = outputMeasured &&
    (!requireLoopback || calibratedLoopback || slowLoopback) &&
    (input.sensorLatencyMs === undefined || isNonNegativeFinite(input.sensorLatencyMs));
  const sensorMs = nonNegativeFinite(input.sensorLatencyMs);
  const totalLatencyMs = outputLatencyMs + sensorMs;

  const labelMatchesA2dp =
    typeof input.sinkLabel === "string" && BLUETOOTH_A2DP_LABEL_PATTERN.test(input.sinkLabel);
  const isBluetoothA2dp =
    input.transportKind === "bluetooth_a2dp" ||
    (input.transportKind == null && labelMatchesA2dp && !calibratedLoopback);
  const isMonoDestination = input.maxChannelCount === 1;

  let routeRefusal: WorkletRouteRefusal = "none";
  if (isBluetoothA2dp) {
    routeRefusal = "bluetooth_a2dp_refused";
  } else if (!latencyMeasured) {
    routeRefusal = "route_latency_unmeasured";
  } else if (totalLatencyMs > TIER1_MAX_ROUTE_LATENCY_MS || slowLoopback) {
    routeRefusal = "total_latency_exceeded_40ms";
  }
  return {
    outputLatencyMs,
    totalLatencyMs,
    latencyMeasured,
    isBluetoothA2dp,
    isMonoDestination,
    tier1Admissible: routeRefusal === "none",
    routeRefusal,
    refusalReason: refusalMessageFor(routeRefusal),
  };
}

/** Apply a session override without turning an unmeasured sink into an admitted route. */
export function applyLatencyOverride(
  probed: AudioRouteAssessment,
  latencyOverrideMs: number | null,
  calibratedLoopbackMs: number | null,
): AudioRouteAssessment {
  if (latencyOverrideMs !== null && Number.isFinite(latencyOverrideMs) && latencyOverrideMs >= 0) {
    // The probe already includes the numeric loopback and any matching passport.
    // An override can add delay but cannot shorten a measured route.
    const effectiveOutputMs = Math.max(latencyOverrideMs, probed.outputLatencyMs);
    const total = effectiveOutputMs + 4;
    const overrideMeasured = calibratedLoopbackMs !== null;
    const routeRefusal: WorkletRouteRefusal = probed.isBluetoothA2dp
      ? "bluetooth_a2dp_refused"
      : total > TIER1_MAX_ROUTE_LATENCY_MS
        ? "total_latency_exceeded_40ms"
        : !overrideMeasured
          ? "route_latency_unmeasured"
          : "none";
    return {
      outputLatencyMs: effectiveOutputMs,
      totalLatencyMs: total,
      latencyMeasured: overrideMeasured,
      isBluetoothA2dp: probed.isBluetoothA2dp,
      isMonoDestination: probed.isMonoDestination,
      tier1Admissible: routeRefusal === "none",
      routeRefusal,
      refusalReason: refusalMessageFor(routeRefusal),
    };
  }
  return probed;
}
