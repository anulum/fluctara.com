// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Interaural balance from hearing thresholds tests
import { describe, expect, it } from "vitest";
import type { PrivacyDecision } from "./api";
import {
  bandQ, compensationSummary, interauralCompensation, MAX_COMPENSATION_CUT_DB, MIN_INTERAURAL_DIFFERENCE_DB, personalisationGranted,
} from "./calibration-compensation";
import type { HearingComponent } from "./calibration-passport-contracts";

const AT = "2026-11-19T08:00:00Z";

function hearing(thresholds: HearingComponent["thresholds"]): HearingComponent {
  return { output_device_label: "headphones", thresholds, provenance: "behavioral_psychophysics", measured_at: AT, source_record_id: null };
}

function decision(over: Partial<PrivacyDecision>): PrivacyDecision {
  return {
    purpose_id: "PUR-PERSONALISE", notice_version: "1", granted: true, decision_code: "granted", policy_region: "eea",
    decision_source: "user.explicit_choice", expires_at: null, state: "granted", current_notice_version: "1",
    created_at: AT, ...over,
  };
}

describe("interauralCompensation", () => {
  it("cuts the better ear by the difference, capped, and leaves small or one-sided differences alone", () => {
    const result = interauralCompensation(hearing([
      { ear: "left", frequency_hz: 4000, threshold_dbfs: -80 },
      { ear: "right", frequency_hz: 4000, threshold_dbfs: -60 },
      { ear: "left", frequency_hz: 2000, threshold_dbfs: -60 },
      { ear: "right", frequency_hz: 2000, threshold_dbfs: -68 },
      { ear: "left", frequency_hz: 1000, threshold_dbfs: -62 },
      { ear: "right", frequency_hz: 1000, threshold_dbfs: -60 },
      { ear: "left", frequency_hz: 500, threshold_dbfs: -50 },
    ]));
    expect(result).toEqual({
      left: [{ frequencyHz: 4000, gainDb: -MAX_COMPENSATION_CUT_DB }],
      right: [{ frequencyHz: 2000, gainDb: -8 }],
    });
  });

  it("returns nothing without thresholds or without a real difference", () => {
    expect(interauralCompensation(null)).toBeNull();
    expect(interauralCompensation(hearing([
      { ear: "left", frequency_hz: 1000, threshold_dbfs: -60 },
      { ear: "right", frequency_hz: 1000, threshold_dbfs: -60 + MIN_INTERAURAL_DIFFERENCE_DB - 0.5 },
    ]))).toBeNull();
  });
});

describe("compensation helpers", () => {
  it("reads only a current personalisation grant", () => {
    expect(personalisationGranted([decision({})])).toBe(true);
    expect(personalisationGranted([decision({ state: "withdrawn", granted: false })])).toBe(false);
    expect(personalisationGranted([decision({ granted: false })])).toBe(false);
    expect(personalisationGranted([decision({ purpose_id: "PUR-BIOMETRIC" })])).toBe(false);
    expect(personalisationGranted([])).toBe(false);
  });

  it("gives an octave band a Q of √2 and summarises the cuts ear by ear", () => {
    expect(bandQ(1)).toBeCloseTo(Math.SQRT2, 12);
    expect(compensationSummary({ left: [{ frequencyHz: 4000, gainDb: -12 }], right: [{ frequencyHz: 2000, gainDb: -8 }] }))
      .toBe("left −12 dB at 4000 Hz; right −8 dB at 2000 Hz");
  });
});
