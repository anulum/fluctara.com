// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for Brettel/Viénot CVD isoluminant LUTs and ITU-R BT.1702-3 compliance.

import { describe, expect, it } from "vitest";
import {
  CVD_DEFICIENCIES,
  CVD_MIN_ENDPOINT_DELTA_E,
  buildCvdIsoluminantLutRgba,
  cielabDeltaE76,
  cvdIsoluminantPaletteLinear,
  linearRgbToCielab,
  screenCvdPaletteIsoluminant,
  simulateCvdLinearRgb,
} from "./palettes";
import {
  ISOLUMINANT_TARGET_Y,
  MAX_ISOLUMINANT_DELTA_Y,
  MAX_SAFE_RED_RATIO,
  projectIsoluminantLinear,
  relativeLuminanceBt709,
  renderQuadratureRgbaInto,
  saturatedRedRatio,
  screenRgbaFramesItuBt1702,
} from "./quadrature-field";
import type { Study } from "./contracts";

describe("Brettel/Viénot CVD isoluminant palettes", () => {
  it("preserves D65 achromatic greys and is idempotent under repeated simulation", () => {
    for (const deficiency of CVD_DEFICIENCIES) {
      for (const level of [0, 0.18, 0.5, 1]) {
        const sim = simulateCvdLinearRgb([level, level, level], deficiency);
        expect(sim[0]).toBeCloseTo(level, 10);
        expect(sim[1]).toBeCloseTo(level, 10);
        expect(sim[2]).toBeCloseTo(level, 10);
      }
      const probe = simulateCvdLinearRgb([0.42, 0.19, 0.61], deficiency);
      const twice = simulateCvdLinearRgb(probe, deficiency);
      expect(twice[0]).toBeCloseTo(probe[0], 10);
      expect(twice[1]).toBeCloseTo(probe[1], 10);
      expect(twice[2]).toBeCloseTo(probe[2], 10);
    }
    // Tritanopia half-plane continuity across L == M
    const plus = simulateCvdLinearRgb([0.300001, 0.3, 0.45], "tritanopia");
    const minus = simulateCvdLinearRgb([0.299999, 0.3, 0.45], "tritanopia");
    expect(cielabDeltaE76(plus, minus)).toBeLessThan(0.05);
    expect(linearRgbToCielab([1, 1, 1])[0]).toBeCloseTo(100, 6);
    expect(linearRgbToCielab([0, 0, 0])[0]).toBeCloseTo(0, 6);
  });

  it("keeps all three CVD LUTs strictly isoluminant, non-red, and high-contrast under simulation", () => {
    for (const deficiency of CVD_DEFICIENCIES) {
      const stops = cvdIsoluminantPaletteLinear(deficiency);
      expect(stops).toHaveLength(3);
      for (const stop of stops) {
        expect(relativeLuminanceBt709(stop)).toBeCloseTo(ISOLUMINANT_TARGET_Y, 12);
        expect(saturatedRedRatio(stop)).toBeLessThanOrEqual(MAX_SAFE_RED_RATIO + 1e-12);
      }

      const verdict = screenCvdPaletteIsoluminant(stops, deficiency);
      expect(verdict.passes).toBe(true);
      expect(verdict.concerns).toEqual([]);
      expect(verdict.endpointDeltaE).toBeGreaterThanOrEqual(CVD_MIN_ENDPOINT_DELTA_E);
      expect(verdict.maxLuminanceSwing).toBeLessThanOrEqual(MAX_ISOLUMINANT_DELTA_Y);
      expect(verdict.maxRedRatio).toBeLessThanOrEqual(MAX_SAFE_RED_RATIO);

      const lut = buildCvdIsoluminantLutRgba(deficiency, 256);
      expect(lut).toHaveLength(256 * 4);
      const study: Study = { kind: "scpn", resolution: 32, layer: 5, phase: 0 };
      const frames = [0, 1.2, 2.4].map((angleRad) => {
        const buf = new Uint8ClampedArray(32 * 32 * 4);
        renderQuadratureRgbaInto(
          buf,
          32,
          32,
          { study, palette: "scpn", cvdDeficiency: deficiency, angleRad, livePeakHz: 8, liveRms: 0.6 },
          lut,
        );
        return buf;
      });
      const screen = screenRgbaFramesItuBt1702(frames, 32, 32);
      expect(screen.passes).toBe(true);
    }
  });

  it("rejects red-green confusion palettes, luminance-swing palettes, and saturated red", () => {
    const rgConfusion = [
      projectIsoluminantLinear([0.68, 0.32, 0.36]),
      projectIsoluminantLinear([0.48, 0.44, 0.36]),
      projectIsoluminantLinear([0.26, 0.54, 0.36]),
    ];
    const protan = screenCvdPaletteIsoluminant(rgConfusion, "protanopia");
    const deutan = screenCvdPaletteIsoluminant(rgConfusion, "deuteranopia");
    expect(protan.passes).toBe(false);
    expect(deutan.passes).toBe(false);
    expect(protan.concerns.some((c) => c.includes("endpoint contrast"))).toBe(true);
    expect(deutan.concerns.some((c) => c.includes("endpoint contrast"))).toBe(true);

    const unsafeRed = screenCvdPaletteIsoluminant(
      [
        [0.01, 0.01, 0.01],
        [0.95, 0.01, 0.01],
      ],
      "tritanopia",
    );
    expect(unsafeRed.passes).toBe(false);
    expect(unsafeRed.concerns.some((c) => c.includes("luminance swings"))).toBe(true);
    expect(unsafeRed.concerns.some((c) => c.includes("red ratio"))).toBe(true);

    expect(() => buildCvdIsoluminantLutRgba("protanopia", 1)).toThrow(RangeError);
    expect(() => screenCvdPaletteIsoluminant([[0.18, 0.18, 0.18]], "protanopia")).toThrow(
      RangeError,
    );
  });
});
