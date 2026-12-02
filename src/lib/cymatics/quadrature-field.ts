// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Isoluminant quadrature cymatics & sacred-geometry math (ITU-R BT.1702-3 parity)

import type { Palette, Study } from "./contracts";
import {
  MAXIMUM_GENERAL_FLASH_HZ,
  clampCorticalPhaseOffsetDeg,
  safeSubharmonicHz,
} from "../visual-dose";

/** Default Rec.709 relative luminance plane matching `ISOLUMINANT_TARGET_Y` in `isoluminant.py`. */
export const ISOLUMINANT_TARGET_Y = 0.18;

/** ITU-R BT.1702-3 Annex 1 §2.2 linear red-ratio threshold defining a saturated red. */
export const SATURATED_RED_RATIO_LIMIT = 0.8;

/** ITU-R BT.1702-3 Annex 1 §2.2 opposing saturated-red transition threshold. */
export const SATURATED_RED_DELTA_LIMIT = 20.0;

/** Conservative linear red-ratio ceiling matching `MAX_SAFE_RED_RATIO` in `isoluminant.py`. */
export const MAX_SAFE_RED_RATIO = 0.72;

/** Maximum Rec.709 relative luminance excursion permitted across 8-bit quantised frames. */
export const MAX_ISOLUMINANT_DELTA_Y = 0.02;

/** Beat cycles per full quadrature mixing turn matching `CYCLES_PER_EXCHANGE` in `fields.py`. */
export const CYCLES_PER_EXCHANGE = 8.0;

/** Inscribed disc radius in half-height units matching `VIGNETTE_RADIUS` in `fields.py`. */
export const VIGNETTE_RADIUS = 1.0;

/** Core puncture radius in half-height units matching `SPIRAL_CORE` in `fields.py`. */
export const SPIRAL_CORE = 0.1;

/** Nodal wireframe half-width in normalised field amplitude units. */
export const NODAL_LIMIT = 0.08;

/** Screen-cleared dihedral sacred-mandala modes `[symmetry, radialK]` matching `fields.py`. */
export const SACRED_MANDALA_MODES: ReadonlyArray<readonly [number, number]> = [
  [4, 1.0],
  [4, 0.0],
  [4, 3.0],
  [4, 1.5],
  [4, 2.0],
  [4, 2.5],
  [2, 2.5],
  [2, 1.0],
];

const BT709_R = 0.2126;
const BT709_G = 0.7152;
const BT709_B = 0.0722;

const ACHROMATIC_OPPONENT_U8: ReadonlyArray<readonly [number, number, number]> = [
  [28, 48, 78],
  [195, 168, 118],
];

/** Canonical 8-bit sRGB palette stops matching `PALETTES` in `fluctara.cymatics.catalogue`. */
export const RAW_PALETTE_STOPS: Record<Palette, ReadonlyArray<readonly [number, number, number]>> = {
  classic: [
    [0, 0, 0],
    [255, 255, 255],
  ],
  water: [
    [3, 15, 40],
    [10, 98, 180],
    [95, 235, 255],
  ],
  golden: [
    [12, 8, 2],
    [153, 75, 8],
    [255, 215, 85],
  ],
  thermal: [
    [5, 10, 70],
    [50, 125, 200],
    [245, 45, 20],
  ],
  chakra: [
    [80, 0, 110],
    [0, 80, 190],
    [20, 165, 75],
    [240, 180, 0],
    [235, 25, 20],
  ],
  scpn: [
    [35, 10, 75],
    [40, 110, 190],
    [65, 210, 145],
  ],
};

/** Linear-light RGB triple in `[0, 1]^3`. */
export type LinearRgb = readonly [number, number, number];

/** 8-bit sRGB triple in `0..255`. */
export type SrgbU8 = readonly [number, number, number];

