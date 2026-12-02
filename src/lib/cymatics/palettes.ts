// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Brettel/Viénot dichromatic colour-vision isoluminant LUTs (Python parity).

import {
  ISOLUMINANT_TARGET_Y,
  MAX_ISOLUMINANT_DELTA_Y,
  MAX_SAFE_RED_RATIO,
  linearToSrgbChannel,
  projectIsoluminantLinear,
  relativeLuminanceBt709,
  saturatedRedRatio,
  srgbToLinearChannel,
  type LinearRgb,
  type SrgbU8,
} from "./quadrature-field";

/** Supported dichromatic colour-vision deficiency profiles. */
export type CvdDeficiency = "protanopia" | "deuteranopia" | "tritanopia";

/** Ordered list of supported dichromatic colour-vision deficiency profiles. */
export const CVD_DEFICIENCIES: readonly CvdDeficiency[] = [
  "protanopia",
  "deuteranopia",
  "tritanopia",
];

/** Minimum CIELAB ΔE76 separation required between CVD-simulated isoluminant endpoints. */
export const CVD_MIN_ENDPOINT_DELTA_E = 25.0;

/**
 * Raw 8-bit sRGB opponent stops matching `CVD_RAW_PALETTE_STOPS` in
 * `fluctara.visualization.isoluminant` before analytical projection onto
 * `Y == 0.18` and `rho_red <= 0.72`.
 */
export const CVD_RAW_PALETTE_STOPS: Record<CvdDeficiency, ReadonlyArray<SrgbU8>> = {
  protanopia: [
    [18, 62, 195],
    [118, 124, 132],
    [205, 165, 24],
  ],
  deuteranopia: [
    [24, 58, 200],
    [116, 122, 134],
    [212, 152, 28],
  ],
  tritanopia: [
    [12, 148, 156],
    [122, 122, 124],
    [190, 88, 116],
  ],
};

/** Combined Brettel/Viénot CVD perceptual-contrast and ITU-R BT.1702-3 verdict. */
export interface CvdPaletteScreening {
  /** Whether both CVD perceptual contrast and ITU-R BT.1702-3 invariants held. */
  readonly passes: boolean;
  /** Target colour-vision deficiency profile screened against. */
  readonly deficiency: CvdDeficiency;
  /** CIELAB ΔE76 separation between simulated first and last LUT stops. */
  readonly endpointDeltaE: number;
  /** Smallest CIELAB ΔE76 distance from the simulated midpoint to either endpoint. */
  readonly midpointMinDeltaE: number;
  /** Maximum Rec.709 relative luminance excursion across all 256 8-bit LUT entries. */
  readonly maxLuminanceSwing: number;
  /** Largest linear saturated-red ratio `R / (R + G + B)` across all LUT entries. */
  readonly maxRedRatio: number;
  /** Human-readable violation reasons when `passes` is `false`. */
  readonly concerns: readonly string[];
}

type Mat3 = readonly [
  readonly [number, number, number],
  readonly [number, number, number],
  readonly [number, number, number],
];

const SRGB_TO_XYZ: Mat3 = [
  [0.4124564, 0.3575761, 0.1804375],
  [0.2126729, 0.7151522, 0.072175],
  [0.0193339, 0.119192, 0.9503041],
];

const D65_XYZ: readonly [number, number, number] = [
  SRGB_TO_XYZ[0][0] + SRGB_TO_XYZ[0][1] + SRGB_TO_XYZ[0][2],
  SRGB_TO_XYZ[1][0] + SRGB_TO_XYZ[1][1] + SRGB_TO_XYZ[1][2],
  SRGB_TO_XYZ[2][0] + SRGB_TO_XYZ[2][1] + SRGB_TO_XYZ[2][2],
];

const XYZ_TO_HPE_LMS: Mat3 = [
  [0.4002, 0.7076, -0.0808],
  [-0.2263, 1.1653, 0.0457],
  [0.0, 0.0, 0.9182],
];

