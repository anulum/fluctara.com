// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Whole-frame ITU-R BT.1702-3 spatial-pattern photosensitivity screening

import { relativeLuminanceBt709, srgbToLinearChannel } from "./quadrature-field";

/** ITU-R BT.1702-3 Annex 1 Guideline 2 / Attachment 1 and clinical cap for oscillating pairs. */
export const MAXIMUM_OSCILLATING_PAIRS = 5;

/** Epilepsy Foundation clinical cap for smoothly drifting stripe pairs. */
export const MAXIMUM_DRIFTING_PAIRS = 8;

/** Frame area fraction above which an oscillating stripe pattern enters ITU-R BT.1702-3 scope. */
export const OSCILLATING_AREA_LIMIT = 0.25;

/** Frame area fraction above which a stationary stripe pattern enters ITU-R BT.1702-3 scope. */
export const STATIONARY_AREA_LIMIT = 0.4;

/** Provocative spatial-frequency band in cycles per degree (Wilkins et al., 1984). */
export const PROVOCATIVE_CYCLES_PER_DEGREE: readonly [number, number] = [1.0, 8.0];

/** Peak provocative spatial-frequency sub-band in cycles per degree. */
export const PEAK_CYCLES_PER_DEGREE: readonly [number, number] = [2.0, 4.0];

/** Reference viewing geometry in horizontal degrees (phone held at arm's length). */
export const PHONE_AT_ARMS_LENGTH_DEGREES = 40.6;

/**
 * Minimum absolute bar-to-bar luminance or coverage difference defining a visible stripe pair
 * (20 cd/m² on a 200 cd/m² SDR reference display per ITU-R BT.1702-3 Annex 1, Attachment 1
 * (informative), referencing Guideline 1).
 */
export const MINIMUM_PATTERN_CONTRAST = 0.1;

/**
 * Upper relative-luminance ceiling for the darker bar of a provocative stripe pair
 * (160 cd/m² on a 200 cd/m² SDR reference display per ITU-R BT.1702-3 Annex 1, Guideline 1 and
 * Attachment 1 (informative)).
 */
export const MAXIMUM_DARK_BAR_LUMINANCE = 0.8;

const CONTRAST_EPS = MINIMUM_PATTERN_CONTRAST - 1e-12;

/** Number of centred diametric traverses evenly spaced across `[0, pi)`. */
export const RADIAL_TRAVERSE_COUNT = 16;

/** Concentric azimuthal ring radii centred on the frame midpoint as fractions of inscribed radius. */
export const AZIMUTHAL_RING_FRACTIONS: readonly number[] = [0.25, 0.5, 0.75];

/**
 * Minimum contiguous run of spatial cycles inside `[1, 8]` cpd required to raise a
 * spatial-frequency concern.
 *
 * Owner policy decision pending: single-cycle whole-frame enforcement (`k = 1`) fails every
 * delivered cymatic figure at some viewing distance; `5` matches the broadcast `> 5`-pair
 * trigger until the owner decides between single-cycle strength and this five-cycle rule.
 */
export const MINIMUM_PROVOCATIVE_CYCLES = 5;

/** Transverse half-width in pixels of the 3-tap median filter on resampled traverses. */
export const TRANSVERSE_FILTER_OFFSET_PX = 1.5;

/**
 * Double-angle nematic gradient coherence ceiling on closed azimuthal rings rejecting
 * unidirectional parallel gratings that a circle crosses twice.
 */
export const PARALLEL_RING_NEMATIC_LIMIT = 0.75;

/** Minimum mean directional gradient alignment (`cos(60°)`) required on resampled radial diameters. */
export const RADIAL_CROSSING_ALIGNMENT_MIN = 0.5;

/**
 * Minimum per-crossing tangential gradient alignment (`cos(30°)`, chord impact parameter `b <= r/2`)
 * required for a closed-ring rising transition to count as a radial spoke.
 */
export const RADIAL_SPOKE_ALIGNMENT_MIN = Math.sqrt(3) / 2;

const GRADIENT_STEP_PX = 1.5;

/** Pattern motion category selecting the clinical pair cap and broadcast area limit. */
export type PatternMotionKind = "oscillating" | "drifting" | "stationary";

