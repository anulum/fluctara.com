// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Generated-input and state machine properties of the acoustic dose
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { AcousticDoseTracker, projectAcousticDose } from "./acoustic-dose";

const level = fc.double({ min: 0, max: 120, noNaN: true });
const seconds = fc.double({ min: 1, max: 43_200, noNaN: true });

describe("acoustic dose projection properties", () => {
  it("doubles the dose when the time doubles or the level rises by 10*log10(2) dB", () => {
    return fc.assert(fc.property(level, seconds, (dba, elapsed) => {
      const dose = projectAcousticDose(dba, elapsed).dose_percent_80dba_8h;
      const longer = projectAcousticDose(dba, 2 * elapsed).dose_percent_80dba_8h;
      const louder = projectAcousticDose(dba + 10 * Math.log10(2), elapsed).dose_percent_80dba_8h;
      expect(longer / dose).toBeCloseTo(2, 9);
      expect(louder / dose).toBeCloseTo(2, 9);
    }));
  });

  it("never lowers the advisory status for a louder or longer exposure", () => {
    const severity = { nominal: 0, caution: 1, exceeded: 2 } as const;
    return fc.assert(fc.property(level, level, seconds, seconds, (a, b, s, t) => {
      const low = projectAcousticDose(Math.min(a, b), Math.min(s, t)).status;
      const high = projectAcousticDose(Math.max(a, b), Math.max(s, t)).status;
      expect(severity[high]).toBeGreaterThanOrEqual(severity[low]);
    }));
  });
});

/** Every accepted stereo sample since the last reset. */
interface DoseModel {
  left: number[];
  right: number[];
}
type DoseCommand = fc.Command<DoseModel, AcousticDoseTracker>;

const RATE_HZ = 48_000;

/** A tracker split over many blocks must equal one that heard the same samples in one block. */
function expectSameAsOneBlock(model: DoseModel, tracker: AcousticDoseTracker): void {
  const whole = new AcousticDoseTracker(RATE_HZ);
  const expected = whole.ingestStereo(Float32Array.from(model.left), Float32Array.from(model.right));
  expect(tracker.snapshot()).toEqual(expected);
}

const amplitude = fc.float({ min: -1, max: 1, noNaN: true });
const block = fc.array(fc.tuple(amplitude, amplitude), { maxLength: 48 });

const commands = [
  block.map((frames): DoseCommand => ({
    check: () => true,
    run(model, tracker) {
      const left = frames.map(([value]) => value);
      const right = frames.map(([, value]) => value);
      tracker.ingestStereo(Float32Array.from(left), Float32Array.from(right));
      model.left.push(...left);
      model.right.push(...right);
      expectSameAsOneBlock(model, tracker);
    },
    toString: () => `ingest(${frames.length} frames)`,
  })),
  fc.constantFrom(NaN, Infinity, -Infinity).map((bad): DoseCommand => ({
    check: () => true,
    run(model, tracker) {
      expect(() => tracker.ingestStereo(Float32Array.of(0.5, bad), Float32Array.of(0.5, 0.5))).toThrow("must be finite");
      expect(() => tracker.ingestStereo(Float32Array.of(0.5), new Float32Array(2))).toThrow("identical frame counts");
      expectSameAsOneBlock(model, tracker);
    },
    toString: () => `refuse(${bad})`,
  })),
  fc.constant<DoseCommand>({
    check: () => true,
    run(model, tracker) {
      tracker.reset();
      model.left.length = 0;
      model.right.length = 0;
      expectSameAsOneBlock(model, tracker);
    },
    toString: () => "reset",
  }),
];

describe("acoustic dose tracker state machine", () => {
  it("depends only on the accepted samples since the last reset, not on how they were split", () => {
    return fc.assert(
      fc.property(fc.commands(commands, { maxCommands: 40 }), (sequence) => {
        fc.modelRun(() => ({ model: { left: [], right: [] }, real: new AcousticDoseTracker(RATE_HZ) }), sequence);
      }),
      { numRuns: 60 },
    );
  });
});
