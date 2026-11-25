// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Whole-frame ITU-R BT.1702-3 spatial-pattern screening & Python parity tests

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { KINDS, PALETTES, defaultStudy } from "./contracts";
import { buildIsoluminantLutRgba, renderQuadratureRgbaInto } from "./quadrature-field";
import {
  MAXIMUM_DRIFTING_PAIRS,
  MAXIMUM_OSCILLATING_PAIRS,
  OSCILLATING_AREA_LIMIT,
  PEAK_CYCLES_PER_DEGREE,
  PROVOCATIVE_CYCLES_PER_DEGREE,
  STATIONARY_AREA_LIMIT,
  screenRgbaFrameSpatialPattern,
  screenSpatialPatternFrame,
  type PatternMotionKind,
} from "./spatial-pattern";

interface ParityFixtureCase {
  readonly name: string;
  readonly width: number;
  readonly height: number;
  readonly degrees_across: number;
  readonly motion: PatternMotionKind;
  readonly palette: Record<string, number>;
  readonly rows: readonly string[];
  readonly expected: {
    readonly passes: boolean;
    readonly stripe_pairs: number;
    readonly lit_fraction: number;
    readonly median_cycles_per_degree: number;
    readonly peak_cycles_per_degree: number;
    readonly fraction_in_provocative_band: number;
    readonly fraction_in_peak_band: number;
  };
}

interface ParityFixtureFile {
  readonly schema: string;
  readonly cases: readonly ParityFixtureCase[];
}

function loadSharedParityFixtures(): ParityFixtureFile {
  const fixturePath = resolve(
    process.cwd(),
    "tests/fixtures/photosensitivity_spatial_vectors.json",
  );
  return JSON.parse(readFileSync(fixturePath, "utf8")) as ParityFixtureFile;
}

function decodeFixtureFrame(c: ParityFixtureCase): Float64Array {
  const out = new Float64Array(c.width * c.height);
  for (let y = 0; y < c.height; y++) {
    const row = c.rows[y];
    for (let x = 0; x < c.width; x++) {
      out[y * c.width + x] = c.palette[row[x]];
    }
  }
  return out;
}