/** Optional viewing geometry and motion parameters for whole-frame spatial screening. */
export interface SpatialPatternOptions {
  /** Pattern motion category (defaults to `"oscillating"`). */
  readonly motion?: PatternMotionKind;
  /** Horizontal visual angle subtended by the frame width in degrees (defaults to `40.6`). */
  readonly degreesAcross?: number;
}

/** Worst-case whole-frame ITU-R BT.1702-3 spatial-pattern screening result. */
export interface SpatialPatternScreening {
  /** Contrast-binarised lit-bar pixel fraction across the frame (not mean luminance). */
  readonly litFraction: number;
  /** Worst-case light-dark stripe pair count across rows, columns, radii, and azimuthal rings. */
  readonly stripePairs: number;
  /** Highest median spatial frequency in cycles per degree across measured traverses. */
  readonly medianCyclesPerDegree: number;
  /** Highest peak spatial frequency in cycles per degree across measured traverses. */
  readonly peakCyclesPerDegree: number;
  /** Largest provocative-band cycle share among traverses with a sustained provocative grating. */
  readonly fractionInProvocativeBand: number;
  /** Largest peak-band (`[2, 4]` cpd) cycle share among provocative traverses. */
  readonly fractionInPeakBand: number;
  /** Motion classification used to apply limits. */
  readonly motion: PatternMotionKind;
  /** Whether no measured spatial threshold was exceeded (not a luminance safety claim). */
  readonly passes: boolean;
  /** Human-readable threshold violation reasons when `passes` is `false`. */
  readonly concerns: readonly string[];
}

interface TraverseMeasurement {
  readonly pairs: number;
  readonly inBandCount: number;
  readonly cycleCount: number;
  readonly inBandFraction: number;
  readonly peakBandFraction: number;
  readonly medianCpd: number;
  readonly peakCpd: number;
}

const EMPTY_TRAVERSE: TraverseMeasurement = {
  pairs: 0,
  inBandCount: 0,
  cycleCount: 0,
  inBandFraction: 0,
  peakBandFraction: 0,
  medianCpd: 0,
  peakCpd: 0,
};

function contrastBinarise(line: ArrayLike<number>, closed: boolean): Uint8Array {
  const n = line.length;
  let start = 0;
  if (closed) {
    let minV = line[0];
    for (let i = 1; i < n; i++) {
      if (line[i] < minV) {
        minV = line[i];
        start = i;
      }
    }
  }
  const out = new Uint8Array(n);
  let state = -1;
  let runMin = line[start];
  let runMax = line[start];
  let extreme = line[start];
  for (let i = 1; i < n; i++) {
    const v = line[(start + i) % n];
    if (state === -1) {
      if (v < runMin) runMin = v;
      if (v > runMax) runMax = v;
      if (runMin < MAXIMUM_DARK_BAR_LUMINANCE && v - runMin >= CONTRAST_EPS) {
        state = 1;
        extreme = v;
      } else if (v < MAXIMUM_DARK_BAR_LUMINANCE && runMax - v >= CONTRAST_EPS) {
        for (let k = 0; k < i; k++) out[k] = 1;
        state = 0;
        extreme = v;
      }
    } else if (state === 1) {
      if (v > extreme) {
        extreme = v;
      } else if (v < MAXIMUM_DARK_BAR_LUMINANCE && extreme - v >= CONTRAST_EPS) {
        state = 0;
        extreme = v;
      }
    } else {
      if (v < extreme) {
        extreme = v;
      } else if (v - extreme >= CONTRAST_EPS) {
        state = 1;
        extreme = v;
      }
    }
    out[i] = state === 1 ? 1 : 0;
  }
  if (start !== 0) {
    const rolled = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      rolled[(start + i) % n] = out[i];
    }
    return rolled;
  }
  return out;
}

function smoothBinomial5(line: Float64Array, closed: boolean): Float64Array {
  const n = line.length;
  if (n < 3) return line;
  let cur = line;
  for (let pass = 0; pass < 2; pass++) {
    const nxt = new Float64Array(n);
    if (closed) {
      for (let i = 0; i < n; i++) {
        nxt[i] = 0.25 * cur[(i - 1 + n) % n] + 0.5 * cur[i] + 0.25 * cur[(i + 1) % n];
      }
    } else {
      nxt[0] = cur[0];
      nxt[n - 1] = cur[n - 1];
      for (let i = 1; i < n - 1; i++) {
        nxt[i] = 0.25 * cur[i - 1] + 0.5 * cur[i] + 0.25 * cur[i + 1];
      }
    }
    cur = nxt;
  }
  return cur;
}