/** ITU-R BT.1702-3 isoluminance and saturated-red screening result for RGBA frame buffers. */
export interface RgbaSequenceScreening {
  /** Whether both constant-luminance and saturated-red invariants held. */
  readonly passes: boolean;
  /** Smallest per-pixel Rec.709 relative luminance observed. */
  readonly minLuminance: number;
  /** Largest per-pixel Rec.709 relative luminance observed. */
  readonly maxLuminance: number;
  /** Per-pixel Rec.709 luminance excursion `maxLuminance - minLuminance`. */
  readonly maxLuminanceSwing: number;
  /** Frame-mean Rec.709 luminance excursion across the sequence. */
  readonly maxFrameMeanSwing: number;
  /** Peak linear saturated-red ratio `R / (R + G + B)` observed. */
  readonly maxRedRatio: number;
  /** Peak ITU-R BT.1702-3 §2.2 saturated-red transition metric observed. */
  readonly maxRedTransition: number;
  /** Human-readable violation descriptions when `passes` is `false`. */
  readonly concerns: readonly string[];
}

/** Instantaneous audio observation extracted from the browser's native `AnalyserNode`. */
export interface NativeAudioObservation {
  /** Parabolically interpolated strongest frequency bin in `(0, 20000] Hz`, or `null` on silence. */
  readonly peakHz: number | null;
  /** Time-domain RMS amplitude clamped to `[0, 1]`. */
  readonly rms: number;
}

/** Parameters driving one isoluminant quadrature cymatic frame. */
export interface QuadratureFrameParams {
  /** Active cymatic or sacred-geometry study controls. */
  readonly study: Study;
  /** Display colour palette projected onto `Y == 0.18`. */
  readonly palette: Palette;
  /** Optional colour-vision deficiency isoluminant LUT override. */
  readonly cvdDeficiency?: "protanopia" | "deuteranopia" | "tritanopia" | null;
  /** Quadrature mixing angle in radians. */
  readonly angleRad: number;
  /** Live native-analyser spectral peak in Hz, or `null` during silence. */
  readonly livePeakHz: number | null;
  /** Live time-domain RMS amplitude in `[0, 1]`. */
  readonly liveRms: number;
}

