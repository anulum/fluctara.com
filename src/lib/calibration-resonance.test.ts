// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Resonance test client validation and batching tests
import { afterEach, describe, expect, it, vi } from "vitest";

const authenticatedJson = vi.fn();
vi.mock("./api", () => ({ authenticatedJson: (...args: unknown[]) => authenticatedJson(...args) }));

import { parseProgress, parseStart, parseState, resonanceTestApi, RrBatch } from "./calibration-resonance";
import { BiometricChoiceRequired } from "./privacy-choice";

const START = {
  test_id: "abcd1234", phase: "baseline", frequencies_to_test: [0.05, 0.1],
  duration_per_frequency_seconds: 120, baseline_duration_seconds: 60, estimated_total_minutes: 5,
};
const PATTERN = { frequency_hz: 0.05, breaths_per_min: 3, inhale: 10, exhale: 10, hold_in: 0, hold_out: 0 };
const STATE = {
  test_id: "abcd1234", phase: "testing", current_frequency_idx: 0, current_frequency_hz: 0.05, total_frequencies: 2,
  elapsed_seconds: 70.5, current_pattern: PATTERN, results_so_far: { "0.05": 0 }, optimal_frequency: null,
};

afterEach(() => authenticatedJson.mockReset());

describe("resonance test answers", () => {
  it("reads a started test, a paced state and a finished state", () => {
    expect(parseStart(START)).toEqual({ testId: "abcd1234", frequenciesHz: [0.05, 0.1], perFrequencyS: 120, baselineS: 60 });
    expect(parseState(STATE)).toEqual({ phase: "testing", frequencyIdx: 0, inhaleS: 10, exhaleS: 10, breathsPerMin: 3, optimumHz: null });
    expect(parseState({ ...STATE, phase: "complete", current_frequency_idx: 2, current_pattern: null, optimal_frequency: 0.1 }))
      .toEqual({ phase: "complete", frequencyIdx: 2, inhaleS: null, exhaleS: null, breathsPerMin: null, optimumHz: 0.1 });
    expect(parseProgress({ phase: "baseline", current_coherence: 0, current_frequency_idx: 0, optimal_frequency: null }))
      .toEqual({ phase: "baseline", frequencyIdx: 0, coherence: 0, optimumHz: null });
    expect(parseProgress({ phase: "complete", current_coherence: 0.7, current_frequency_idx: 2 }).optimumHz).toBeNull();
  });

  it.each([
    ["a list", () => parseStart([]), "Invalid test start"],
    ["an unsafe id", () => parseStart({ ...START, test_id: "../x" }), "Invalid test id"],
    ["no rates", () => parseStart({ ...START, frequencies_to_test: [] }), "Invalid tested rates"],
    ["a negative rate", () => parseStart({ ...START, frequencies_to_test: [-1] }), "Invalid tested rate"],
    ["a zero duration", () => parseStart({ ...START, duration_per_frequency_seconds: 0 }), "Invalid rate duration"],
    ["no baseline", () => parseStart({ ...START, baseline_duration_seconds: "60" }), "Invalid baseline duration"],
    ["an unknown phase", () => parseState({ ...STATE, phase: "paused" }), "Invalid test phase"],
    ["a fractional index", () => parseState({ ...STATE, current_frequency_idx: 0.5 }), "Invalid rate index"],
    ["a malformed pattern", () => parseState({ ...STATE, current_pattern: [] }), "Invalid pacing pattern"],
    ["a zero inhale", () => parseState({ ...STATE, current_pattern: { ...PATTERN, inhale: 0 } }), "Invalid inhale"],
    ["an infinite optimum", () => parseState({ ...STATE, optimal_frequency: Infinity }), "Invalid optimum"],
    ["a negative coherence", () => parseProgress({ phase: "testing", current_coherence: -0.1, current_frequency_idx: 0 }), "Invalid coherence"],
    ["a missing progress", () => parseProgress(null), "Invalid test progress"],
  ])("refuses %s", (_name, parse, message) => {
    expect(parse).toThrow(message);
  });
});

describe("RrBatch", () => {
  it("keeps valid intervals and hands them out only in batches of two or more", () => {
    const batch = new RrBatch();
    batch.add([812, Number.NaN, -1, 0]);
    expect(batch.size).toBe(1);
    expect(batch.take()).toBeNull();
    batch.add([790.5]);
    expect(batch.take()).toEqual([812, 790.5]);
    expect(batch.size).toBe(0);
  });
});

describe("resonanceTestApi", () => {
  it("starts, reads and feeds a test on the breath-pacer routes", async () => {
    const signal = new AbortController().signal;
    authenticatedJson.mockResolvedValueOnce(START).mockResolvedValueOnce(STATE)
      .mockResolvedValueOnce({ phase: "testing", current_coherence: 0.4, current_frequency_idx: 0, optimal_frequency: null });
    expect((await resonanceTestApi.start(signal)).testId).toBe("abcd1234");
    expect(authenticatedJson).toHaveBeenLastCalledWith("/api/v2/breath-pacer/resonance/test/start", { method: "POST", body: "{}", signal });
    expect((await resonanceTestApi.state("abcd1234", signal)).phase).toBe("testing");
    expect(authenticatedJson).toHaveBeenLastCalledWith("/api/v2/breath-pacer/resonance/test/abcd1234", { signal });
    expect((await resonanceTestApi.send("abcd1234", [800, 810], signal)).coherence).toBe(0.4);
    expect(authenticatedJson).toHaveBeenLastCalledWith("/api/v2/breath-pacer/resonance/test/abcd1234/hrv", {
      method: "POST", body: JSON.stringify({ rr_intervals: [800, 810] }), signal,
    });
  });

  it("turns a refusal of the beats for the biometric choice into its own error", async () => {
    const signal = new AbortController().signal;
    authenticatedJson.mockRejectedValueOnce(new Error('{"code":"privacy_choice_required","purpose":"PUR-BIOMETRIC","reason":"missing_grant"}'));
    await expect(resonanceTestApi.send("abcd1234", [800, 810], signal)).rejects.toBeInstanceOf(BiometricChoiceRequired);
    authenticatedJson.mockRejectedValueOnce(new Error("Test not found or complete"));
    await expect(resonanceTestApi.send("abcd1234", [800, 810], signal)).rejects.toThrow("Test not found or complete");
  });
});
