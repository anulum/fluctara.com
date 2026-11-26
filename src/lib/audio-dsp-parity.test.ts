// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Monaural Beat & Spatial-AM TypeScript Parity Tests

import { describe, expect, it } from "vitest";
import { applySpatialAm, generateMonauralBeat } from "./audio-dsp-parity";

describe("audio-dsp-parity", () => {
  it("generates stereo-identical monaural beats with exact difference-rate envelope", () => {
    const sr = 48000;
    const { left, right } = generateMonauralBeat(sr, 220, 10, 0.8, sr);
    expect(left).toEqual(right);
    let re = 0;
    let im = 0;
    for (let i = 0; i < sr; i++) {
      const p = left[i] * left[i];
      const ang = (Math.PI * 2 * 10 * i) / sr;
      re += p * Math.cos(ang);
      im -= p * Math.sin(ang);
    }
    const mag = (2 * Math.hypot(re, im)) / sr;
    expect(Math.abs(mag - 0.25 * 0.8 * 0.8)).toBeLessThan(1e-3);
  });

  it("applies phase-locked Spatial-AM envelopes with interaural phase offset", () => {
    const sr = 48000;
    const ones = new Float32Array(sr).fill(1);
    const { left, right } = applySpatialAm(ones, ones, sr, 8, 0.75, Math.PI);
    expect(Math.abs(left[0] - 1.0)).toBeLessThan(1e-6);
    expect(Math.abs(right[0] - 0.25)).toBeLessThan(1e-6);
    const half = sr / 16;
    expect(Math.abs(left[half] - 0.25)).toBeLessThan(1e-5);
    expect(Math.abs(right[half] - 1.0)).toBeLessThan(1e-5);
  });

  it("refuses out-of-range monaural and Spatial-AM parameters", () => {
    expect(() => generateMonauralBeat(48000, 15, 10, 0.5, 128)).toThrow(RangeError);
    expect(() =>
      applySpatialAm(new Float32Array(4), new Float32Array(2), 48000, 10, 0.5, 0),
    ).toThrow(RangeError);
  });
});
