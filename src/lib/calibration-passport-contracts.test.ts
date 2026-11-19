// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Calibration passport contract validation tests
import { describe, expect, it } from "vitest";
import { fullPassport } from "@/components/calibration/calibration-fixtures";
import { emptyComponents, parsePassport, parsePassportView } from "./calibration-passport-contracts";

function withComponent(name: string, value: unknown): Record<string, unknown> {
  const passport = fullPassport();
  return { ...passport, components: { ...(passport.components as Record<string, unknown>), [name]: value } };
}

function component(name: string): Record<string, unknown> {
  return (fullPassport().components as Record<string, Record<string, unknown>>)[name];
}

describe("parsePassport", () => {
  it("accepts a complete passport and keeps every value", () => {
    const parsed = parsePassport(fullPassport());
    expect(parsed.revision).toBe(3);
    expect(parsed.calibrated_anchors).toBe(true);
    expect(parsed.components.hearing?.thresholds).toHaveLength(2);
    expect(parsed.components.tinnitus?.loudness_dbfs).toBe(-50);
    expect(parsed.components.display?.visual_calibration_profile_id).toBe("visual.profile.display-1");
  });

  it("accepts null components, a null confidence and loudness, and offset times", () => {
    const passport = fullPassport({ calibrated_anchors: false, recorded_at: "2026-11-19T09:00:00+01:00" });
    const parsed = parsePassport({
      ...passport,
      components: {
        ...emptyComponents(),
        iaf: { ...component("iaf"), provenance: "user_entered", confidence: 0.4 },
        tinnitus: { ...component("tinnitus"), loudness_dbfs: null, provenance: "user_entered" },
      },
    });
    expect(parsed.components.iaf?.confidence).toBe(0.4);
    expect(parsed.components.tinnitus?.loudness_dbfs).toBeNull();
    expect(parsed.components.hearing).toBeNull();
  });

  it.each([
    ["a non-object", "nope", "Invalid passport"],
    ["an array", [], "Invalid passport"],
    ["an extra field", fullPassport({ extra: 1 }), "Unexpected passport fields"],
    ["another schema", fullPassport({ schema: "x" }), "Unsupported passport schema"],
    ["a zero revision", fullPassport({ revision: 0 }), "Invalid passport revision"],
    ["a fractional revision", fullPassport({ revision: 1.5 }), "Invalid passport revision"],
    ["a bad digest", fullPassport({ passport_sha256: "XYZ" }), "Invalid passport digest"],
    ["a naive time", fullPassport({ recorded_at: "2026-11-19T08:00:00" }), "Invalid recording time"],
    ["an unparsable time", fullPassport({ recorded_at: "not-a-dateZ" }), "Invalid recording time"],
    ["a non-boolean flag", fullPassport({ calibrated_anchors: "yes" }), "Invalid calibration flag"],
    ["a flag the anchors contradict", fullPassport({ calibrated_anchors: false }), "contradicts"],
    ["missing component keys", fullPassport({ components: { iaf: null } }), "Unexpected passport components fields"],
  ])("refuses %s", (_name, value, message) => {
    expect(() => parsePassport(value)).toThrow(message);
  });

  it.each([
    ["iaf", { ...component("iaf"), iaf_hz: 20 }, "Invalid IAF"],
    ["iaf", { ...component("iaf"), confidence: 2 }, "Invalid IAF confidence"],
    ["iaf", { ...component("iaf"), provenance: "guessed" }, "Invalid IAF provenance"],
    ["iaf", { ...component("iaf"), extra: 1 }, "Unexpected IAF fields"],
    ["iaf", { ...component("iaf"), source_record_id: "Bad Id" }, "Invalid IAF source"],
    ["iaf", { ...component("iaf"), source_record_id: 7 }, "Invalid IAF source"],
    ["breath_resonance", { ...component("breath_resonance"), frequency_hz: 1 }, "Invalid breathing rate"],
    ["breath_resonance", { ...component("breath_resonance"), provenance: "measured_eeg" }, "Invalid breathing provenance"],
    ["hearing", { ...component("hearing"), output_device_label: "" }, "Invalid hearing device"],
    ["hearing", { ...component("hearing"), thresholds: [] }, "Invalid hearing thresholds"],
    ["hearing", { ...component("hearing"), thresholds: "x" }, "Invalid hearing thresholds"],
    ["hearing", { ...component("hearing"), thresholds: [{ ear: "middle", frequency_hz: 1000, threshold_dbfs: -40 }] }, "Invalid ear"],
    ["hearing", { ...component("hearing"), thresholds: [{ ear: "left", frequency_hz: 50, threshold_dbfs: -40 }] }, "Invalid tone frequency"],
    ["hearing", { ...component("hearing"), thresholds: [{ ear: "left", frequency_hz: 1000, threshold_dbfs: 5 }] }, "Invalid threshold"],
    ["hearing", { ...component("hearing"), thresholds: [{ ear: "left", frequency_hz: 1000 }] }, "Unexpected hearing threshold fields"],
    ["hearing", { ...component("hearing"), thresholds: [{ ear: "left", frequency_hz: 1000, threshold_dbfs: -40 }, { ear: "left", frequency_hz: 1000, threshold_dbfs: -50 }] }, "Repeated hearing threshold"],
    ["hearing", { ...component("hearing"), provenance: "user_entered" }, "Invalid hearing provenance"],
    ["headphones", { ...component("headphones"), left_channel_heard: 1 }, "Invalid left channel"],
    ["headphones", { ...component("headphones"), provenance: "behavioral_match" }, "Invalid headphone provenance"],
    ["tinnitus", { ...component("tinnitus"), matched_frequency_hz: 20_000 }, "Invalid tinnitus pitch"],
    ["tinnitus", { ...component("tinnitus"), loudness_dbfs: 3 }, "Invalid tinnitus loudness"],
    ["display", { ...component("display"), visual_calibration_profile_id: "UPPER" }, "Invalid display profile"],
    ["display", { ...component("display"), measured_at: 5 }, "Invalid display link time"],
  ])("refuses a malformed %s component (%#)", (name, value, message) => {
    expect(() => parsePassport(withComponent(name, value))).toThrow(message);
  });
});

describe("parsePassportView", () => {
  it("returns null before the first revision and parses an existing one", () => {
    expect(parsePassportView({ passport: null })).toBeNull();
    expect(parsePassportView({ passport: fullPassport() })?.revision).toBe(3);
  });

  it("refuses an unexpected view", () => {
    expect(() => parsePassportView({ passport: null, more: true })).toThrow("Unexpected passport view fields");
  });
});
