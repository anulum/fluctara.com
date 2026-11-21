// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for level targets above the listener's hearing threshold
import { describe, expect, it } from "vitest";
import type { HearingComponent, HearingThreshold } from "./calibration-passport-contracts";
import { carrierLevelFromHeaders, levelTargetGain, worseEarThresholdDbfs } from "./level-targeting";

function hearing(thresholds: HearingThreshold[]): HearingComponent {
  return {
    measured_at: "2026-11-21T10:00:00Z",
    source_record_id: null,
    output_device_label: "Studio headphones",
    thresholds,
    provenance: "behavioral_psychophysics",
  };
}

const BOTH_EARS = hearing([
  { ear: "left", frequency_hz: 500, threshold_dbfs: -70 },
  { ear: "left", frequency_hz: 2000, threshold_dbfs: -50 },
  { ear: "right", frequency_hz: 1000, threshold_dbfs: -64 },
]);

describe("carrierLevelFromHeaders", () => {
  it("reads a carrier and its delivered level", () => {
    const headers = new Headers({ "X-Fluctara-Carrier-Hz": "432.5", "X-Fluctara-Carrier-Level-dBFS": "-6.02" });
    expect(carrierLevelFromHeaders(headers)).toEqual({ carrierHz: 432.5, levelDbfs: -6.02 });
  });

  it("reads a silent render as a carrier without a level", () => {
    const headers = new Headers({ "X-Fluctara-Carrier-Hz": "250", "X-Fluctara-Carrier-Level-dBFS": "silent" });
    expect(carrierLevelFromHeaders(headers)).toEqual({ carrierHz: 250, levelDbfs: null });
  });

  it.each([
    [{}],
    [{ "X-Fluctara-Carrier-Hz": "250" }],
    [{ "X-Fluctara-Carrier-Level-dBFS": "-3.00" }],
    [{ "X-Fluctara-Carrier-Hz": "loud", "X-Fluctara-Carrier-Level-dBFS": "-3.00" }],
    [{ "X-Fluctara-Carrier-Hz": "0", "X-Fluctara-Carrier-Level-dBFS": "-3.00" }],
    [{ "X-Fluctara-Carrier-Hz": "250", "X-Fluctara-Carrier-Level-dBFS": "-Infinity" }],
    [{ "X-Fluctara-Carrier-Hz": "250", "X-Fluctara-Carrier-Level-dBFS": "1e-3" }],
    [{ "X-Fluctara-Carrier-Hz": "250", "X-Fluctara-Carrier-Level-dBFS": "0.50" }],
  ])("offers no level for missing, malformed or above-full-scale headers %#", (values) => {
    expect(carrierLevelFromHeaders(new Headers(values))).toBeNull();
  });

  it("accepts a level exactly at full scale", () => {
    const headers = new Headers({ "X-Fluctara-Carrier-Hz": "250", "X-Fluctara-Carrier-Level-dBFS": "0.00" });
    expect(carrierLevelFromHeaders(headers)).toEqual({ carrierHz: 250, levelDbfs: 0 });
  });
});

describe("worseEarThresholdDbfs", () => {
  it("interpolates each ear in log2 frequency and takes the poorer ear", () => {
    // Left at 1000 Hz lies halfway (one octave of two) between −70 and −50: −60; right is −64.
    expect(worseEarThresholdDbfs(BOTH_EARS, 1000)).toBeCloseTo(-60, 12);
  });

  it("uses a measured tone exactly and the nearest tone outside the measured range", () => {
    expect(worseEarThresholdDbfs(BOTH_EARS, 2000)).toBe(-50);
    expect(worseEarThresholdDbfs(BOTH_EARS, 250)).toBe(-64);
    expect(worseEarThresholdDbfs(BOTH_EARS, 8000)).toBe(-50);
  });

  it("offers no threshold when an ear was not measured", () => {
    const leftOnly = hearing([{ ear: "left", frequency_hz: 1000, threshold_dbfs: -60 }]);
    expect(worseEarThresholdDbfs(leftOnly, 1000)).toBeNull();
    const rightOnly = hearing([{ ear: "right", frequency_hz: 1000, threshold_dbfs: -60 }]);
    expect(worseEarThresholdDbfs(rightOnly, 1000)).toBeNull();
  });
});

describe("levelTargetGain", () => {
  it("attenuates a render to the chosen level above the threshold", () => {
    // Threshold −60 dBFS + 30 dB = −30 dBFS; the render plays at −10 dBFS, so 20 dB of cut.
    const target = levelTargetGain(-60, 30, -10);
    expect(target.reachable).toBe(true);
    expect(target.gain).toBeCloseTo(0.1, 12);
  });

  it("plays a render quieter than the target unchanged and says so", () => {
    expect(levelTargetGain(-30, 40, -6)).toEqual({ gain: 1, reachable: false });
  });
});