describe("whole-frame ITU-R BT.1702-3 spatial-pattern photosensitivity screening", () => {
  it("exports published ITU-R BT.1702-3 and clinical thresholds", () => {
    expect(MAXIMUM_OSCILLATING_PAIRS).toBe(5);
    expect(MAXIMUM_DRIFTING_PAIRS).toBe(8);
    expect(OSCILLATING_AREA_LIMIT).toBe(0.25);
    expect(STATIONARY_AREA_LIMIT).toBe(0.4);
    expect(PROVOCATIVE_CYCLES_PER_DEGREE).toEqual([1.0, 8.0]);
    expect(PEAK_CYCLES_PER_DEGREE).toEqual([2.0, 4.0]);
  });

  it("matches Python fluctara.visualization.photosensitivity.screen_frame on all shared fixtures", () => {
    const fixture = loadSharedParityFixtures();
    expect(fixture.schema).toBe("fluctara.photosensitivity-spatial-parity-vectors.v1");
    expect(fixture.cases.length).toBeGreaterThanOrEqual(10);

    const byName = new Map<string, ReturnType<typeof screenSpatialPatternFrame>>();

    for (const c of fixture.cases) {
      const frame = decodeFixtureFrame(c);
      const res = screenSpatialPatternFrame(frame, c.width, c.height, {
        motion: c.motion,
        degreesAcross: c.degrees_across,
      });
      expect(res.passes, c.name).toBe(c.expected.passes);
      expect(res.stripePairs, c.name).toBe(c.expected.stripe_pairs);
      expect(res.litFraction, c.name).toBeCloseTo(c.expected.lit_fraction, 9);
      expect(res.medianCyclesPerDegree, c.name).toBeCloseTo(
        c.expected.median_cycles_per_degree,
        6,
      );
      expect(res.peakCyclesPerDegree, c.name).toBeCloseTo(c.expected.peak_cycles_per_degree, 6);
      expect(res.fractionInProvocativeBand, c.name).toBeCloseTo(
        c.expected.fraction_in_provocative_band,
        6,
      );
      expect(res.fractionInPeakBand, c.name).toBeCloseTo(c.expected.fraction_in_peak_band, 6);
      byName.set(c.name, res);
    }

    // Vertical grating (exact 12, never double-counted), pinwheel, diagonal, column-only,
    // and all four absolute-contrast overlay witnesses are refused:
    expect(byName.get("vertical_grating_12_pairs")!.passes).toBe(false);
    expect(byName.get("vertical_grating_12_pairs")!.stripePairs).toBe(12);
    expect(byName.get("radial_pinwheel_10_spokes")!.passes).toBe(false);
    expect(byName.get("radial_pinwheel_10_spokes")!.stripePairs).toBe(10);
    expect(byName.get("diagonal_grating_10_pairs")!.passes).toBe(false);
    expect(byName.get("offcentre_top_third_grating")!.passes).toBe(false);
    expect(byName.get("offcentre_provocative_2_4cpd_patch")!.passes).toBe(false);
    expect(byName.get("offcentre_provocative_2_4cpd_patch")!.fractionInProvocativeBand).toBe(1);
    expect(byName.get("offcentre_provocative_2_4cpd_patch")!.fractionInPeakBand).toBe(1);
    expect(byName.get("radial_wrapped_provocative_sector")!.passes).toBe(false);
    expect(byName.get("dim_grating_12_pairs_y000_020")!.passes).toBe(false);
    expect(byName.get("dim_grating_12_pairs_with_white_caption")!.passes).toBe(false);
    expect(byName.get("mid_grating_12_pairs_with_corner_dots")!.passes).toBe(false);
    expect(byName.get("srgb_63_137_grating_with_white_caption")!.passes).toBe(false);
    expect(byName.get("dim_drifting_6_pairs_area_refusal")!.passes).toBe(false);
    expect(byName.get("dim_drifting_6_pairs_area_refusal")!.stripePairs).toBe(6);
    expect(byName.get("dim_drifting_6_pairs_area_refusal")!.litFraction).toBeCloseTo(0.5, 9);
    expect(byName.get("offcentre_left_edge_column_only_10_pairs")!.passes).toBe(false);
    expect(byName.get("offcentre_left_edge_column_only_10_pairs")!.stripePairs).toBe(10);

    // Orientation-invariant 4-pair gratings, isoluminant fields, and sparse bars pass:
    expect(byName.get("safe_4_pair_vertical_stripes")!.passes).toBe(true);
    expect(byName.get("safe_4_pair_vertical_stripes")!.stripePairs).toBe(4);
    expect(byName.get("safe_4_pair_horizontal_stripes")!.passes).toBe(true);
    expect(byName.get("safe_4_pair_horizontal_stripes")!.stripePairs).toBe(4);
    expect(byName.get("isoluminant_y018_jitter")!.passes).toBe(true);
    expect(byName.get("isoluminant_y018_jitter")!.stripePairs).toBe(0);
    expect(byName.get("isoluminant_y050_jitter")!.passes).toBe(true);
    expect(byName.get("isoluminant_y050_jitter")!.stripePairs).toBe(0);
    expect(byName.get("safe_sparse_bars_4_pairs")!.passes).toBe(true);
  });

  it("passes isoluminant RGBA renders across all 6 kinds/palettes and refuses luminance gratings", () => {
    for (let i = 0; i < KINDS.length; i++) {
      const kind = KINDS[i];
      const palette = PALETTES[i % PALETTES.length];
      const lut = buildIsoluminantLutRgba(palette);
      const rgba = new Uint8ClampedArray(48 * 32 * 4);
      renderQuadratureRgbaInto(
        rgba,
        48,
        32,
        {
          study: defaultStudy(kind),
          palette,
          angleRad: 0.4,
          livePeakHz: 110,
          liveRms: 0.4,
        },
        lut,
      );
      const verdict = screenRgbaFrameSpatialPattern(rgba, 48, 32);
      expect(verdict.passes, `${kind}/${palette}`).toBe(true);
      expect(verdict.stripePairs, `${kind}/${palette}`).toBe(0);
    }

    // High-contrast vertical RGBA grating (centre row constant) is refused:
    const w = 64;
    const h = 64;
    const vertRgba = new Uint8Array(w * h * 4);
    for (let y = 0; y < h; y++) {
      const on = Math.sin((2 * Math.PI * 10 * y) / h) > 0 ? 255 : 0;
      for (let x = 0; x < w; x++) {
        const off = (y * w + x) * 4;
        vertRgba[off] = on;
        vertRgba[off + 1] = on;
        vertRgba[off + 2] = on;
        vertRgba[off + 3] = 255;
      }
    }
    const vertVerdict = screenRgbaFrameSpatialPattern(vertRgba, w, h, { motion: "oscillating" });
    expect(vertVerdict.passes).toBe(false);
    expect(vertVerdict.stripePairs).toBeGreaterThan(MAXIMUM_OSCILLATING_PAIRS);

    // High-contrast 10-spoke radial RGBA pinwheel is refused even for drifting motion:
    const pinRgba = new Uint8Array(w * h * 4);
    const cx = (w - 1) * 0.5;
    const cy = (h - 1) * 0.5;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const r = Math.hypot(x - cx, y - cy);
        const th = Math.atan2(y - cy, x - cx);
        const on = r >= 6 && Math.cos(10 * th) > 0 ? 255 : 0;
        const off = (y * w + x) * 4;
        pinRgba[off] = on;
        pinRgba[off + 1] = on;
        pinRgba[off + 2] = on;
        pinRgba[off + 3] = 255;
      }
    }
    const pinVerdict = screenRgbaFrameSpatialPattern(pinRgba, w, h, { motion: "drifting" });
    expect(pinVerdict.passes).toBe(false);
    expect(pinVerdict.stripePairs).toBeGreaterThanOrEqual(10);
  });

  it("validates invalid arguments and handles degenerate/small frames cleanly", () => {
    expect(() => screenSpatialPatternFrame([0, 1], 2, 1, { degreesAcross: 0 })).toThrow(RangeError);
    expect(() =>
      screenSpatialPatternFrame([0, 1], 2, 1, { degreesAcross: Number.NaN }),
    ).toThrow(RangeError);
    expect(() => screenSpatialPatternFrame([0, 1], 0, 1)).toThrow(RangeError);
    expect(() => screenSpatialPatternFrame([0, 1], 2.5, 1)).toThrow(RangeError);
    expect(() => screenSpatialPatternFrame([0, 1], 2, 2)).toThrow(RangeError);
    expect(() => screenSpatialPatternFrame([0, Number.NaN, 1, 0], 2, 2)).toThrow(RangeError);

    expect(() => screenRgbaFrameSpatialPattern(new Uint8Array(4), 0, 1)).toThrow(RangeError);
    expect(() => screenRgbaFrameSpatialPattern(new Uint8Array(3), 1, 1)).toThrow(RangeError);

    // 1x1, 2x2 (exercises <3 sample branch), 1x8, 8x1, 6x6 small-radius skip, single-bar,
    // high-luminance ripple (>=0.80), off-centre disc (non-radial ring), and stationary area:
    expect(screenSpatialPatternFrame([1], 1, 1).passes).toBe(true);
    expect(screenSpatialPatternFrame([0, 1, 1, 0], 2, 2).stripePairs).toBe(1);
    expect(screenSpatialPatternFrame([1, 0.85, 1, 0.85], 2, 2).stripePairs).toBe(0);
    expect(screenSpatialPatternFrame([0, 1, 0, 1, 0, 1, 0, 1], 8, 1).passes).toBe(true);
    expect(screenSpatialPatternFrame([1, 0, 1, 0, 1, 0, 1, 0], 1, 8).passes).toBe(true);

    // Off-centre disc touches azimuthal rings with non-radial boundaries (radialRising empty):
    const offDisc = new Float64Array(64 * 64);
    for (let y = 0; y < 64; y++) {
      for (let x = 0; x < 64; x++) {
        if (Math.hypot(x - 44, y - 31.5) <= 10) offDisc[y * 64 + x] = 1;
      }
    }
    expect(screenSpatialPatternFrame(offDisc, 64, 64).passes).toBe(true);

    // Odd-length & even-length cycle medians, single-spoke closed ring, uniform closed ring:
    const tiny = new Float64Array(36);
    for (let y = 0; y < 6; y++) {
      for (let x = 0; x < 3; x++) tiny[y * 6 + x] = 1;
    }
    expect(screenSpatialPatternFrame(tiny, 6, 6, { motion: "stationary" }).stripePairs).toBe(1);

    const w = 48;
    const h = 48;
    const cx = (w - 1) * 0.5;
    const cy = (h - 1) * 0.5;
    const oneSpoke = new Float64Array(w * h);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const r = Math.hypot(x - cx, y - cy);
        const th = Math.atan2(y - cy, x - cx);
        if (r >= 6 && Math.cos(th) > 0.5) oneSpoke[y * w + x] = 1;
      }
    }
    expect(screenSpatialPatternFrame(oneSpoke, w, h).passes).toBe(true);

    const mostlyLit = new Float64Array(40 * 40).fill(1);
    mostlyLit[0] = 0;
    expect(screenSpatialPatternFrame(mostlyLit, 40, 40).stripePairs).toBeLessThanOrEqual(1);

    // Stationary pattern exceeding 40% area + >5 pairs triggers ITU-R BT.1702-3 Guideline 2:
    const statBars = new Float64Array(48 * 48);
    for (let y = 0; y < 48; y++) {
      const val = Math.floor(y / 2) % 2 === 0 ? 1 : 0;
      for (let x = 0; x < 48; x++) statBars[y * 48 + x] = val;
    }
    const statRes = screenSpatialPatternFrame(statBars, 48, 48, { motion: "stationary" });
    expect(statRes.passes).toBe(false);
    expect(statRes.concerns.some((c) => c.includes("ITU-R BT.1702-3 Guideline 2"))).toBe(true);

    // Closed azimuthal ring whose provocative cycles wrap across angle 0 (exercising wrap-around):
    const wrap64 = new Float64Array(64 * 64);
    for (let y = 0; y < 64; y++) {
      for (let x = 0; x < 64; x++) {
        const r = Math.hypot(x - 31.5, y - 31.5);
        const th = Math.atan2(y - 31.5, x - 31.5);
        if (r >= 6 && Math.abs(th) < 0.5 * Math.PI && Math.cos(16 * th) > 0) {
          wrap64[y * 64 + x] = 1;
        }
      }
    }
    const wrapRes = screenSpatialPatternFrame(wrap64, 64, 64, { degreesAcross: 2.5 });
    expect(wrapRes.passes).toBe(false);
    expect(wrapRes.fractionInProvocativeBand).toBeGreaterThan(0);
  });

  it("refuses 256x256 absolute-contrast overlays, dim drifting 6-pair RGBA, passes 4-pair both ways, and pins frequency policy", () => {
    const n = 256;

    // 1. Absolute per-traverse contrast: white caption and corner dots cannot mask a grating.
    const g12DimCap = new Float64Array(n * n);
    const g12MidDots = new Float64Array(n * n);
    const rgb12Cap = new Uint8Array(n * n * 4);
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        const on = Math.floor((x * 24) / n) % 2 === 0;
        g12DimCap[y * n + x] = y < 8 ? 1.0 : on ? 0.2 : 0.0;
        g12MidDots[y * n + x] = on ? 0.65 : 0.35;
        const ch = y < 8 ? 255 : on ? 137 : 63;
        const off = (y * n + x) * 4;
        rgb12Cap[off] = ch;
        rgb12Cap[off + 1] = ch;
        rgb12Cap[off + 2] = ch;
        rgb12Cap[off + 3] = 255;
      }
    }
    for (let y = 0; y < 6; y++) {
      for (let x = 0; x < 6; x++) {
        g12MidDots[y * n + x] = 0.0;
        g12MidDots[(n - 1 - y) * n + (n - 1 - x)] = 1.0;
      }
    }
    expect(screenSpatialPatternFrame(g12DimCap, n, n).passes).toBe(false);
    expect(screenSpatialPatternFrame(g12MidDots, n, n).passes).toBe(false);
    expect(screenRgbaFrameSpatialPattern(rgb12Cap, n, n).passes).toBe(false);

    // 2. Orientation-invariant 4-pair parallel grating scores exactly 4 and passes both ways.
    const g4v = new Float64Array(n * n);
    const g4h = new Float64Array(n * n);
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        g4v[y * n + x] = Math.floor(x / 32) % 2 === 0 ? 1 : 0;
        g4h[y * n + x] = Math.floor(y / 32) % 2 === 0 ? 1 : 0;
      }
    }
    const r4v = screenSpatialPatternFrame(g4v, n, n, { motion: "oscillating" });
    const r4h = screenSpatialPatternFrame(g4h, n, n, { motion: "oscillating" });
    expect(r4v.passes).toBe(true);
    expect(r4v.stripePairs).toBe(4);
    expect(r4h.passes).toBe(true);
    expect(r4h.stripePairs).toBe(4);

    // 3. Full-frame dim drifting 6-pair sRGB 63/137 grating refused via screenRgbaFrameSpatialPattern.
    const rgb6Dim = new Uint8Array(n * n * 4);
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        const ch = Math.floor((x * 12) / n) % 2 === 0 ? 137 : 63;
        const off = (y * n + x) * 4;
        rgb6Dim[off] = ch;
        rgb6Dim[off + 1] = ch;
        rgb6Dim[off + 2] = ch;
        rgb6Dim[off + 3] = 255;
      }
    }
    const r6Drift = screenRgbaFrameSpatialPattern(rgb6Dim, n, n, { motion: "drifting" });
    expect(r6Drift.passes).toBe(false);
    expect(r6Drift.stripePairs).toBe(6);
    expect(r6Drift.litFraction).toBeCloseTo(0.5, 1);
    expect(r6Drift.concerns.some((c) => c.includes("ITU-R BT.1702-3 Guideline 2"))).toBe(true);

    // 4. Current spatial-frequency rule (5 contiguous cycles, pending owner policy decision):
    // 3-pair and 5-pair patches at 3.2 cpd pass; 6-pair patch at 3.2 cpd is refused.
    for (const [pairCount, expectedPass] of [
      [3, true],
      [5, true],
      [6, false],
    ] as const) {
      const patch = new Float64Array(n * n);
      const spanPx = pairCount * 8;
      const x0 = Math.floor((n - spanPx) / 2);
      for (let y = 112; y < 144; y++) {
        for (let x = x0; x < x0 + spanPx; x++) {
          if (Math.floor((x - x0) / 4) % 2 === 0) patch[y * n + x] = 1;
        }
      }
      const pRes = screenSpatialPatternFrame(patch, n, n, {
        motion: "oscillating",
        degreesAcross: 10.0,
      });
      expect(pRes.passes, `pairs=${pairCount}`).toBe(expectedPass);
      if (!expectedPass) expect(pRes.fractionInProvocativeBand).toBeGreaterThan(0);
    }

    // 5. Oblique diameter-alignment guard (RADIAL_CROSSING_ALIGNMENT_MIN): a single gently
    // rippling 45-degree boundary splitting the frame into one dark half and one bright half
    // (zero grating) is crossed repeatedly at shallow oblique angles by the 45-degree radial
    // diameter. Without the alignment guard that skimming ray fabricates >= 10 phantom pairs
    // and falsely refuses the frame; with the guard active it holds at <= 1 pair.
    const wavySplit = new Float64Array(n * n);
    const cx = (n - 1) / 2;
    const cy = (n - 1) / 2;
    const invS2 = 1 / Math.SQRT2;
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        const uDiag = (x - cx) * invS2 + (y - cy) * invS2;
        const vDiag = -(x - cx) * invS2 + (y - cy) * invS2;
        wavySplit[y * n + x] = vDiag > 3.0 * Math.sin((2 * Math.PI * uDiag) / 40.0) ? 0.9 : 0.1;
      }
    }
    const resWavy = screenSpatialPatternFrame(wavySplit, n, n, { motion: "oscillating" });
    expect(resWavy.passes).toBe(true);
    expect(resWavy.stripePairs).toBeLessThanOrEqual(1);
  });
});
