// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Closed-loop route contracts

import { expect, it } from "vitest";
import { assessAudioRouteLatency } from "../closedloop-worklet-engine";
import { applyLatencyOverride } from "./route";
import { parsePassport } from "../calibration-passport-contracts";
import { audioLoopbackFixture, fullPassport } from "@/components/calibration/calibration-fixtures";

it("assesses audio output latency, unmeasured routes, Bluetooth A2DP sinks, calibrated overrides, and mono downmix", () => {
  const wired = assessAudioRouteLatency({
    baseLatencyS: 0.004,
    outputLatencyS: 0.00533,
    sampleRateHz: 48_000,
    maxChannelCount: 2,
    sinkLabel: "Studio USB DAC",
    sensorLatencyMs: 4,
  });
  expect(wired.latencyMeasured).toBe(true);
  expect(wired.tier1Admissible).toBe(true);
  expect(wired.routeRefusal).toBe("none");
  expect(wired.isBluetoothA2dp).toBe(false);
  expect(wired.isMonoDestination).toBe(false);
  expect(wired.refusalReason).toBeNull();
  expect(wired.outputLatencyMs).toBeCloseTo(12, 1);

  // Unmeasured routes (undefined, NaN, negative, or zero outputLatencyS without calibrated loopback) MUST be refused.
  for (const unmeasuredCase of [
    { sampleRateHz: 48_000 },
    { sampleRateHz: 48_000, baseLatencyS: 0.004, outputLatencyS: undefined },
    { sampleRateHz: 48_000, baseLatencyS: 0.004, outputLatencyS: NaN },
    { sampleRateHz: 48_000, baseLatencyS: 0.004, outputLatencyS: 0 },
    { sampleRateHz: 48_000, baseLatencyS: 0, outputLatencyS: 0 },
    { sampleRateHz: 48_000, baseLatencyS: NaN, outputLatencyS: 0.004 },
    { sampleRateHz: 48_000, baseLatencyS: -0.001, outputLatencyS: 0.004 },
    { sampleRateHz: 48_000, sinkLabel: "" },
  ]) {
    const assessed = assessAudioRouteLatency(unmeasuredCase);
    expect(assessed.latencyMeasured).toBe(false);
    expect(assessed.tier1Admissible).toBe(false);
    expect(assessed.routeRefusal).toBe("route_latency_unmeasured");
    expect(assessed.refusalReason).toMatch(/route_latency_unmeasured/);
  }

  const a2dpLabel = assessAudioRouteLatency({
    sampleRateHz: 48_000,
    maxChannelCount: 1,
    sinkLabel: "AirPods Pro Bluetooth",
  });
  expect(a2dpLabel.isBluetoothA2dp).toBe(true);
  expect(a2dpLabel.isMonoDestination).toBe(true);
  expect(a2dpLabel.tier1Admissible).toBe(false);
  expect(a2dpLabel.routeRefusal).toBe("bluetooth_a2dp_refused");
  expect(a2dpLabel.refusalReason).toMatch(/Bluetooth A2DP/);

  // Bare boolean calibratedLoopbackUnder40Ms without numeric calibratedLoopbackMs MUST fail closed
  // so Safari/Firefox (outputLatency === undefined) never collapse to one 2.67 ms quantum or bypass A2DP.
  const bareBooleanRefused = assessAudioRouteLatency({
    sampleRateHz: 48_000,
    baseLatencyS: undefined,
    outputLatencyS: undefined,
    sensorLatencyMs: 25,
    sinkLabel: "USB Studio Headphones",
    calibratedLoopbackUnder40Ms: true,
  });
  expect(bareBooleanRefused.latencyMeasured).toBe(false);
  expect(bareBooleanRefused.tier1Admissible).toBe(false);
  expect(bareBooleanRefused.routeRefusal).toBe("route_latency_unmeasured");

  const bareBooleanWirelessRefused = assessAudioRouteLatency({
    sampleRateHz: 48_000,
    baseLatencyS: undefined,
    outputLatencyS: undefined,
    sinkLabel: "Wireless Low-Latency Dongle",
    calibratedLoopbackUnder40Ms: true,
  });
  expect(bareBooleanWirelessRefused.latencyMeasured).toBe(false);
  expect(bareBooleanWirelessRefused.tier1Admissible).toBe(false);
  expect(bareBooleanWirelessRefused.routeRefusal).toBe("bluetooth_a2dp_refused");

  // Non-positive or non-finite calibratedLoopbackMs also fail closed.
  for (const badMs of [0, -4, Number.NaN, Number.POSITIVE_INFINITY, null]) {
    const rejected = assessAudioRouteLatency({
      sampleRateHz: 48_000,
      calibratedLoopbackMs: badMs,
    });
    expect(rejected.latencyMeasured).toBe(false);
    expect(rejected.routeRefusal).toBe("route_latency_unmeasured");
  }

  // Explicit numeric calibratedLoopbackMs preserves the true prediction horizon on Safari/Firefox
  // and enforces the 40 ms total-latency guard against output + sensor latency.
  const calibratedWireless = assessAudioRouteLatency({
    sampleRateHz: 0, // fallback to 48k
    baseLatencyS: -1, // unmeasured browser baseLatency
    outputLatencyS: NaN, // unmeasured browser outputLatency (Safari/Firefox)
    sensorLatencyMs: 0,
    sinkLabel: "Wireless Low-Latency Dongle",
    calibratedLoopbackMs: 18.5,
  });
  expect(calibratedWireless.latencyMeasured).toBe(true);
  expect(calibratedWireless.outputLatencyMs).toBe(18.5);
  expect(calibratedWireless.totalLatencyMs).toBe(18.5);
  expect(calibratedWireless.tier1Admissible).toBe(true);
  expect(calibratedWireless.routeRefusal).toBe("none");

  const safariCombinedOver40 = assessAudioRouteLatency({
    sampleRateHz: 48_000,
    baseLatencyS: undefined,
    outputLatencyS: undefined,
    sensorLatencyMs: 25,
    calibratedLoopbackMs: 22,
  });
  expect(safariCombinedOver40.latencyMeasured).toBe(true);
  expect(safariCombinedOver40.outputLatencyMs).toBe(22);
  expect(safariCombinedOver40.totalLatencyMs).toBe(47);
  expect(safariCombinedOver40.tier1Admissible).toBe(false);
  expect(safariCombinedOver40.routeRefusal).toBe("total_latency_exceeded_40ms");

  const explicitAt40Refused = assessAudioRouteLatency({
    sampleRateHz: 48_000,
    calibratedLoopbackMs: 40,
  });
  expect(explicitAt40Refused.latencyMeasured).toBe(true);
  expect(explicitAt40Refused.tier1Admissible).toBe(false);
  expect(explicitAt40Refused.routeRefusal).toBe("total_latency_exceeded_40ms");

  // When both browser latency and numeric calibratedLoopbackMs are present, take conservative max.
  const conservativeMax = assessAudioRouteLatency({
    sampleRateHz: 48_000,
    baseLatencyS: 0.004,
    outputLatencyS: 0.005,
    sensorLatencyMs: 4,
    calibratedLoopbackMs: 21,
  });
  expect(conservativeMax.outputLatencyMs).toBe(21);
  expect(conservativeMax.totalLatencyMs).toBe(25);
  expect(conservativeMax.tier1Admissible).toBe(true);

  const highLat = assessAudioRouteLatency({
    baseLatencyS: 0.025,
    outputLatencyS: 0.025,
    sampleRateHz: 48_000,
  });
  expect(highLat.latencyMeasured).toBe(true);
  expect(highLat.tier1Admissible).toBe(false);
  expect(highLat.routeRefusal).toBe("total_latency_exceeded_40ms");
  expect(highLat.refusalReason).toMatch(/40 ms/);

  // Concrete sinkId matching + scoped slow-receipt refusal (Finding 2)
  const loopback = parsePassport({
    ...fullPassport(),
    components: { ...(fullPassport().components as Record<string, unknown>), audio_loopback: audioLoopbackFixture() },
  }).components.audio_loopback!;
  const pinnedOk = assessAudioRouteLatency({
    sampleRateHz: 48_000,
    sinkId: "usb-dac-wired-1",
    sinkLabel: "Wired Studio Headphones",
    loopbackCalibration: loopback,
    nowMs: Date.parse("2026-11-28T08:00:00Z"),
  });
  expect(pinnedOk.tier1Admissible).toBe(true);
  const wrongSink = assessAudioRouteLatency({
    sampleRateHz: 48_000,
    sinkId: "different-dac-2",
    sinkLabel: "Wired Studio Headphones",
    loopbackCalibration: loopback,
    nowMs: Date.parse("2026-11-28T08:00:00Z"),
  });
  expect(wrongSink.tier1Admissible).toBe(false);
  expect(wrongSink.routeRefusal).toBe("route_latency_unmeasured");

  // Slow loopback receipt on sink A must NOT refuse an unrelated measured wired sink B!
  const slowLoopback = {
    ...loopback,
    round_trip_latency_ms: 185,
    max_round_trip_latency_ms: 185.2,
    upper_bound_admitted: false,
    refusal_reason: "round_trip_exceeded_40ms" as const,
  };
  const sameSinkSlow = assessAudioRouteLatency({
    sampleRateHz: 48_000,
    baseLatencyS: 0.004,
    outputLatencyS: 0.006,
    sinkId: "usb-dac-wired-1",
    sinkLabel: "Wired Studio Headphones",
    loopbackCalibration: slowLoopback,
    nowMs: Date.parse("2026-11-28T08:00:00Z"),
  });
  expect(sameSinkSlow.tier1Admissible).toBe(false);
  expect(sameSinkSlow.routeRefusal).toBe("total_latency_exceeded_40ms");

  const otherSinkMeasured = assessAudioRouteLatency({
    sampleRateHz: 48_000,
    baseLatencyS: 0.004,
    outputLatencyS: 0.006,
    sinkId: "other-wired-dac",
    sinkLabel: "Other Wired DAC",
    loopbackCalibration: slowLoopback,
    nowMs: Date.parse("2026-11-28T08:00:00Z"),
  });
  expect(otherSinkMeasured.tier1Admissible).toBe(true);
});