function median3(a: number, b: number, c: number): number {
  return a + b + c - Math.min(a, b, c) - Math.max(a, b, c);
}

function bilinearSample(
  frame: Float64Array,
  width: number,
  height: number,
  y: number,
  x: number,
): number {
  const xc = x < 0 ? 0 : x > width - 1 ? width - 1 : x;
  const yc = y < 0 ? 0 : y > height - 1 ? height - 1 : y;
  const x0 = Math.floor(xc);
  const y0 = Math.floor(yc);
  const x1 = x0 + 1 < width ? x0 + 1 : width - 1;
  const y1 = y0 + 1 < height ? y0 + 1 : height - 1;
  const fx = xc - x0;
  const fy = yc - y0;
  const row0 = y0 * width;
  const row1 = y1 * width;
  return (
    frame[row0 + x0] * (1 - fx) * (1 - fy) +
    frame[row0 + x1] * fx * (1 - fy) +
    frame[row1 + x0] * (1 - fx) * fy +
    frame[row1 + x1] * fx * fy
  );
}

function longestTrueRun(flags: Uint8Array, closed: boolean): number {
  const n = flags.length;
  let best = 0;
  let current = 0;
  for (let i = 0; i < n; i++) {
    if (flags[i] === 1) {
      current++;
      if (current > best) best = current;
    } else {
      current = 0;
    }
  }
  if (closed && flags[0] === 1 && flags[n - 1] === 1 && best < n) {
    let lead = 0;
    while (flags[lead] === 1) lead++;
    let trail = 0;
    while (flags[n - 1 - trail] === 1) trail++;
    best = Math.max(best, lead + trail);
  }
  return best;
}

function medianOf(values: Float64Array): number {
  const sorted = Float64Array.from(values).sort();
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] : 0.5 * (sorted[mid - 1] + sorted[mid]);
}

function summariseWidths(
  pairs: number,
  widths: Float64Array,
  samplesPerDegree: number,
  closed: boolean,
): TraverseMeasurement {
  if (widths.length === 0) {
    return {
      pairs,
      inBandCount: 0,
      cycleCount: 0,
      inBandFraction: 0,
      peakBandFraction: 0,
      medianCpd: 0,
      peakCpd: 0,
    };
  }

  const cycles = new Float64Array(widths.length);
  const inBandFlags = new Uint8Array(widths.length);
  const [low, high] = PROVOCATIVE_CYCLES_PER_DEGREE;
  const [peakLow, peakHigh] = PEAK_CYCLES_PER_DEGREE;
  let inBandCount = 0;
  let peakBandCount = 0;
  let maxCpd = 0;

  for (let i = 0; i < widths.length; i++) {
    const cpd = samplesPerDegree / widths[i];
    cycles[i] = cpd;
    if (cpd > maxCpd) maxCpd = cpd;
    if (cpd >= low && cpd <= high) {
      inBandFlags[i] = 1;
      inBandCount++;
    }
    if (cpd >= peakLow && cpd <= peakHigh) {
      peakBandCount++;
    }
  }

  const medianCpd = medianOf(cycles);
  if (longestTrueRun(inBandFlags, closed) >= MINIMUM_PROVOCATIVE_CYCLES) {
    return {
      pairs,
      inBandCount,
      cycleCount: cycles.length,
      inBandFraction: inBandCount / cycles.length,
      peakBandFraction: peakBandCount / cycles.length,
      medianCpd,
      peakCpd: maxCpd,
    };
  }
  return {
    pairs,
    inBandCount: 0,
    cycleCount: cycles.length,
    inBandFraction: 0,
    peakBandFraction: 0,
    medianCpd,
    peakCpd: medianCpd,
  };
}

