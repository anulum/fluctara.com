// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Component stem sum against the complete capture

import { describe, expect, it } from "vitest";

import { stemSumError, type StemCaptureResult } from "./stem-sum";

function result(overrides: Partial<StemCaptureResult> = {}): StemCaptureResult {
  const stems = [
    { index: 0, cycle: 0, left: [1, 0.5, 0], right: [0.5, 0.25, 0] },
    { index: 1, cycle: 0, left: [0, 0.5, 1], right: [0, 0.25, 0.5] },
  ];
  const master = 0.7;
  return {
    rate: 48_000,
    frames: 3,
    startFrame: 0,
    masterVolume: master,
    route: { mode: "stereo-identity", pan: 0, preservesChannelIdentity: true },
    complete: {
      // Indexed by frame, not by stem: the two counts differ and a fixture that
      // confuses them produces a complete capture shorter than the window.
      left: [0, 1, 2].map((frame) => master * (stems[0].left[frame] + stems[1].left[frame])),
      right: [0, 1, 2].map((frame) => master * (stems[0].right[frame] + stems[1].right[frame])),
    },
    stems,
    ...overrides,
  };
}

describe("stemSumError", () => {
  it("reports no error when the parts reconstruct the whole", () => {
    const report = stemSumError(result());
    expect(report.left.maxAbsError).toBe(0);
    expect(report.right.maxAbsError).toBe(0);
  });

  it("counts only the frames where more than one scene is sounding", () => {
    // Frame 1 is the crossfade: both stems non-zero. Frames 0 and 2 are one each.
    expect(stemSumError(result()).overlappingFrames).toBe(1);
  });

  it("reports the level of the complete capture so a pass on silence is visible", () => {
    expect(stemSumError(result()).completeRms).toBeGreaterThan(0);
    const silent = result();
    const quiet = {
      ...silent,
      complete: { left: [0, 0, 0], right: [0, 0, 0] },
      stems: silent.stems.map((stem) => ({ ...stem, left: [0, 0, 0], right: [0, 0, 0] })),
    };
    const report = stemSumError(quiet);
    expect(report.completeRms).toBe(0);
    expect(report.left.maxAbsError).toBe(0);
  });

  it("locates a component that does not account for the whole", () => {
    const missing = result();
    missing.stems[1].left = [0, 0, 0];
    const report = stemSumError(missing);
    expect(report.left.maxAbsError).toBeCloseTo(0.7, 10);
    expect(report.left.atFrame).toBe(2);
    // The right channel still reconstructs, so the defect is located, not smeared.
    expect(report.right.maxAbsError).toBe(0);
  });

  it("refuses a route that does not preserve channel identity", () => {
    // A mono-dual route sums both inputs into both outputs, so the whole is not
    // the master volume times the per-channel sum and the comparison is invalid.
    expect(() =>
      stemSumError(
        result({ route: { mode: "mono-dual", pan: 0, preservesChannelIdentity: false } }),
      ),
    ).toThrow(/identity-preserving route/);
  });

  it("refuses captures whose lengths disagree", () => {
    const raggedStem = result();
    raggedStem.stems[0].left = [1, 0.5];
    expect(() => stemSumError(raggedStem)).toThrow(/disagree on length/);
    // The complete capture is checked too: a short one would otherwise read as
    // undefined mid-comparison and produce a NaN that no assertion catches.
    const raggedComplete = result();
    raggedComplete.complete.left = [0.7, 0.7];
    expect(() => stemSumError(raggedComplete)).toThrow(/disagree on length/);
  });
});

/** The same capture with a bed included in the whole, as the graph sums it. */
function withBed(bedLeft: number[], bedRight: number[]): StemCaptureResult {
  const base = result();
  const master = base.masterVolume;
  return {
    ...base,
    bed: { left: bedLeft, right: bedRight },
    complete: {
      left: [0, 1, 2].map((frame) =>
        master * (base.stems[0].left[frame] + base.stems[1].left[frame] + bedLeft[frame])),
      right: [0, 1, 2].map((frame) =>
        master * (base.stems[0].right[frame] + base.stems[1].right[frame] + bedRight[frame])),
    },
  };
}

describe("stemSumError with a bed", () => {
  it("accounts for the bed as one more component of the whole", () => {
    const report = stemSumError(withBed([0.2, 0.3, 0.25], [0.1, 0.15, 0.2]));
    expect(report.left.maxAbsError).toBe(0);
    expect(report.right.maxAbsError).toBe(0);
  });

  it("finds the whole unaccounted for when the bed is left out of the sum", () => {
    // The complete capture contains the bed; dropping it must not still pass.
    const captured = withBed([0.2, 0.3, 0.25], [0.1, 0.15, 0.2]);
    const report = stemSumError({ ...captured, bed: undefined });
    expect(report.left.maxAbsError).toBeCloseTo(0.7 * 0.3, 10);
    expect(report.bedRms).toBeNull();
  });

  it("reports the bed's level, so agreement against a silent bed is visible", () => {
    // This lane has already recorded one margin that was vacuous because the
    // bed contributed nothing; a null-vs-zero distinction is the guard.
    const silent = stemSumError(withBed([0, 0, 0], [0, 0, 0]));
    expect(silent.bedRms).toBe(0);
    const sounding = stemSumError(withBed([0.2, 0.3, 0.25], [0.1, 0.15, 0.2]));
    expect(sounding.bedRms).toBeGreaterThan(0);
  });

  it("does not let a bed sounding throughout look like a scene overlap", () => {
    // overlappingFrames must stay a statement about the carrier's crossfade.
    expect(stemSumError(withBed([0.2, 0.3, 0.25], [0.1, 0.15, 0.2])).overlappingFrames).toBe(1);
  });

  it("refuses a bed capture whose length disagrees with the window", () => {
    const captured = withBed([0.2, 0.3, 0.25], [0.1, 0.15, 0.2]);
    expect(() => stemSumError({ ...captured, bed: { left: [0.2, 0.3], right: [0.1, 0.15, 0.2] } }))
      .toThrow("disagree on length");
    expect(() => stemSumError({ ...captured, bed: { left: [0.2, 0.3, 0.25], right: [0.1] } }))
      .toThrow("disagree on length");
  });
});