it.each([
  { ms: 39.999, combined: true, loopback: true },
  { ms: 40, combined: true, loopback: false },
  { ms: 40.001, combined: false, loopback: false },
])("distinguishes a $ms ms sensor-to-ear total from the same loopback reading", ({
  ms, combined, loopback,
}) => {
  const input = { sampleRateHz: 32_000, transportKind: "wired" } as const;
  // At 32 kHz the 128-frame quantum adds 4 ms to the 16 ms browser measurement.
  const browser = assessAudioRouteLatency({
    ...input, baseLatencyS: 0, outputLatencyS: 0.016, sensorLatencyMs: ms - 20,
  });
  const calibrated = assessAudioRouteLatency({
    ...input, calibratedLoopbackMs: ms - 4, sensorLatencyMs: 4,
  });
  const measured = assessAudioRouteLatency({
    ...input, calibratedLoopbackMs: 10, sensorLatencyMs: 4,
  });
  const overridden = applyLatencyOverride(measured, ms - 4, 10);
  for (const route of [browser, calibrated, overridden]) {
    expect(route.totalLatencyMs).toBeCloseTo(ms, 10);
    expect(route.tier1Admissible).toBe(combined);
    expect(route.routeRefusal).toBe(combined ? "none" : "total_latency_exceeded_40ms");
  }

  const isolated = assessAudioRouteLatency({ ...input, calibratedLoopbackMs: ms });
  expect(isolated.tier1Admissible).toBe(loopback);
  expect(isolated.routeRefusal).toBe(loopback ? "none" : "total_latency_exceeded_40ms");
  if (!loopback) {
    expect(isolated.refusalReason).toMatch(/loopback.*under 40 ms/i);
  }
});

it.each([-1, NaN, Infinity, -Infinity])("refuses invalid sensor latency %s even with calibration", (sensorLatencyMs) => {
  const input = { sampleRateHz: 48_000, calibratedLoopbackMs: 14, sensorLatencyMs };
  expect(assessAudioRouteLatency(input)).toMatchObject({
    latencyMeasured: false,
    tier1Admissible: false,
    routeRefusal: "route_latency_unmeasured",
  });
  expect(assessAudioRouteLatency({ ...input, transportKind: "bluetooth_a2dp" }).routeRefusal)
    .toBe("bluetooth_a2dp_refused");
});