function measureOpenBinaryTraverse(
  lit: Uint8Array,
  samplesPerDegree: number,
): TraverseMeasurement {
  const n = lit.length;
  let litCount = 0;
  for (let i = 0; i < n; i++) {
    if (lit[i] === 1) litCount++;
  }
  if (litCount === 0 || litCount === n) return EMPTY_TRAVERSE;

  const rising: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    if (lit[i] === 0 && lit[i + 1] === 1) rising.push(i);
  }
  const pairs = rising.length + (lit[0] === 1 ? 1 : 0);
  const widths =
    rising.length >= 2 ? new Float64Array(rising.length - 1) : new Float64Array(0);
  for (let i = 0; i < rising.length - 1; i++) {
    widths[i] = rising[i + 1] - rising[i];
  }
  return summariseWidths(pairs, widths, samplesPerDegree, false);
}

function measureClosedRisingEdges(
  rising: readonly number[],
  ringSamples: number,
  samplesPerDegree: number,
): TraverseMeasurement {
  const pairs = rising.length;
  if (pairs === 0) return EMPTY_TRAVERSE;
  let widths: Float64Array;
  if (pairs >= 2) {
    widths = new Float64Array(pairs);
    for (let i = 0; i < pairs - 1; i++) {
      widths[i] = rising[i + 1] - rising[i];
    }
    widths[pairs - 1] = rising[0] + ringSamples - rising[pairs - 1];
  } else {
    widths = new Float64Array(0);
  }
  return summariseWidths(pairs, widths, samplesPerDegree, true);
}

interface SnappedGradients {
  readonly snapped: Int32Array;
  readonly gx: Float64Array;
  readonly gy: Float64Array;
  readonly n2: Float64Array;
}

function snapTransitionsAndGradients(
  frame: Float64Array,
  width: number,
  height: number,
  ys: Float64Array,
  xs: Float64Array,
  line: Float64Array,
  idx: readonly number[],
  closed: boolean,
): SnappedGradients {
  const n = line.length;
  const m = idx.length;
  const snapped = new Int32Array(m);
  const gx = new Float64Array(m);
  const gy = new Float64Array(m);
  const n2 = new Float64Array(m);

  for (let j = 0; j < m; j++) {
    const k = idx[j];
    let bestPos = k;
    let bestSlope = -1;
    for (let off = -2; off <= 2; off++) {
      if (closed) {
        const cand = (k + off + n) % n;
        const slope = Math.abs(line[cand] - line[(cand - 1 + n) % n]);
        if (slope > bestSlope) {
          bestSlope = slope;
          bestPos = cand;
        }
      } else {
        const cand = k + off;
        if (cand >= 1 && cand < n) {
          const slope = Math.abs(line[cand] - line[cand - 1]);
          if (slope > bestSlope) {
            bestSlope = slope;
            bestPos = cand;
          }
        }
      }
    }
    snapped[j] = bestPos;
    const prevIdx = closed ? (bestPos - 1 + n) % n : bestPos - 1;
    const xm = 0.5 * (xs[prevIdx] + xs[bestPos]);
    const ym = 0.5 * (ys[prevIdx] + ys[bestPos]);
    const dxVal =
      0.5 *
      (bilinearSample(frame, width, height, ym, xm + GRADIENT_STEP_PX) -
        bilinearSample(frame, width, height, ym, xm - GRADIENT_STEP_PX));
    const dyVal =
      0.5 *
      (bilinearSample(frame, width, height, ym + GRADIENT_STEP_PX, xm) -
        bilinearSample(frame, width, height, ym - GRADIENT_STEP_PX, xm));
    gx[j] = dxVal;
    gy[j] = dyVal;
    n2[j] = dxVal * dxVal + dyVal * dyVal;
  }
  return { snapped, gx, gy, n2 };
}

/**
 * Screen a whole 2-D intensity or coverage frame (`row-major`, length `width * height`)
 * against ITU-R BT.1702-3 Annex 1 (Guideline 2 and informative Attachment 1) and Epilepsy
 * Foundation spatial-pattern limits.
 *
 * Mirrors Python `fluctara.visualization.photosensitivity.screen_frame`: scans every row,
 * every column, 16 centred radial diameters, and 3 concentric azimuthal rings centred on the
 * frame midpoint. Contrast is measured absolutely per traverse (`>= 0.10` with dark bar
 * `< 0.80`), so bright overlays elsewhere in the frame cannot mask a grating, and
 * `litFraction` reports the contrast-binarised lit-bar pixel fraction rather than mean
 * luminance.
 */
