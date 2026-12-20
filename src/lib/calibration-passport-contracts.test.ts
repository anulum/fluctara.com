// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Calibration passport contract validation tests
import { describe, expect, it } from "vitest";
import { audioLoopbackFixture, fullPassport } from "@/components/calibration/calibration-fixtures";
import { emptyComponents, loopbackAlignmentUncertaintyMs, parsePassport, parsePassportView } from "./calibration-passport-contracts";

function withComponent(name: string, value: unknown): Record<string, unknown> {
  const passport = fullPassport();
  return { ...passport, components: { ...(passport.components as Record<string, unknown>), [name]: value } };
}

function component(name: string): Record<string, unknown> {
  return (fullPassport().components as Record<string, Record<string, unknown>>)[name];
}

describe("parsePassport", () => {
  it("uses a conservative timing uncertainty when the sample rate is invalid", () => {
    expect(loopbackAlignmentUncertaintyMs(48_000)).toBeCloseTo(0.0416667);
    expect(loopbackAlignmentUncertaintyMs(0)).toBe(2000);
    expect(loopbackAlignmentUncertaintyMs(NaN)).toBe(2000);
  });

  it("preserves the optional hearing output identifier without admitting unrelated fields", () => {
    const hearing = component("hearing");
    expect(parsePassport(withComponent("hearing", hearing)).components.hearing).not.toHaveProperty("output_sink_id");
    for (const sink of [null, "usb", "x".repeat(128)]) {
      const stored = { ...hearing, output_sink_id: sink };
      expect(parsePassport(withComponent("hearing", stored)).components.hearing).toEqual(stored);
    }
    for (const sink of [42, "", "x".repeat(129)]) {
      expect(() => parsePassport(withComponent("hearing", { ...hearing, output_sink_id: sink }))).toThrow("output_sink_id");
    }
    expect(() => parsePassport(withComponent("hearing", { ...hearing, output_sink_id: null, extra: 1 }))).toThrow("Unexpected hearing fields");
  });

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

  it("parses valid admitted and refused audio_loopback components and rejects malformed ones", () => {
    const ok = parsePassport(withComponent("audio_loopback", audioLoopbackFixture()));
    expect(ok.components.audio_loopback?.upper_bound_admitted).toBe(true);
    expect(ok.components.audio_loopback?.provenance).toBe("user_attested_loopback");
    expect(ok.components.audio_loopback?.output_sink_id).toBe("usb-dac-wired-1");
    const legacy = { ...audioLoopbackFixture() };
    delete legacy.output_sink_id;
    expect(parsePassport(withComponent("audio_loopback", legacy)).components.audio_loopback?.output_sink_id).toBeNull();

    const withoutSink = parsePassport(
      withComponent("audio_loopback", audioLoopbackFixture({ output_sink_id: null })),
    );
    expect(withoutSink.components.audio_loopback?.output_sink_id).toBeNull();
    expect(() =>
      parsePassport(withComponent("audio_loopback", audioLoopbackFixture({ output_sink_id: "   " }))),
    ).toThrow("output_sink_id");
    expect(() =>
      parsePassport(
        withComponent("audio_loopback", audioLoopbackFixture({ output_sink_id: "x".repeat(129) })),
      ),
    ).toThrow("output_sink_id");

    const refusedA2dp = parsePassport(
      withComponent(
        "audio_loopback",
        audioLoopbackFixture({
          round_trip_latency_ms: 185,
          max_round_trip_latency_ms: 185.2,
          upper_bound_admitted: false,
          refusal_reason: "round_trip_exceeded_40ms",
        }),
      ),
    );
    expect(refusedA2dp.components.audio_loopback?.refusal_reason).toBe("round_trip_exceeded_40ms");

    const refusedSnr = parsePassport(
      withComponent(
        "audio_loopback",
        audioLoopbackFixture({
          peak_to_sidelobe_db: 10,
          upper_bound_admitted: false,
          refusal_reason: "insufficient_snr",
        }),
      ),
    );
    expect(refusedSnr.components.audio_loopback?.refusal_reason).toBe("insufficient_snr");

    const refusedJitter = parsePassport(
      withComponent(
        "audio_loopback",
        audioLoopbackFixture({
          jitter_ms: 9,
          upper_bound_admitted: false,
          refusal_reason: "excessive_jitter",
        }),
      ),
    );
    expect(refusedJitter.components.audio_loopback?.refusal_reason).toBe("excessive_jitter");

    const baseReport = audioLoopbackFixture().timing_report as Record<string, unknown>;
    const numericTotalsReport = {
      ...baseReport,
      stages: (baseReport.stages as Record<string, unknown>[]).map((s, idx) =>
        idx === 0 ? { ...s, maximum_absolute_drift_ppb: 12, limitations: "not-an-array" } : s,
      ),
      total: {
        state: "insufficient_evidence",
        maximum_latency_ns: 14_600_000,
        p95_latency_ns: 14_600_000,
        maximum_uncertainty_ns: 80_000,
        limitations: "not-an-array",
      },
    };
    const parsedNumeric = parsePassport(
      withComponent("audio_loopback", audioLoopbackFixture({ timing_report: numericTotalsReport })),
    );
    expect(parsedNumeric.components.audio_loopback?.timing_report.total.maximum_latency_ns).toBe(14_600_000);
    expect(parsedNumeric.components.audio_loopback?.timing_report.stages[0].maximum_absolute_drift_ppb).toBe(12);
    expect(parsedNumeric.components.audio_loopback?.timing_report.stages[0].limitations).toEqual([]);
    const badCases: [Record<string, unknown>, string][] = [
      [{ output_device_label: "   " }, "Invalid audio loopback device"],
      [{ sample_rate_hz: 48_000.5 }, "Invalid audio loopback sample rate"],
      [{ repeats: 1.5 }, "Invalid audio loopback repeats"],
      [{ max_round_trip_latency_ms: 10 }, "Invalid audio loopback max latency"],
      [{ round_trip_latency_ms: 185, max_round_trip_latency_ms: 185, upper_bound_admitted: true, refusal_reason: "none" }, "contradicts"],
      [{ timing_report: { ...baseReport, schema: "bad" } }, "Invalid loopback timing schema"],
      [{ timing_report: { ...baseReport, phase: "replay" } }, "Invalid loopback timing phase"],
      [{ timing_report: { ...baseReport, measure_qualification_id: "other" } }, "Invalid loopback timing measure qualification"],
      [{ timing_report: { ...baseReport, report_id: "" } }, "Invalid loopback report id"],
      [{ timing_report: { ...baseReport, exact_setup_ref: "" } }, "Invalid loopback setup ref"],
      [{ timing_report: { ...baseReport, report_sha256: "ZZZ" } }, "Invalid loopback timing digest"],
      [{ timing_report: { ...baseReport, budget: { budget_id: "other" } } }, "Invalid loopback timing budget"],
      [{ timing_report: { ...baseReport, stages: [] } }, "Invalid loopback timing stages"],
      [{ timing_report: { ...baseReport, expires_at: "2026-11-19T08:00:00Z" } }, "Invalid loopback expiry window"],
    ];
    for (const [override, match] of badCases) {
      expect(() => parsePassport(withComponent("audio_loopback", audioLoopbackFixture(override)))).toThrow(match);
    }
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
