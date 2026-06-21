// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for the scene crossfade curves
import { describe, expect, it } from "vitest";
import {
  clamp01,
  complementaryFadeGain,
  fadeCurveTable,
  fadeGain,
  holdFade,
  linearFade,
  logarithmicFade,
  raisedCosineFade,
  type CrossfadeCurve,
} from "./crossfade";

describe("clamp01", () => {
  it("clamps below 0 and above 1, passes through the interior", () => {
    expect(clamp01(-0.5)).toBe(0);
    expect(clamp01(1.5)).toBe(1);
    expect(clamp01(0.37)).toBeCloseTo(0.37);
  });
  it("treats non-finite input as fully faded in", () => {
    expect(clamp01(NaN)).toBe(1);
    expect(clamp01(Infinity)).toBe(1);
  });
});

describe("individual fades", () => {
  it("linear is the identity on [0,1] and 0/1 at the ends", () => {
    expect(linearFade(0)).toBe(0);
    expect(linearFade(1)).toBe(1);
    expect(linearFade(0.5)).toBeCloseTo(0.5);
  });
  it("raised-cosine spans 0→1 via sin(π·p/2)", () => {
    expect(raisedCosineFade(0)).toBeCloseTo(0);
    expect(raisedCosineFade(0.5)).toBeCloseTo(Math.SQRT1_2);
    expect(raisedCosineFade(1)).toBeCloseTo(1);
  });
  it("logarithmic floors at -40 dB and reaches 1", () => {
    expect(logarithmicFade(0)).toBe(0);
    expect(logarithmicFade(0.001)).toBe(0); // below the -40 dB floor
    expect(logarithmicFade(0.01)).toBeCloseTo(0); // exactly -40 dB
    expect(logarithmicFade(1)).toBeCloseTo(1);
  });
  it("hold steps from 0 to 1 only at p=1", () => {
    expect(holdFade(0.99)).toBe(0);
    expect(holdFade(1)).toBe(1);
  });
});

describe("fadeGain / complementaryFadeGain", () => {
  const curves: CrossfadeCurve[] = [
    "linear",
    "logarithmic",
    "raised-cosine",
    "hold",
  ];
  it("dispatches to the right curve for the incoming side", () => {
    expect(fadeGain("linear", 0.4)).toBeCloseTo(0.4);
    expect(fadeGain("raised-cosine", 1)).toBeCloseTo(1);
    expect(fadeGain("hold", 0.4)).toBe(0);
  });
  it("complementary endpoints invert the incoming side", () => {
    for (const curve of curves) {
      expect(complementaryFadeGain(curve, 0)).toBeCloseTo(1);
      expect(complementaryFadeGain(curve, 1)).toBeCloseTo(0);
    }
  });
  it("linear and raised-cosine complements are 1-in / cos respectively", () => {
    expect(complementaryFadeGain("linear", 0.3)).toBeCloseTo(0.7);
    expect(complementaryFadeGain("raised-cosine", 0.5)).toBeCloseTo(Math.SQRT1_2);
    expect(complementaryFadeGain("hold", 0.5)).toBe(1);
  });

  it("the raised-cosine pair is constant-power across the whole fade", () => {
    for (let p = 0; p <= 1.00001; p += 0.05) {
      const incoming = fadeGain("raised-cosine", p);
      const outgoing = complementaryFadeGain("raised-cosine", p);
      expect(incoming * incoming + outgoing * outgoing).toBeCloseTo(1, 6);
    }
  });
});

describe("fadeCurveTable", () => {
  it("samples steps+1 points spanning the endpoints", () => {
    const table = fadeCurveTable("linear", false, 4);
    expect(table).toHaveLength(5);
    expect(table[0]).toBeCloseTo(0);
    expect(table[4]).toBeCloseTo(1);
    expect(table[2]).toBeCloseTo(0.5);
  });
  it("the outgoing table is the complement of the incoming table", () => {
    const incoming = fadeCurveTable("raised-cosine", false, 8);
    const outgoing = fadeCurveTable("raised-cosine", true, 8);
    for (let i = 0; i < incoming.length; i++) {
      expect(incoming[i] ** 2 + outgoing[i] ** 2).toBeCloseTo(1, 6);
    }
  });
  it("guards a non-positive step count to a single segment", () => {
    expect(fadeCurveTable("linear", false, 0)).toHaveLength(2);
  });
});
