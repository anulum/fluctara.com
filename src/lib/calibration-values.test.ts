// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Passport values offered to protocol renders and the breathing pacer tests
import { describe, expect, it } from "vitest";
import { fullPassport } from "@/components/calibration/calibration-fixtures";
import { parsePassport, type CalibrationPassport } from "./calibration-passport-contracts";
import { numberField, PASSPORT_RESONANCE_PATTERN_ID, protocolSuggestion, resonancePattern } from "./calibration-values";

/** A parsed full passport with ``components`` overridden. */
function passportWith(components: Record<string, unknown>): CalibrationPassport {
  const base = fullPassport({ calibrated_anchors: false });
  const merged = { ...(base.components as Record<string, unknown>), ...components };
  const anchored = merged.iaf !== null && merged.breath_resonance !== null
    && (merged.iaf as { provenance: string }).provenance === "measured_eeg"
    && (merged.breath_resonance as { provenance: string }).provenance === "measured_hrv_sweep";
  return parsePassport({ ...base, calibrated_anchors: anchored, components: merged });
}

const AT = "2026-11-19T08:00:00Z";

describe("numberField", () => {
  it("returns a protocol's number field and refuses anything else", () => {
    expect(numberField("hrv", "breathing_rate")).toMatchObject({ min: 3, max: 12 });
    expect(() => numberField("tinnitus", "protocol")).toThrow("tinnitus has no number field protocol");
    expect(() => numberField("gamma", "missing")).toThrow("gamma has no number field missing");
  });
});

describe("protocolSuggestion", () => {
  it("offers the matched tinnitus pitch and the resonance breathing rate with their provenance", () => {
    const passport = parsePassport(fullPassport());
    expect(protocolSuggestion("tinnitus", passport)).toEqual({
      key: "tinnitus_frequency", value: 6000, unit: "Hz", provenance: "behavioral_match", measuredAt: AT,
    });
    expect(protocolSuggestion("hrv", passport)).toEqual({
      key: "breathing_rate", value: 6, unit: "breaths/min", provenance: "measured_hrv_sweep", measuredAt: AT,
    });
    expect(protocolSuggestion("gamma", passport)).toBeNull();
  });

  it("offers nothing outside a field's bounds, without the component or without a passport", () => {
    const low = passportWith({
      tinnitus: { matched_frequency_hz: 200, loudness_dbfs: null, provenance: "user_entered", measured_at: AT, source_record_id: null },
      breath_resonance: { frequency_hz: 0.04, provenance: "user_entered", measured_at: AT, source_record_id: null },
    });
    expect(protocolSuggestion("tinnitus", low)).toBeNull();
    expect(protocolSuggestion("hrv", low)).toBeNull();
    const empty = passportWith({ tinnitus: null, breath_resonance: null });
    expect(protocolSuggestion("tinnitus", empty)).toBeNull();
    expect(protocolSuggestion("hrv", empty)).toBeNull();
    expect(protocolSuggestion("hrv", null)).toBeNull();
  });
});

describe("resonancePattern", () => {
  it("paces equal inhale and exhale at the measured rate and says where the rate came from", () => {
    expect(resonancePattern(parsePassport(fullPassport()))).toMatchObject({
      id: PASSPORT_RESONANCE_PATTERN_ID, inhale: 5, exhale: 5, hold_in: 0, hold_out: 0, breaths_per_min: 6, frequency_hz: 0.1,
      description: "6.0 breaths per minute from your calibration passport (measured by a complete resonance test, 2026-11-19).",
    });
    const entered = resonancePattern(passportWith({
      breath_resonance: { frequency_hz: 0.0917, provenance: "user_entered", measured_at: AT, source_record_id: null },
    }));
    expect(entered).toMatchObject({ breaths_per_min: 5.5, inhale: 5.5, exhale: 5.5 });
    expect(entered?.description).toContain("entered by you");
  });

  it("builds nothing without a resonance rate", () => {
    expect(resonancePattern(null)).toBeNull();
    expect(resonancePattern(passportWith({ breath_resonance: null }))).toBeNull();
  });
});