function mulMat3(a: Mat3, b: Mat3): Mat3 {
  const row = (r: number): readonly [number, number, number] => [
    a[r][0] * b[0][0] + a[r][1] * b[1][0] + a[r][2] * b[2][0],
    a[r][0] * b[0][1] + a[r][1] * b[1][1] + a[r][2] * b[2][1],
    a[r][0] * b[0][2] + a[r][1] * b[1][2] + a[r][2] * b[2][2],
  ];
  return [row(0), row(1), row(2)];
}

function mulMat3Vec(m: Mat3, [x, y, z]: readonly [number, number, number]): [number, number, number] {
  return [
    m[0][0] * x + m[0][1] * y + m[0][2] * z,
    m[1][0] * x + m[1][1] * y + m[1][2] * z,
    m[2][0] * x + m[2][1] * y + m[2][2] * z,
  ];
}

function invertMat3(m: Mat3): Mat3 {
  const [[a, b, c], [d, e, f], [g, h, i]] = m;
  const c00 = e * i - f * h;
  const c01 = -(d * i - f * g);
  const c02 = d * h - e * g;
  const c10 = -(b * i - c * h);
  const c11 = a * i - c * g;
  const c12 = -(a * h - b * g);
  const c20 = b * f - c * e;
  const c21 = -(a * f - c * d);
  const c22 = a * e - b * d;
  const det = a * c00 + b * c01 + c * c02;
  return [
    [c00 / det, c10 / det, c20 / det],
    [c01 / det, c11 / det, c21 / det],
    [c02 / det, c12 / det, c22 / det],
  ];
}

interface BrettelModel {
  readonly srgbToLms: Mat3;
  readonly lmsToSrgb: Mat3;
  readonly protanA: number;
  readonly protanB: number;
  readonly deutanA: number;
  readonly deutanB: number;
  readonly tritanRedA: number;
  readonly tritanRedB: number;
  readonly tritanCyanA: number;
  readonly tritanCyanB: number;
}

let cachedBrettel: BrettelModel | null = null;

function getBrettelModel(): BrettelModel {
  if (cachedBrettel) return cachedBrettel;
  const rawSrgbToLms = mulMat3(XYZ_TO_HPE_LMS, SRGB_TO_XYZ);
  const srgbToLms: Mat3 = [0, 1, 2].map((r) => {
    const w = rawSrgbToLms[r][0] + rawSrgbToLms[r][1] + rawSrgbToLms[r][2];
    return [rawSrgbToLms[r][0] / w, rawSrgbToLms[r][1] / w, rawSrgbToLms[r][2] / w] as const;
  }) as unknown as Mat3;
  const lmsToSrgb = invertMat3(srgbToLms);
  const blueLms = mulMat3Vec(srgbToLms, [0, 0, 1]);
  const redLms = mulMat3Vec(srgbToLms, [1, 0, 0]);
  const cyanLms = mulMat3Vec(srgbToLms, [0, 1, 1]);
  const protanA = (blueLms[0] - blueLms[2]) / (blueLms[1] - blueLms[2]);
  const deutanA = (blueLms[1] - blueLms[2]) / (blueLms[0] - blueLms[2]);
  const tritanRedA = (redLms[2] - redLms[1]) / (redLms[0] - redLms[1]);
  const tritanCyanA = (cyanLms[2] - cyanLms[1]) / (cyanLms[0] - cyanLms[1]);
  cachedBrettel = {
    srgbToLms,
    lmsToSrgb,
    protanA,
    protanB: 1 - protanA,
    deutanA,
    deutanB: 1 - deutanA,
    tritanRedA,
    tritanRedB: 1 - tritanRedA,
    tritanCyanA,
    tritanCyanB: 1 - tritanCyanA,
  };
  return cachedBrettel;
}

/**
 * Simulate dichromatic colour vision in linear-light sRGB using the exact
 * Viénot, Brettel & Mollon (1999) / Brettel, Viénot & Mollon (1997) LMS projections.
 */