/** Convert one normalised IEC 61966-2-1 sRGB channel in `[0, 1]` to linear light. */
export function srgbToLinearChannel(srgbUnit: number): number {
  const c = Math.min(1, Math.max(0, srgbUnit));
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

/** Encode one linear-light channel in `[0, 1]` as normalised IEC 61966-2-1 sRGB. */
export function linearToSrgbChannel(linearUnit: number): number {
  const c = Math.min(1, Math.max(0, linearUnit));
  return c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055;
}

/** Compute Rec.709 relative luminance `Y` for a linear-light RGB triple. */
export function relativeLuminanceBt709([r, g, b]: LinearRgb): number {
  return BT709_R * r + BT709_G * g + BT709_B * b;
}

/** Compute the ITU-R BT.1702-3 §2.2 linear red ratio `R / (R + G + B)`. */
export function saturatedRedRatio([r, g, b]: LinearRgb): number {
  const total = r + g + b;
  return total > 1e-12 ? r / total : 0;
}

/**
 * Project one normalised sRGB triple onto `Y == targetY` and `rho_red <= maxRedRatio`,
 * matching Python `project_isoluminant_linear` in `fluctara.visualization.isoluminant`.
 */
export function projectIsoluminantLinear(
  [rs, gs, bs]: readonly [number, number, number],
  targetY = ISOLUMINANT_TARGET_Y,
  maxRedRatio = MAX_SAFE_RED_RATIO,
): LinearRgb {
  if (!Number.isFinite(rs) || !Number.isFinite(gs) || !Number.isFinite(bs)) {
    throw new RangeError("sRGB channels must be finite");
  }
  if (!Number.isFinite(targetY) || targetY <= 0 || targetY >= 1) {
    throw new RangeError("targetY must lie strictly inside (0, 1)");
  }
  if (!Number.isFinite(maxRedRatio) || maxRedRatio <= 1 / 3 || maxRedRatio > 0.8) {
    throw new RangeError("maxRedRatio must lie inside (1/3, 0.80]");
  }
  const rLin = srgbToLinearChannel(rs);
  const gLin = srgbToLinearChannel(gs);
  const bLin = srgbToLinearChannel(bs);
  const srcY = relativeLuminanceBt709([rLin, gLin, bLin]);
  const dr = rLin - srcY;
  const dg = gLin - srcY;
  const db = bLin - srcY;

  let scale = 1;
  for (const delta of [dr, dg, db]) {
    if (delta < -1e-12) scale = Math.min(scale, -targetY / delta);
    else if (delta > 1e-12) scale = Math.min(scale, (1 - targetY) / delta);
  }

  const redExcessSlope = dr - maxRedRatio * (dr + dg + db);
  if (redExcessSlope > 1e-12) {
    scale = Math.min(scale, ((3 * maxRedRatio - 1) * targetY) / redExcessSlope);
  }
  const safeScale = Math.max(0, scale);
  return [
    Math.min(1, Math.max(0, targetY + safeScale * dr)),
    Math.min(1, Math.max(0, targetY + safeScale * dg)),
    Math.min(1, Math.max(0, targetY + safeScale * db)),
  ];
}

/** Project an 8-bit sRGB tuple onto the isoluminant plane and encode back to 8-bit sRGB. */
export function projectIsoluminantSrgb(
  [r, g, b]: SrgbU8,
  targetY = ISOLUMINANT_TARGET_Y,
  maxRedRatio = MAX_SAFE_RED_RATIO,
): SrgbU8 {
  const [rl, gl, bl] = projectIsoluminantLinear([r / 255, g / 255, b / 255], targetY, maxRedRatio);
  return [
    Math.round(linearToSrgbChannel(rl) * 255),
    Math.round(linearToSrgbChannel(gl) * 255),
    Math.round(linearToSrgbChannel(bl) * 255),
  ];
}

/** Return linear-light isoluminant stops (`2..5` stops) for a cymatics `Palette`. */
export function isoluminantPaletteLinear(
  palette: Palette,
  targetY = ISOLUMINANT_TARGET_Y,
  maxRedRatio = MAX_SAFE_RED_RATIO,
): ReadonlyArray<LinearRgb> {
  const rawStops = palette === "classic" ? ACHROMATIC_OPPONENT_U8 : RAW_PALETTE_STOPS[palette];
  return rawStops.map(([r, g, b]) =>
    projectIsoluminantLinear([r / 255, g / 255, b / 255], targetY, maxRedRatio),
  );
}

/** Sample linear-light isoluminant stops at scalar `t in [0, 1]` and encode to 8-bit RGBA. */
export function buildIsoluminantLutRgba(
  palette: Palette,
  lutSize = 256,
  targetY = ISOLUMINANT_TARGET_Y,
): Uint8Array<ArrayBuffer> {
  const stops = isoluminantPaletteLinear(palette, targetY);
  const out = new Uint8Array(lutSize * 4);
  const lastIdx = stops.length - 1;
  for (let i = 0; i < lutSize; i++) {
    const t = lutSize === 1 ? 0 : i / (lutSize - 1);
    const scaled = t * lastIdx;
    const lo = Math.min(lastIdx - 1, Math.floor(scaled));
    const frac = scaled - lo;
    const s0 = stops[lo];
    const s1 = stops[lo + 1];
    const rl = s0[0] + (s1[0] - s0[0]) * frac;
    const gl = s0[1] + (s1[1] - s0[1]) * frac;
    const bl = s0[2] + (s1[2] - s0[2]) * frac;
    const offset = i * 4;
    out[offset] = Math.round(linearToSrgbChannel(rl) * 255);
    out[offset + 1] = Math.round(linearToSrgbChannel(gl) * 255);
    out[offset + 2] = Math.round(linearToSrgbChannel(bl) * 255);
    out[offset + 3] = 255;
  }
  return out;
}

/** Evaluate Bessel `J_0(x)` to `< 1e-7` absolute error across `[0, +inf)`. */
export function besselJ0(x: number): number {
  const ax = Math.abs(x);
  if (ax < 8) {
    const halfSq = -0.25 * ax * ax;
    let term = 1;
    let sum = 1;
    for (let k = 1; k <= 14; k++) {
      term *= halfSq / (k * k);
      sum += term;
    }
    return sum;
  }
  const z = 8 / ax;
  const y = z * z;
  const xx = ax - 0.7853981633974483;
  const p = 1 - 0.001098628627 * y + 0.00002734510407 * y * y;
  const q = -0.01562499995 + 0.0001430488765 * y;
  return Math.sqrt(0.6366197723675814 / ax) * (Math.cos(xx) * p - z * Math.sin(xx) * q);
}

/** Extract dominant spectral peak (Hz) and RMS from native `AnalyserNode` buffers. */
export function extractAudioPeakAndRms(
  freqDb: Float32Array,
  timeSamples: Float32Array,
  sampleRate: number,
): NativeAudioObservation {
  let sumSq = 0;
  for (let i = 0; i < timeSamples.length; i++) {
    sumSq += timeSamples[i] * timeSamples[i];
  }
  const rms = timeSamples.length > 0 ? Math.min(1, Math.sqrt(sumSq / timeSamples.length)) : 0;
  if (rms < 1e-5 || freqDb.length < 2 || sampleRate <= 0) {
    return { peakHz: null, rms };
  }
  const fftSize = freqDb.length * 2;
  const binHz = sampleRate / fftSize;
  const maxBin = Math.min(freqDb.length - 1, Math.floor(20_000 / binHz));
  let bestBin = -1;
  let bestDb = -96;
  for (let k = 1; k <= maxBin; k++) {
    const val = freqDb[k];
    if (Number.isFinite(val) && val > bestDb) {
      bestDb = val;
      bestBin = k;
    }
  }
  if (bestBin < 1) return { peakHz: null, rms };
  let deltaBin = 0;
  if (bestBin > 1 && bestBin < maxBin) {
    const alpha = freqDb[bestBin - 1];
    const beta = freqDb[bestBin];
    const gamma = freqDb[bestBin + 1];
    const denom = alpha - 2 * beta + gamma;
    if (Number.isFinite(denom)) {
      deltaBin = Math.min(0.5, Math.max(-0.5, (0.5 * (alpha - gamma)) / denom));
    }
  }
  return { peakHz: (bestBin + deltaBin) * binHz, rms };
}

/** Compute ITU-R BT.1702-3 sub-3 Hz gated quadrature angle from acoustic clock + phase offset. */
export function quadratureAngleRad({
  acousticSeconds,
  driverHz,
  phaseOffsetDeg = 0,
}: {
  acousticSeconds: number;
  driverHz: number;
  phaseOffsetDeg?: number;
}): number {
  const safeSec = Number.isFinite(acousticSeconds) ? acousticSeconds : 0;
  const positiveHz = Number.isFinite(driverHz) && driverHz > 0 ? driverHz : 8;
  // Nodal figures repeat twice per 2π turn; bound visual repetition <= 3 Hz (ITU-R BT.1702-3).
  const rawVisualHz = (positiveHz / CYCLES_PER_EXCHANGE) * 2;
  const { effectiveVisualHz } = safeSubharmonicHz(rawVisualHz, MAXIMUM_GENERAL_FLASH_HZ);
  const turnHz = effectiveVisualHz / 2;
  const phaseRad = (clampCorticalPhaseOffsetDeg(phaseOffsetDeg) * Math.PI) / 180;
  return safeSec * turnHz * 2 * Math.PI + phaseRad;
}

/** Resolve the effective modulation/driver frequency (Hz) for a cymatic study. */
export function resolveStudyDriverHz(study: Study, livePeakHz: number | null): number {
  switch (study.kind) {
    case "chladni":
    case "faraday":
      return livePeakHz ?? Math.max(0.5, study.frequency);
    case "lissajous":
      return Math.max(0.5, study.freq_x);
    case "oscilloscope":
      return Math.max(0.5, study.frequencies[0] ?? 8);
    case "spectrum":
      return livePeakHz ?? Math.max(0.5, study.frequencies?.[0] ?? 8);
    case "scpn":
      return livePeakHz ?? study.layer;
  }
}

/** Evaluate normalised quadrature field coverage in `[0, 1]` at `(nx, ny) in [-aspect, aspect] x [-1, 1]`. */
export function evaluateQuadratureCoverage(
  study: Study,
  nx: number,
  ny: number,
  angleRad: number,
  livePeakHz: number | null,
  liveRms: number,
  aspect: number,
): number {
  const cosA = Math.cos(angleRad);
  const sinA = Math.sin(angleRad);
  const gain = 0.7 + 0.3 * Math.min(1, Math.max(0, liveRms));

  switch (study.kind) {
    case "chladni": {
      const u = (nx / aspect + 1) * 0.5;
      const v = (ny + 1) * 0.5;
      const a = Math.cos(study.m * Math.PI * u) * Math.cos(study.n * Math.PI * v);
      const b = Math.cos(study.n * Math.PI * u) * Math.cos(study.m * Math.PI * v);
      const mag = Math.abs(a * cosA - b * sinA);
      return mag < NODAL_LIMIT ? (1 - mag / NODAL_LIMIT) * gain : 0;
    }
    case "faraday": {
      const r = Math.hypot(nx, ny);
      if (r > VIGNETTE_RADIUS) return 0;
      const th = Math.atan2(ny, nx);
      const freq = Math.min(240, Math.max(20, livePeakHz ?? study.frequency));
      const k = (2 * Math.PI * freq) / 343;
      const damp = Math.exp(-0.015 * study.viscosity * r);
      const profile = besselJ0(k * r * 10) * damp * Math.max(0.25, study.amplitude);
      const mag = Math.abs(profile * Math.cos(3 * th - angleRad));
      return mag < NODAL_LIMIT ? (1 - mag / NODAL_LIMIT) * gain : 0;
    }
    case "scpn": {
      const r = Math.hypot(nx, ny);
      if (r < SPIRAL_CORE || r > VIGNETTE_RADIUS) return 0;
      const th = Math.atan2(ny, nx);
      const [sym, radialK] = SACRED_MANDALA_MODES[(study.layer - 1) % SACRED_MANDALA_MODES.length];
      const annT = (r - SPIRAL_CORE) / (VIGNETTE_RADIUS - SPIRAL_CORE);
      const env = Math.sin(Math.PI * annT) * (1 + 0.35 * Math.cos(radialK * Math.PI * r));
      const mag = Math.abs(env * Math.cos(sym * th + study.phase - angleRad));
      return mag < NODAL_LIMIT ? (1 - mag / NODAL_LIMIT) * gain : 0;
    }
    case "lissajous": {
      const u = nx / aspect;
      if (Math.abs(u) > 0.92 || Math.abs(ny) > 0.92) return 0;
      const fx = Math.min(12, Math.max(1, study.freq_x));
      const fy = Math.min(12, Math.max(1, study.freq_y));
      const val = Math.abs(
        Math.sin(fx * Math.acos(u) + study.phase + angleRad) - Math.sin(fy * Math.asin(ny)),
      );
      return val < 0.16 ? (1 - val / 0.16) * gain : 0;
    }
    case "oscilloscope":
    case "spectrum": {
      const u = nx / aspect;
      const baseHz = resolveStudyDriverHz(study, livePeakHz);
      const cycles = Math.min(8, Math.max(1.5, Math.log2(1 + baseHz / 25)));
      const targetY = 0.55 * gain * Math.sin(cycles * Math.PI * u - angleRad);
      const dist = Math.abs(ny - targetY);
      return dist < 0.12 ? 1 - dist / 0.12 : 0;
    }
  }
}

/** Rasterise one isoluminant quadrature frame into a pre-allocated RGBA pixel buffer. */
export function renderQuadratureRgbaInto(
  outRgba: Uint8ClampedArray,
  width: number,
  height: number,
  params: QuadratureFrameParams,
  lutRgba: Uint8Array,
): void {
  const aspect = width / height;
  const lutMax = lutRgba.length / 4 - 1;
  const invW = width > 1 ? 2 / (width - 1) : 0;
  const invH = height > 1 ? 2 / (height - 1) : 0;
  let ptr = 0;
  for (let row = 0; row < height; row++) {
    const ny = (row * invH - 1) * -1;
    for (let col = 0; col < width; col++) {
      const nx = (col * invW - 1) * aspect;
      const cov = evaluateQuadratureCoverage(
        params.study,
        nx,
        ny,
        params.angleRad,
        params.livePeakHz,
        params.liveRms,
        aspect,
      );
      const idx = Math.round(Math.min(1, Math.max(0, cov)) * lutMax) * 4;
      outRgba[ptr] = lutRgba[idx];
      outRgba[ptr + 1] = lutRgba[idx + 1];
      outRgba[ptr + 2] = lutRgba[idx + 2];
      outRgba[ptr + 3] = 255;
      ptr += 4;
    }
  }
}

/** Screen RGBA frame buffers against ITU-R BT.1702-3 constant-luminance and red-flash bounds. */
export function screenRgbaFramesItuBt1702(
  framesRgba: ReadonlyArray<Uint8Array | Uint8ClampedArray>,
  width: number,
  height: number,
  maxLuminanceSwing = MAX_ISOLUMINANT_DELTA_Y,
): RgbaSequenceScreening {
  const pixelCount = width * height;
  if (framesRgba.length < 2 || pixelCount <= 0) {
    throw new RangeError("At least two non-empty RGBA frames are required");
  }
  let minY = Number.POSITIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  let minMeanY = Number.POSITIVE_INFINITY;
  let maxMeanY = Number.NEGATIVE_INFINITY;
  let maxRed = 0;
  let maxRedTrans = 0;

  const prevRedDom = new Float64Array(pixelCount);
  const prevRedSat = new Uint8Array(pixelCount);

  for (let f = 0; f < framesRgba.length; f++) {
    const buf = framesRgba[f];
    if (buf.length !== pixelCount * 4) {
      throw new RangeError("RGBA buffer length does not match width * height * 4");
    }
    let sumY = 0;
    for (let p = 0; p < pixelCount; p++) {
      const off = p * 4;
      const rLin = srgbToLinearChannel(buf[off] / 255);
      const gLin = srgbToLinearChannel(buf[off + 1] / 255);
      const bLin = srgbToLinearChannel(buf[off + 2] / 255);
      const y = relativeLuminanceBt709([rLin, gLin, bLin]);
      const rho = saturatedRedRatio([rLin, gLin, bLin]);
      const redDom = rLin - gLin - bLin;
      const isSat = rho >= SATURATED_RED_RATIO_LIMIT ? 1 : 0;

      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
      if (rho > maxRed) maxRed = rho;
      sumY += y;

      if (f > 0 && (isSat === 1 || prevRedSat[p] === 1)) {
        const trans = 374 * Math.abs(redDom - prevRedDom[p]);
        if (trans > maxRedTrans) maxRedTrans = trans;
      }
      prevRedDom[p] = redDom;
      prevRedSat[p] = isSat;
    }
    const meanY = sumY / pixelCount;
    if (meanY < minMeanY) minMeanY = meanY;
    if (meanY > maxMeanY) maxMeanY = meanY;
  }

  const swingY = maxY - minY;
  const meanSwing = maxMeanY - minMeanY;
  const concerns: string[] = [];
  if (swingY > maxLuminanceSwing) {
    concerns.push(
      `Per-pixel relative luminance swings by ${swingY.toFixed(4)}, above ${maxLuminanceSwing.toFixed(4)}.`,
    );
  }
  if (maxRed >= SATURATED_RED_RATIO_LIMIT) {
    concerns.push(
      `Linear red ratio reaches ${maxRed.toFixed(3)}, meeting or exceeding ${SATURATED_RED_RATIO_LIMIT.toFixed(2)}.`,
    );
  }
  if (maxRedTrans > SATURATED_RED_DELTA_LIMIT) {
    concerns.push(
      `Saturated-red transition reaches ${maxRedTrans.toFixed(1)}, exceeding ${SATURATED_RED_DELTA_LIMIT.toFixed(1)}.`,
    );
  }

  return {
    passes: concerns.length === 0,
    minLuminance: minY,
    maxLuminance: maxY,
    maxLuminanceSwing: swingY,
    maxFrameMeanSwing: meanSwing,
    maxRedRatio: maxRed,
    maxRedTransition: maxRedTrans,
    concerns,
  };
}
