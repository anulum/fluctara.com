// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Isoluminant quadrature cymatics & ITU-R BT.1702-3 colour-science tests

import { describe, expect, it } from "vitest";
import { KINDS, PALETTES, defaultStudy } from "./contracts";
import {
  ISOLUMINANT_TARGET_Y,
  MAX_SAFE_RED_RATIO,
  SATURATED_RED_DELTA_LIMIT,
  SATURATED_RED_RATIO_LIMIT,
  besselJ0,
  buildIsoluminantLutRgba,
  evaluateQuadratureCoverage,
  extractAudioPeakAndRms,
  isoluminantPaletteLinear,
  linearToSrgbChannel,
  projectIsoluminantLinear,
  projectIsoluminantSrgb,
  quadratureAngleRad,
  relativeLuminanceBt709,
  renderQuadratureRgbaInto,
  resolveStudyDriverHz,
  saturatedRedRatio,
  screenRgbaFramesItuBt1702,
  srgbToLinearChannel,
} from "./quadrature-field";

describe("quadrature-field colour science and ITU-R BT.1702-3 parity", () => {
  it("inverts IEC 61966-2-1 transfers and projects all palettes onto Y == 0.18 with rho_red <= 0.72", () => {
    for (let i = 0; i <= 255; i++) {
      const s = i / 255;
      expect(linearToSrgbChannel(srgbToLinearChannel(s))).toBeCloseTo(s, 10);
    }
    expect(saturatedRedRatio([0, 0, 0])).toBe(0);

    for (const palette of PALETTES) {
      const stops = isoluminantPaletteLinear(palette);
      expect(stops.length).toBeGreaterThanOrEqual(2);
      for (const stop of stops) {
        expect(relativeLuminanceBt709(stop)).toBeCloseTo(ISOLUMINANT_TARGET_Y, 12);
        expect(saturatedRedRatio(stop)).toBeLessThanOrEqual(MAX_SAFE_RED_RATIO + 1e-12);
      }
      const lut = buildIsoluminantLutRgba(palette, 256);
      expect(lut).toHaveLength(1024);
    }
    expect(buildIsoluminantLutRgba("scpn", 1)).toHaveLength(4);

    // Pure saturated red (1, 0, 0) clamps red ratio to MAX_SAFE_RED_RATIO:
    const redLin = projectIsoluminantLinear([1, 0, 0]);
    expect(relativeLuminanceBt709(redLin)).toBeCloseTo(ISOLUMINANT_TARGET_Y, 12);
    expect(saturatedRedRatio(redLin)).toBeCloseTo(MAX_SAFE_RED_RATIO, 12);

    // Neutral grey and pure green:
    expect(projectIsoluminantLinear([0.5, 0.5, 0.5])).toEqual([
      ISOLUMINANT_TARGET_Y,
      ISOLUMINANT_TARGET_Y,
      ISOLUMINANT_TARGET_Y,
    ]);
    const greenU8 = projectIsoluminantSrgb([0, 255, 0]);
    expect(greenU8.every((ch) => ch >= 0 && ch <= 255)).toBe(true);

    expect(() => projectIsoluminantLinear([Number.NaN, 0, 0])).toThrow(RangeError);
    expect(() => projectIsoluminantLinear([0.2, 0.3, 0.4], 0)).toThrow(RangeError);
    expect(() => projectIsoluminantLinear([0.2, 0.3, 0.4], 0.18, 0.3)).toThrow(RangeError);
    expect(() => projectIsoluminantLinear([0.2, 0.3, 0.4], 0.18, 0.9)).toThrow(RangeError);
  });

  it("evaluates Bessel J0 across both series and Hankel asymptotic domains", () => {
    expect(besselJ0(0)).toBe(1);
    expect(besselJ0(2.4048255577)).toBeCloseTo(0, 6);
    expect(besselJ0(5.5200781103)).toBeCloseTo(0, 6);
    expect(besselJ0(8.6537279129)).toBeCloseTo(0, 5);
    expect(besselJ0(-11.791534439)).toBeCloseTo(0, 5);
  });

  it("extracts spectral peaks and RMS from native AnalyserNode buffers without custom FFT", () => {
    expect(extractAudioPeakAndRms(new Float32Array(0), new Float32Array(0), 48_000)).toEqual({
      peakHz: null,
      rms: 0,
    });

    const silentTime = new Float32Array(64);
    const silentFreq = new Float32Array(32).fill(-120);
    expect(extractAudioPeakAndRms(silentFreq, silentTime, 48_000).peakHz).toBeNull();

    // Active RMS with all bins below -96 dB returns null peak:
    const activeTime = new Float32Array(64).fill(0.25);
    expect(extractAudioPeakAndRms(silentFreq, activeTime, 48_000)).toEqual({
      peakHz: null,
      rms: 0.25,
    });

    // Interior spectral peak with parabolic interpolation:
    const freq = new Float32Array(64).fill(-110);
    freq[9] = -18;
    freq[10] = -6;
    freq[11] = -14;
    const detected = extractAudioPeakAndRms(freq, activeTime, 12_800);
    expect(detected.rms).toBeCloseTo(0.25, 6);
    expect(detected.peakHz).not.toBeNull();
    expect(detected.peakHz!).toBeGreaterThan(10 * 100);
    expect(detected.peakHz!).toBeLessThan(10.5 * 100);

    // Boundary bin 1 skips parabolic interpolation; non-finite neighbour skips finite guard:
    const edgeFreq = new Float32Array(16).fill(-110);
    edgeFreq[1] = -10;
    expect(extractAudioPeakAndRms(edgeFreq, activeTime, 1600).peakHz).toBeCloseTo(50, 6);

    const nonFiniteNeighbour = new Float32Array(16).fill(-110);
    nonFiniteNeighbour[4] = Number.NEGATIVE_INFINITY;
    nonFiniteNeighbour[5] = -10;
    expect(extractAudioPeakAndRms(nonFiniteNeighbour, activeTime, 1600).peakHz).toBeCloseTo(250, 6);
  });

  it("folds quadrature visual repetition <= 3 Hz and renders isoluminant RGBA frames for all 6 kinds", () => {
    expect(quadratureAngleRad({ acousticSeconds: Number.NaN, driverHz: Number.NaN })).toBe(0);
    // 40 Hz beat -> nodal rate 10 Hz -> folded by 4 to 2.5 Hz (turn rate 1.25 Hz):
    const a0 = quadratureAngleRad({ acousticSeconds: 0.8, driverHz: 40, phaseOffsetDeg: 0 });
    expect(a0).toBeCloseTo(2 * Math.PI, 6);

    // Fallback branches in resolveStudyDriverHz:
    expect(resolveStudyDriverHz(defaultStudy("chladni"), 220)).toBe(220);
    expect(resolveStudyDriverHz(defaultStudy("chladni"), null)).toBe(440);
    expect(resolveStudyDriverHz(defaultStudy("faraday"), null)).toBe(80);
    expect(resolveStudyDriverHz(defaultStudy("lissajous"), null)).toBe(3);
    expect(
      resolveStudyDriverHz(
        { kind: "oscilloscope", frequencies: [], amplitudes: null, duration_ms: 50, sample_rate: 44_100 },
        null,
      ),
    ).toBe(8);
    expect(
      resolveStudyDriverHz(
        { kind: "spectrum", signal: [0, 0], frequencies: null, sample_rate: 44_100 },
        null,
      ),
    ).toBe(8);
    expect(resolveStudyDriverHz(defaultStudy("spectrum"), 432)).toBe(432);
    expect(resolveStudyDriverHz(defaultStudy("scpn"), null)).toBe(1);
    expect(resolveStudyDriverHz(defaultStudy("scpn"), 7.83)).toBe(7.83);

    // Outside-support branches on faraday, scpn, lissajous:
    expect(evaluateQuadratureCoverage(defaultStudy("faraday"), 1.5, 0, 0, null, 0.5, 1)).toBe(0);
    expect(evaluateQuadratureCoverage(defaultStudy("scpn"), 0, 0, 0, null, 0.5, 1)).toBe(0);
    expect(evaluateQuadratureCoverage(defaultStudy("lissajous"), 0.99, 0.99, 0, null, 0.5, 1)).toBe(
      0,
    );

    // 1x1 degenerate buffer edge case:
    const single = new Uint8ClampedArray(4);
    renderQuadratureRgbaInto(
      single,
      1,
      1,
      {
        study: defaultStudy("chladni"),
        palette: "scpn",
        angleRad: 0,
        livePeakHz: 440,
        liveRms: 0.5,
      },
      buildIsoluminantLutRgba("scpn"),
    );
    expect(single[3]).toBe(255);

    // Screen all 6 kinds x 6 palettes across multi-angle exchanges:
    for (const kind of KINDS) {
      const palette = PALETTES[KINDS.indexOf(kind) % PALETTES.length];
      const lut = buildIsoluminantLutRgba(palette);
      const frames: Uint8ClampedArray[] = [];
      for (let step = 0; step < 6; step++) {
        const buf = new Uint8ClampedArray(24 * 16 * 4);
        renderQuadratureRgbaInto(
          buf,
          24,
          16,
          {
            study: defaultStudy(kind),
            palette,
            angleRad: (step * Math.PI) / 3,
            livePeakHz: step % 2 === 0 ? 110 : null,
            liveRms: 0.4,
          },
          lut,
        );
        frames.push(buf);
      }
      const verdict = screenRgbaFramesItuBt1702(frames, 24, 16);
      expect(verdict.passes).toBe(true);
      expect(verdict.maxLuminanceSwing).toBeLessThan(0.01);
      expect(verdict.maxRedRatio).toBeLessThan(SATURATED_RED_RATIO_LIMIT);
      expect(verdict.maxRedTransition).toBe(0);
    }
  });

  it("detects luminance swings, saturated-red flashes, and invalid buffer dimensions", () => {
    expect(() => screenRgbaFramesItuBt1702([new Uint8Array(16)], 2, 2)).toThrow(RangeError);
    expect(() =>
      screenRgbaFramesItuBt1702([new Uint8Array(16), new Uint8Array(12)], 2, 2),
    ).toThrow(RangeError);

    const black = new Uint8Array([0, 0, 0, 255, 0, 0, 0, 255]);
    const white = new Uint8Array([255, 255, 255, 255, 255, 255, 255, 255]);
    const lumFail = screenRgbaFramesItuBt1702([black, white], 2, 1);
    expect(lumFail.passes).toBe(false);
    expect(lumFail.maxLuminanceSwing).toBeGreaterThan(0.9);

    const satRed = new Uint8Array([250, 5, 5, 255, 250, 5, 5, 255]);
    const cyan = new Uint8Array([0, 170, 170, 255, 0, 170, 170, 255]);
    const redFail = screenRgbaFramesItuBt1702([satRed, cyan], 2, 1);
    expect(redFail.passes).toBe(false);
    expect(redFail.maxRedRatio).toBeGreaterThanOrEqual(SATURATED_RED_RATIO_LIMIT);
    expect(redFail.maxRedTransition).toBeGreaterThan(SATURATED_RED_DELTA_LIMIT);
  });
});