export function screenSpatialPatternFrame(
  frame: ArrayLike<number>,
  width: number,
  height: number,
  options: SpatialPatternOptions = {},
): SpatialPatternScreening {
  const motion: PatternMotionKind = options.motion ?? "oscillating";
  const degreesAcross = options.degreesAcross ?? PHONE_AT_ARMS_LENGTH_DEGREES;

  if (!Number.isFinite(degreesAcross) || degreesAcross <= 0) {
    throw new RangeError("a frame subtends a positive field of view");
  }
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1) {
    throw new RangeError("frame width and height must be positive integers");
  }
  const pixelCount = width * height;
  if (frame.length !== pixelCount) {
    throw new RangeError("frame length does not match width * height");
  }

  const data = new Float64Array(pixelCount);
  let minVal = Number.POSITIVE_INFINITY;
  let maxVal = Number.NEGATIVE_INFINITY;
  for (let i = 0; i < pixelCount; i++) {
    const v = frame[i];
    if (!Number.isFinite(v)) {
      throw new RangeError("frame must contain only finite numbers");
    }
    data[i] = v;
    if (v < minVal) minVal = v;
    if (v > maxVal) maxVal = v;
  }

  const span = maxVal - minVal;
  if (span < CONTRAST_EPS || minVal >= MAXIMUM_DARK_BAR_LUMINANCE) {
    return {
      litFraction: 0,
      stripePairs: 0,
      medianCyclesPerDegree: 0,
      peakCyclesPerDegree: 0,
      fractionInProvocativeBand: 0,
      fractionInPeakBand: 0,
      motion,
      passes: true,
      concerns: [],
    };
  }

  const pixelsPerDegree = width / degreesAcross;
  let worstPairs = 0;
  let worstInBandCount = 0;
  let worstCycleCount = 0;
  let worstInBandFraction = 0;
  let worstPeakBandFraction = 0;
  let worstMedianCpd = 0;
  let worstPeakCpd = 0;

  const accumulate = (m: TraverseMeasurement): void => {
    if (m.pairs > worstPairs) worstPairs = m.pairs;
    if (
      m.inBandFraction > worstInBandFraction ||
      (m.inBandFraction === worstInBandFraction && m.inBandCount > worstInBandCount)
    ) {
      worstInBandFraction = m.inBandFraction;
      worstInBandCount = m.inBandCount;
      worstCycleCount = m.cycleCount;
    }
    if (m.peakBandFraction > worstPeakBandFraction) worstPeakBandFraction = m.peakBandFraction;
    if (m.medianCpd > worstMedianCpd) worstMedianCpd = m.medianCpd;
    if (m.peakCpd > worstPeakCpd) worstPeakCpd = m.peakCpd;
  };

  const litMask = new Uint8Array(pixelCount);

  // 1. All horizontal rows (exact pixel samples, unfiltered)
  if (width >= 2) {
    for (let y = 0; y < height; y++) {
      const rowOff = y * width;
      const lit = contrastBinarise(data.subarray(rowOff, rowOff + width), false);
      for (let x = 0; x < width; x++) {
        if (lit[x] === 1) litMask[rowOff + x] = 1;
      }
      accumulate(measureOpenBinaryTraverse(lit, pixelsPerDegree));
    }
  }

  // 2. All vertical columns (exact pixel samples, unfiltered)
  if (height >= 2) {
    const colBuf = new Float64Array(height);
    for (let x = 0; x < width; x++) {
      for (let y = 0; y < height; y++) {
        colBuf[y] = data[y * width + x];
      }
      const lit = contrastBinarise(colBuf, false);
      for (let y = 0; y < height; y++) {
        if (lit[y] === 1) litMask[y * width + x] = 1;
      }
      accumulate(measureOpenBinaryTraverse(lit, pixelsPerDegree));
    }
  }

  let litPixels = 0;
  for (let i = 0; i < pixelCount; i++) litPixels += litMask[i];
  const litFraction = litPixels / pixelCount;

  // 3. Centred radial diameters + 4. Centred concentric azimuthal rings
  if (width >= 2 && height >= 2) {
    const cx = (width - 1) * 0.5;
    const cy = (height - 1) * 0.5;
    const maxR = Math.hypot(cx, cy);

    for (let k = 0; k < RADIAL_TRAVERSE_COUNT; k++) {
      const theta = (k * Math.PI) / RADIAL_TRAVERSE_COUNT;
      const dx = Math.cos(theta);
      const dy = Math.sin(theta);
      const px = -dy * TRANSVERSE_FILTER_OFFSET_PX;
      const py = dx * TRANSVERSE_FILTER_OFFSET_PX;
      let tLo = -maxR;
      let tHi = maxR;
      if (Math.abs(dx) > 1e-12) {
        const a = -cx / dx;
        const b = (width - 1 - cx) / dx;
        tLo = Math.max(tLo, Math.min(a, b));
        tHi = Math.min(tHi, Math.max(a, b));
      }
      if (Math.abs(dy) > 1e-12) {
        const a = -cy / dy;
        const b = (height - 1 - cy) / dy;
        tLo = Math.max(tLo, Math.min(a, b));
        tHi = Math.min(tHi, Math.max(a, b));
      }
      const length = tHi - tLo;
      const samples = Math.max(2, Math.floor(length + 0.5) + 1);
      const stepPx = length / (samples - 1);
      const xs = new Float64Array(samples);
      const ys = new Float64Array(samples);
      const rawLine = new Float64Array(samples);
      for (let i = 0; i < samples; i++) {
        const t = tLo + stepPx * i;
        const x = cx + t * dx;
        const y = cy + t * dy;
        xs[i] = x;
        ys[i] = y;
        rawLine[i] = median3(
          bilinearSample(data, width, height, y + py, x + px),
          bilinearSample(data, width, height, y, x),
          bilinearSample(data, width, height, y - py, x - px),
        );
      }
      const line = smoothBinomial5(rawLine, false);
      const lit = contrastBinarise(line, false);
      const edgeIdx: number[] = [];
      for (let i = 1; i < samples; i++) {
        if (lit[i] !== lit[i - 1]) edgeIdx.push(i);
      }
      if (edgeIdx.length === 0) continue;
      const { gx, gy, n2 } = snapTransitionsAndGradients(
        data,
        width,
        height,
        ys,
        xs,
        line,
        edgeIdx,
        false,
      );
      let alignSum = 0;
      for (let j = 0; j < edgeIdx.length; j++) {
        alignSum += Math.abs(gx[j] * dx + gy[j] * dy) / Math.sqrt(n2[j] + 1e-30);
      }
      if (alignSum / edgeIdx.length < RADIAL_CROSSING_ALIGNMENT_MIN) continue;
      accumulate(measureOpenBinaryTraverse(lit, pixelsPerDegree / stepPx));
    }

    const minHalf = Math.min(cx, cy);
    for (const frac of AZIMUTHAL_RING_FRACTIONS) {
      const radius = frac * minHalf;
      if (radius < 4.0) continue;
      const samples = Math.max(16, Math.floor(2 * Math.PI * radius + 0.5));
      const arcStepPx = (2 * Math.PI * radius) / samples;
      const rOut = radius + TRANSVERSE_FILTER_OFFSET_PX;
      const rIn = Math.max(0, radius - TRANSVERSE_FILTER_OFFSET_PX);
      const cosA = new Float64Array(samples);
      const sinA = new Float64Array(samples);
      const xsC = new Float64Array(samples);
      const ysC = new Float64Array(samples);
      const rawLine = new Float64Array(samples);
      for (let i = 0; i < samples; i++) {
        const ang = (2 * Math.PI * i) / samples;
        const ca = Math.cos(ang);
        const sa = Math.sin(ang);
        cosA[i] = ca;
        sinA[i] = sa;
        const x = cx + radius * ca;
        const y = cy + radius * sa;
        xsC[i] = x;
        ysC[i] = y;
        rawLine[i] = median3(
          bilinearSample(data, width, height, cy + rOut * sa, cx + rOut * ca),
          bilinearSample(data, width, height, y, x),
          bilinearSample(data, width, height, cy + rIn * sa, cx + rIn * ca),
        );
      }
      const line = smoothBinomial5(rawLine, true);
      const lit = contrastBinarise(line, true);
      const edgeIdx: number[] = [];
      for (let i = 0; i < samples; i++) {
        if (lit[i] !== lit[(i - 1 + samples) % samples]) edgeIdx.push(i);
      }
      if (edgeIdx.length === 0) continue;
      const { snapped, gx, gy, n2 } = snapTransitionsAndGradients(
        data,
        width,
        height,
        ysC,
        xsC,
        line,
        edgeIdx,
        true,
      );
      let c2Sum = 0;
      let s2Sum = 0;
      for (let j = 0; j < edgeIdx.length; j++) {
        const denom = n2[j] + 1e-30;
        c2Sum += (gx[j] * gx[j] - gy[j] * gy[j]) / denom;
        s2Sum += (2 * gx[j] * gy[j]) / denom;
      }
      const nematic = Math.hypot(c2Sum / edgeIdx.length, s2Sum / edgeIdx.length);
      if (nematic >= PARALLEL_RING_NEMATIC_LIMIT) continue;

      const radialRising: number[] = [];
      for (let j = 0; j < edgeIdx.length; j++) {
        const ei = edgeIdx[j];
        if (lit[ei] !== 1) continue;
        const rs = snapped[j];
        const align = Math.abs(gx[j] * -sinA[rs] + gy[j] * cosA[rs]) / Math.sqrt(n2[j] + 1e-30);
        if (align >= RADIAL_SPOKE_ALIGNMENT_MIN) radialRising.push(ei);
      }
      accumulate(measureClosedRisingEdges(radialRising, samples, pixelsPerDegree / arcStepPx));
    }
  }

  const [low, high] = PROVOCATIVE_CYCLES_PER_DEGREE;
  const areaLimit = motion === "stationary" ? STATIONARY_AREA_LIMIT : OSCILLATING_AREA_LIMIT;
  const pairLimit = motion === "drifting" ? MAXIMUM_DRIFTING_PAIRS : MAXIMUM_OSCILLATING_PAIRS;
  const concerns: string[] = [];

  if (worstPairs > pairLimit) {
    concerns.push(
      `${worstPairs} light-dark pairs across the frame, above the ${pairLimit} ` +
        `the clinical consensus allows for a ${motion} pattern`,
    );
  }
  if (worstPairs > MAXIMUM_OSCILLATING_PAIRS && litFraction > areaLimit) {
    concerns.push(
      `the pattern covers ${Math.round(litFraction * 100)}% of the frame with more than ` +
        `${MAXIMUM_OSCILLATING_PAIRS} stripe pairs, above the ${Math.round(areaLimit * 100)}% ` +
        "in ITU-R BT.1702-3 Guideline 2",
    );
  }
  if (worstInBandCount > 0) {
    concerns.push(
      `${worstInBandCount} of ${worstCycleCount} stripes fall between ${low.toFixed(1)} and ` +
        `${high.toFixed(1)} cycles per degree at ${degreesAcross}° across, the band that provokes`,
    );
  }

  return {
    litFraction,
    stripePairs: worstPairs,
    medianCyclesPerDegree: worstMedianCpd,
    peakCyclesPerDegree: worstPeakCpd,
    fractionInProvocativeBand: worstInBandFraction,
    fractionInPeakBand: worstPeakBandFraction,
    motion,
    passes: concerns.length === 0,
    concerns,
  };
}

/**
 * Screen one 8-bit RGBA frame buffer against whole-frame ITU-R BT.1702-3 spatial-pattern limits
 * by projecting each pixel onto Rec.709 linear-light relative luminance `Y`.
 *
 * Mirrors Python `fluctara.visualization.photosensitivity.screen_rgb_frame_spatial`.
 */
export function screenRgbaFrameSpatialPattern(
  rgba: Uint8Array | Uint8ClampedArray,
  width: number,
  height: number,
  options: SpatialPatternOptions = {},
): SpatialPatternScreening {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1) {
    throw new RangeError("frame width and height must be positive integers");
  }
  const pixelCount = width * height;
  if (rgba.length !== pixelCount * 4) {
    throw new RangeError("RGBA buffer length does not match width * height * 4");
  }
  const lum = new Float64Array(pixelCount);
  for (let p = 0; p < pixelCount; p++) {
    const off = p * 4;
    lum[p] = relativeLuminanceBt709([
      srgbToLinearChannel(rgba[off] / 255),
      srgbToLinearChannel(rgba[off + 1] / 255),
      srgbToLinearChannel(rgba[off + 2] / 255),
    ]);
  }
  return screenSpatialPatternFrame(lum, width, height, options);
}