export function simulateCvdLinearRgb(
  linearRgb: LinearRgb,
  deficiency: CvdDeficiency,
): LinearRgb {
  const bm = getBrettelModel();
  const [l, m, s] = mulMat3Vec(bm.srgbToLms, linearRgb);
  let simLms: [number, number, number];
  switch (deficiency) {
    case "protanopia":
      simLms = [bm.protanA * m + bm.protanB * s, m, s];
      break;
    case "deuteranopia":
      simLms = [l, bm.deutanA * l + bm.deutanB * s, s];
      break;
    case "tritanopia":
      simLms = [
        l,
        m,
        l > m ? bm.tritanRedA * l + bm.tritanRedB * m : bm.tritanCyanA * l + bm.tritanCyanB * m,
      ];
      break;
  }
  const [r, g, b] = mulMat3Vec(bm.lmsToSrgb, simLms);
  return [
    Math.min(1, Math.max(0, r)),
    Math.min(1, Math.max(0, g)),
    Math.min(1, Math.max(0, b)),
  ];
}

function labF(t: number): number {
  const delta = 6 / 29;
  const deltaCubed = delta * delta * delta;
  return t > deltaCubed ? Math.cbrt(t) : t / (3 * delta * delta) + 4 / 29;
}

/** Convert a linear-light RGB triple in `[0, 1]^3` to CIE L*a*b* (D65 reference white). */
export function linearRgbToCielab(linearRgb: LinearRgb): readonly [number, number, number] {
  const [x, y, z] = mulMat3Vec(SRGB_TO_XYZ, linearRgb);
  const fx = labF(x / D65_XYZ[0]);
  const fy = labF(y / D65_XYZ[1]);
  const fz = labF(z / D65_XYZ[2]);
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}

/** Compute CIELAB ΔE76 Euclidean perceptual distance between two linear-light RGB colours. */
export function cielabDeltaE76(a: LinearRgb, b: LinearRgb): number {
  const labA = linearRgbToCielab(a);
  const labB = linearRgbToCielab(b);
  return Math.hypot(labA[0] - labB[0], labA[1] - labB[1], labA[2] - labB[2]);
}

/** Return the three linear-light isoluminant stops designed for `deficiency`. */
export function cvdIsoluminantPaletteLinear(
  deficiency: CvdDeficiency,
  targetY = ISOLUMINANT_TARGET_Y,
  maxRedRatio = MAX_SAFE_RED_RATIO,
): ReadonlyArray<LinearRgb> {
  return CVD_RAW_PALETTE_STOPS[deficiency].map(([r, g, b]) =>
    projectIsoluminantLinear([r / 255, g / 255, b / 255], targetY, maxRedRatio),
  );
}

/** Build an 8-bit RGBA isoluminant lookup table for `deficiency`, matching Python `cvd_isoluminant_lut_u8`. */
export function buildCvdIsoluminantLutRgba(
  deficiency: CvdDeficiency,
  lutSize = 256,
  targetY = ISOLUMINANT_TARGET_Y,
  maxRedRatio = MAX_SAFE_RED_RATIO,
): Uint8Array<ArrayBuffer> {
  if (!Number.isInteger(lutSize) || lutSize < 2 || lutSize > 4096) {
    throw new RangeError("lutSize must be an integer in 2..=4096");
  }
  const stops = cvdIsoluminantPaletteLinear(deficiency, targetY, maxRedRatio);
  const out = new Uint8Array(lutSize * 4);
  const lastIdx = stops.length - 1;
  for (let i = 0; i < lutSize; i++) {
    const t = i / (lutSize - 1);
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

/** Screen linear-light stops for CVD simulated ΔE76 legibility and ITU-R BT.1702-3 bounds. */
export function screenCvdPaletteIsoluminant(
  stopsLinear: ReadonlyArray<LinearRgb>,
  deficiency: CvdDeficiency,
  options: {
    minEndpointDeltaE?: number;
    maxLuminanceSwing?: number;
    maxRedRatio?: number;
  } = {},
): CvdPaletteScreening {
  if (stopsLinear.length < 2) {
    throw new RangeError("stopsLinear must contain at least two linear-light stops");
  }
  const minEndpointDeltaE = options.minEndpointDeltaE ?? CVD_MIN_ENDPOINT_DELTA_E;
  const maxLuminanceSwing = options.maxLuminanceSwing ?? MAX_ISOLUMINANT_DELTA_Y;
  const maxRedRatio = options.maxRedRatio ?? MAX_SAFE_RED_RATIO;

  const lutLinear: LinearRgb[] = [];
  const lastIdx = stopsLinear.length - 1;
  let minY = Number.POSITIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  let peakRed = 0;

  for (let i = 0; i < 256; i++) {
    const t = i / 255;
    const scaled = t * lastIdx;
    const lo = Math.min(lastIdx - 1, Math.floor(scaled));
    const frac = scaled - lo;
    const s0 = stopsLinear[lo];
    const s1 = stopsLinear[lo + 1];
    const rl = s0[0] + (s1[0] - s0[0]) * frac;
    const gl = s0[1] + (s1[1] - s0[1]) * frac;
    const bl = s0[2] + (s1[2] - s0[2]) * frac;
    const quantised: LinearRgb = [
      srgbToLinearChannel(Math.round(linearToSrgbChannel(rl) * 255) / 255),
      srgbToLinearChannel(Math.round(linearToSrgbChannel(gl) * 255) / 255),
      srgbToLinearChannel(Math.round(linearToSrgbChannel(bl) * 255) / 255),
    ];
    lutLinear.push(quantised);
    const y = relativeLuminanceBt709(quantised);
    const rho = saturatedRedRatio(quantised);
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
    if (rho > peakRed) peakRed = rho;
  }

  const swingY = maxY - minY;
  const simStart = simulateCvdLinearRgb(lutLinear[0], deficiency);
  const simMid = simulateCvdLinearRgb(lutLinear[128], deficiency);
  const simEnd = simulateCvdLinearRgb(lutLinear[255], deficiency);
  const endpointDeltaE = cielabDeltaE76(simStart, simEnd);
  const midpointMinDeltaE = Math.min(
    cielabDeltaE76(simStart, simMid),
    cielabDeltaE76(simMid, simEnd),
  );

  const concerns: string[] = [];
  if (swingY > maxLuminanceSwing) {
    concerns.push(
      `Palette luminance swings by ${swingY.toFixed(4)}, exceeding ${maxLuminanceSwing.toFixed(4)}.`,
    );
  }
  if (peakRed > maxRedRatio + 1e-6) {
    concerns.push(
      `Palette linear red ratio reaches ${peakRed.toFixed(3)}, exceeding ${maxRedRatio.toFixed(2)}.`,
    );
  }
  if (endpointDeltaE < minEndpointDeltaE) {
    concerns.push(
      `Simulated ${deficiency} endpoint contrast ΔE=${endpointDeltaE.toFixed(1)} is below ${minEndpointDeltaE.toFixed(1)}.`,
    );
  }
  if (midpointMinDeltaE < minEndpointDeltaE * 0.35) {
    concerns.push(
      `Simulated ${deficiency} midpoint contrast ΔE=${midpointMinDeltaE.toFixed(1)} collapses towards an endpoint.`,
    );
  }

  return {
    passes: concerns.length === 0,
    deficiency,
    endpointDeltaE,
    midpointMinDeltaE,
    maxLuminanceSwing: swingY,
    maxRedRatio: peakRed,
    concerns,
  };
}

/** Read the active colour-vision deficiency mode from a document root, or null when unset/`"none"`. */
export function readDocumentCvdPalette(
  doc: Pick<Document, "documentElement"> | undefined =
    typeof document !== "undefined" ? document : undefined,
): CvdDeficiency | null {
  const mode = doc?.documentElement?.dataset.cvdPalette;
  return mode === "protanopia" || mode === "deuteranopia" || mode === "tritanopia" ? mode : null;
}
