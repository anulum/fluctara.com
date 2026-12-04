// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — IEC 61672-1 A-weighted cumulative acoustic dose estimation

/** Nominal uncalibrated headphone SPL in dBA corresponding to `0 dBFS` RMS. */
export const DEFAULT_REFERENCE_SPL_DBA = 94;
/** Eight-hour daily reference window in seconds for `LEX,8h` and dose metering. */
export const EIGHT_HOUR_SECONDS = 28_800;
/** Daily safe-listening reference level in dBA over eight hours (`100%` allowance). */
export const DAILY_DOSE_REFERENCE_DBA = 80;

/** Explicit engineering boundary attached to every uncalibrated digital dose readout. */
export const ACOUSTIC_DOSE_AUTHORITY =
  "digital_iec61672_a_weighting_with_nominal_spl_offset_not_calibrated_dosimeter" as const;

/** Four-phase 12-tap polyphase FIR coefficients matching `ebu.rs` for 4x true-peak and 2x A-weighting. */
export const TRUE_PEAK_FIR: readonly (readonly number[])[] = [
  [
    0.001708984375, 0.010986328125, -0.0196533203125, 0.033203125, -0.0594482421875,
    0.1373291015625, 0.97216796875, -0.102294921875, 0.047607421875, -0.026611328125,
    0.014892578125, -0.00830078125,
  ],
  [
    -0.0291748046875, 0.029296875, -0.0517578125, 0.089111328125, -0.16650390625,
    0.465087890625, 0.77978515625, -0.2003173828125, 0.1015625, -0.0582275390625,
    0.0330810546875, -0.0189208984375,
  ],
  [
    -0.0189208984375, 0.0330810546875, -0.0582275390625, 0.1015625, -0.2003173828125,
    0.77978515625, 0.465087890625, -0.16650390625, 0.089111328125, -0.0517578125,
    0.029296875, -0.0291748046875,
  ],
  [
    -0.00830078125, 0.014892578125, -0.026611328125, 0.047607421875, -0.102294921875,
    0.97216796875, 0.1373291015625, -0.0594482421875, 0.033203125, -0.0196533203125,
    0.010986328125, 0.001708984375,
  ],
];

/** Advisory exposure tier derived from cumulative dose and nominal `LAeq`. */
export type DoseStatus = "nominal" | "caution" | "exceeded";

/** Cumulative A-weighted exposure observation matching Rust and Python snapshots. */
export interface AcousticDoseSnapshot {
  /** Sample clock in hertz. */
  sample_rate_hz: number;
  /** Cumulative stereo frames observed so far. */
  frames_processed: number;
  /** Cumulative elapsed programme duration in seconds. */
  elapsed_seconds: number;
  /** Declared nominal SPL in dBA at `0 dBFS` RMS. */
  reference_spl_dba: number;
  /** Cumulative A-weighted digital level in dBFS (`null` for silence). */
  laeq_dbfs: number | null;
  /** Uncalibrated nominal `LAeq,T` estimate in dBA (`null` for silence). */
  estimated_laeq_dba: number | null;
  /** Eight-hour equivalent continuous level `LEX,8h` in dBA (`null` for silence). */
  lex_8h_dba: number | null;
  /** Percentage of the `80 dBA` eight-hour daily reference allowance (`3 dB` exchange). */
  dose_percent_80dba_8h: number;
  /** Advisory status derived from `estimated_laeq_dba` and `dose_percent_80dba_8h`. */
  status: DoseStatus;
  /** Explicit engineering boundary preventing dosimeter-certification misreading. */
  authority: typeof ACOUSTIC_DOSE_AUTHORITY;
}

interface BiquadCoeffs {
  readonly b0: number;
  readonly b1: number;
  readonly b2: number;
  readonly a1: number;
  readonly a2: number;
}

function biquadMagnitudeAt(c: BiquadCoeffs, omegaRad: number): number {
  const c1 = Math.cos(omegaRad);
  const s1 = Math.sin(-omegaRad);
  const c2 = Math.cos(2 * omegaRad);
  const s2 = Math.sin(-2 * omegaRad);
  const nr = c.b0 + c.b1 * c1 + c.b2 * c2;
  const ni = c.b1 * s1 + c.b2 * s2;
  const dr = 1 + c.a1 * c1 + c.a2 * c2;
  const di = c.a1 * s1 + c.a2 * s2;
  return Math.sqrt((nr * nr + ni * ni) / (dr * dr + di * di));
}

function fir2xRmsGainAt1kHz(baseRateHz: number): number {
  const omega = (2 * Math.PI * 1000) / baseRateHz;
  let powerSum = 0;
  for (const phase of [TRUE_PEAK_FIR[0], TRUE_PEAK_FIR[2]]) {
    let re = 0;
    let im = 0;
    for (let tap = 0; tap < phase.length; tap += 1) {
      const angle = -tap * omega;
      re += phase[tap] * Math.cos(angle);
      im += phase[tap] * Math.sin(angle);
    }
    powerSum += re * re + im * im;
  }
  return Math.sqrt(0.5 * powerSum);
}

function designAWeightingSections(
  filterRateHz: number,
  oversampled2x: boolean,
): readonly [BiquadCoeffs, BiquadCoeffs, BiquadCoeffs] {
  const tau = 2 * Math.PI;
  const w1 = tau * 20.598997;
  const w2 = tau * 107.65265;
  const w3 = tau * 737.86223;
  const w4 = tau * 12194.217;
  const c = 2 * filterRateHz;

  const d1 = (c + w1) * (c + w1);
  const s1Raw: BiquadCoeffs = {
    b0: (c * c) / d1,
    b1: (-2 * c * c) / d1,
    b2: (c * c) / d1,
    a1: (2 * (w1 * w1 - c * c)) / d1,
    a2: ((c - w1) * (c - w1)) / d1,
  };

  const d2 = (c + w2) * (c + w3);
  const s2: BiquadCoeffs = {
    b0: (c * c) / d2,
    b1: (-2 * c * c) / d2,
    b2: (c * c) / d2,
    a1: (2 * (w2 * w3 - c * c)) / d2,
    a2: ((c - w2) * (c - w3)) / d2,
  };

  const d3 = (c + w4) * (c + w4);
  const s3: BiquadCoeffs = {
    b0: (w4 * w4) / d3,
    b1: (2 * w4 * w4) / d3,
    b2: (w4 * w4) / d3,
    a1: (2 * (w4 * w4 - c * c)) / d3,
    a2: ((c - w4) * (c - w4)) / d3,
  };

  const omega1k = (tau * 1000) / filterRateHz;
  const cascade1k =
    biquadMagnitudeAt(s1Raw, omega1k) *
    biquadMagnitudeAt(s2, omega1k) *
    biquadMagnitudeAt(s3, omega1k);
  const interp1k = oversampled2x ? fir2xRmsGainAt1kHz(filterRateHz / 2) : 1;
  const norm = 1 / (cascade1k * interp1k);

  const s1: BiquadCoeffs = {
    b0: s1Raw.b0 * norm,
    b1: s1Raw.b1 * norm,
    b2: s1Raw.b2 * norm,
    a1: s1Raw.a1,
    a2: s1Raw.a2,
  };
  return [s1, s2, s3];
}

function classifyDoseStatus(estimatedLaeqDba: number | null, dosePct: number): DoseStatus {
  if (estimatedLaeqDba !== null && (dosePct >= 100 || estimatedLaeqDba > 85)) {
    return "exceeded";
  }
  if (estimatedLaeqDba !== null && (dosePct >= 50 || estimatedLaeqDba > 80)) {
    return "caution";
  }
  return "nominal";
}

/**
 * Project analytical `LEX,8h` and daily `80 dBA` eight-hour dose for a known `LAeq`.
 *
 * Mirrors `project_acoustic_dose` in Python for continuous multi-hour projections.
 */
export function projectAcousticDose(
  estimatedLaeqDba: number,
  elapsedSeconds: number,
  sampleRateHz = 48_000,
  referenceSplDba = DEFAULT_REFERENCE_SPL_DBA,
): AcousticDoseSnapshot {
  if (!Number.isInteger(sampleRateHz) || sampleRateHz < 8_000 || sampleRateHz > 192_000) {
    throw new Error("sampleRateHz must lie in 8000..=192000");
  }
  if (!Number.isFinite(referenceSplDba) || referenceSplDba < 60 || referenceSplDba > 120) {
    throw new Error("referenceSplDba must lie in 60.0..=120.0");
  }
  if (!Number.isFinite(estimatedLaeqDba) || estimatedLaeqDba < 0 || estimatedLaeqDba > 140) {
    throw new Error("estimatedLaeqDba must lie in 0.0..=140.0");
  }
  if (
    !Number.isFinite(elapsedSeconds) ||
    elapsedSeconds <= 0 ||
    elapsedSeconds > EIGHT_HOUR_SECONDS * 3
  ) {
    throw new Error("elapsedSeconds must lie in (0.0, 86400.0]");
  }
  const framesProcessed = Math.round(elapsedSeconds * sampleRateHz);
  const laeqDbfs = estimatedLaeqDba - referenceSplDba;
  const lex8h = estimatedLaeqDba + 10 * Math.log10(elapsedSeconds / EIGHT_HOUR_SECONDS);
  const dosePct =
    100 *
    (elapsedSeconds / EIGHT_HOUR_SECONDS) *
    10 ** ((estimatedLaeqDba - DAILY_DOSE_REFERENCE_DBA) / 10);
  return {
    sample_rate_hz: sampleRateHz,
    frames_processed: framesProcessed,
    elapsed_seconds: elapsedSeconds,
    reference_spl_dba: referenceSplDba,
    laeq_dbfs: laeqDbfs,
    estimated_laeq_dba: estimatedLaeqDba,
    lex_8h_dba: lex8h,
    dose_percent_80dba_8h: dosePct,
    status: classifyDoseStatus(estimatedLaeqDba, dosePct),
    authority: ACOUSTIC_DOSE_AUTHORITY,
  };
}

/** Stateful IEC 61672-1 A-weighting filter and cumulative `LAeq` / `LEX,8h` tracker. */
export class AcousticDoseTracker {
  private readonly sampleRateHz: number;
  private readonly oversample2x: boolean;
  private readonly referenceSplDba: number;
  private readonly sections: readonly [BiquadCoeffs, BiquadCoeffs, BiquadCoeffs];
  private readonly leftState = new Float64Array(6);
  private readonly rightState = new Float64Array(6);
  private readonly leftHistory = new Float64Array(12);
  private readonly rightHistory = new Float64Array(12);
  private framesProcessed = 0;
  private weightedSquareSum = 0;
  private weightedSamples = 0;

  /** Construct a stateful A-weighted dose tracker for a declared sample clock. */
  constructor(sampleRateHz = 48_000, referenceSplDba = DEFAULT_REFERENCE_SPL_DBA) {
    if (!Number.isInteger(sampleRateHz) || sampleRateHz < 8_000 || sampleRateHz > 192_000) {
      throw new Error("sampleRateHz must lie in 8000..=192000");
    }
    if (!Number.isFinite(referenceSplDba) || referenceSplDba < 60 || referenceSplDba > 120) {
      throw new Error("referenceSplDba must lie in 60.0..=120.0");
    }
    this.sampleRateHz = sampleRateHz;
    this.referenceSplDba = referenceSplDba;
    this.oversample2x = sampleRateHz < 88_200;
    const filterRate = this.oversample2x ? sampleRateHz * 2 : sampleRateHz;
    this.sections = designAWeightingSections(filterRate, this.oversample2x);
  }

  /** Clear accumulated energy and filter delay lines while preserving clock and SPL offset. */
  reset(): void {
    this.leftState.fill(0);
    this.rightState.fill(0);
    this.leftHistory.fill(0);
    this.rightHistory.fill(0);
    this.framesProcessed = 0;
    this.weightedSquareSum = 0;
    this.weightedSamples = 0;
  }

  /** Observe one stereo PCM block and return the updated cumulative dose snapshot. */
  ingestStereo(left: Float32Array, right: Float32Array): AcousticDoseSnapshot {
    const frames = left.length;
    if (frames !== right.length) {
      throw new Error("left and right channels must have identical frame counts");
    }
    for (let i = 0; i < frames; i += 1) {
      if (!Number.isFinite(left[i]) || !Number.isFinite(right[i])) {
        throw new Error("acoustic dose samples must be finite");
      }
    }
    if (frames === 0) {
      return this.snapshot();
    }

    const [s0, s1, s2] = this.sections;
    const s0b0 = s0.b0;
    const s0b1 = s0.b1;
    const s0b2 = s0.b2;
    const s0a1 = s0.a1;
    const s0a2 = s0.a2;
    const s1b0 = s1.b0;
    const s1b1 = s1.b1;
    const s1b2 = s1.b2;
    const s1a1 = s1.a1;
    const s1a2 = s1.a2;
    const s2b0 = s2.b0;
    const s2b1 = s2.b1;
    const s2b2 = s2.b2;
    const s2a1 = s2.a1;
    const s2a2 = s2.a2;

    const lState = this.leftState;
    const rState = this.rightState;
    let ls0 = lState[0];
    let ls1 = lState[1];
    let ls2 = lState[2];
    let ls3 = lState[3];
    let ls4 = lState[4];
    let ls5 = lState[5];
    let rs0 = rState[0];
    let rs1 = rState[1];
    let rs2 = rState[2];
    let rs3 = rState[3];
    let rs4 = rState[4];
    let rs5 = rState[5];

    let squareSum = this.weightedSquareSum;

    if (this.oversample2x) {
      const t0 = TRUE_PEAK_FIR[0];
      const t2 = TRUE_PEAK_FIR[2];
      const t0_0 = t0[0];
      const t0_1 = t0[1];
      const t0_2 = t0[2];
      const t0_3 = t0[3];
      const t0_4 = t0[4];
      const t0_5 = t0[5];
      const t0_6 = t0[6];
      const t0_7 = t0[7];
      const t0_8 = t0[8];
      const t0_9 = t0[9];
      const t0_10 = t0[10];
      const t0_11 = t0[11];

      const t2_0 = t2[0];
      const t2_1 = t2[1];
      const t2_2 = t2[2];
      const t2_3 = t2[3];
      const t2_4 = t2[4];
      const t2_5 = t2[5];
      const t2_6 = t2[6];
      const t2_7 = t2[7];
      const t2_8 = t2[8];
      const t2_9 = t2[9];
      const t2_10 = t2[10];
      const t2_11 = t2[11];

      const lHist = this.leftHistory;
      const rHist = this.rightHistory;
      let lh0 = lHist[0];
      let lh1 = lHist[1];
      let lh2 = lHist[2];
      let lh3 = lHist[3];
      let lh4 = lHist[4];
      let lh5 = lHist[5];
      let lh6 = lHist[6];
      let lh7 = lHist[7];
      let lh8 = lHist[8];
      let lh9 = lHist[9];
      let lh10 = lHist[10];
      let lh11 = lHist[11];

      let rh0 = rHist[0];
      let rh1 = rHist[1];
      let rh2 = rHist[2];
      let rh3 = rHist[3];
      let rh4 = rHist[4];
      let rh5 = rHist[5];
      let rh6 = rHist[6];
      let rh7 = rHist[7];
      let rh8 = rHist[8];
      let rh9 = rHist[9];
      let rh10 = rHist[10];
      let rh11 = rHist[11];

      for (let i = 0; i < frames; i += 1) {
        lh11 = lh10;
        lh10 = lh9;
        lh9 = lh8;
        lh8 = lh7;
        lh7 = lh6;
        lh6 = lh5;
        lh5 = lh4;
        lh4 = lh3;
        lh3 = lh2;
        lh2 = lh1;
        lh1 = lh0;
        lh0 = left[i];

        rh11 = rh10;
        rh10 = rh9;
        rh9 = rh8;
        rh8 = rh7;
        rh7 = rh6;
        rh6 = rh5;
        rh5 = rh4;
        rh4 = rh3;
        rh3 = rh2;
        rh2 = rh1;
        rh1 = rh0;
        rh0 = right[i];

        // Phase 0 (exact left-to-right summation order matching dotFir + stepCascade)
        let xl =
          ((((((((((0 + lh0 * t0_0 + lh1 * t0_1 + lh2 * t0_2) + lh3 * t0_3) + lh4 * t0_4) +
            lh5 * t0_5) +
            lh6 * t0_6) +
            lh7 * t0_7) +
            lh8 * t0_8) +
            lh9 * t0_9) +
            lh10 * t0_10) +
            lh11 * t0_11);
        let yl = s0b0 * xl + ls0;
        ls0 = s0b1 * xl - s0a1 * yl + ls1;
        ls1 = s0b2 * xl - s0a2 * yl;
        xl = yl;
        yl = s1b0 * xl + ls2;
        ls2 = s1b1 * xl - s1a1 * yl + ls3;
        ls3 = s1b2 * xl - s1a2 * yl;
        xl = yl;
        const wl0 = s2b0 * xl + ls4;
        ls4 = s2b1 * xl - s2a1 * wl0 + ls5;
        ls5 = s2b2 * xl - s2a2 * wl0;

        let xr =
          ((((((((((0 + rh0 * t0_0 + rh1 * t0_1 + rh2 * t0_2) + rh3 * t0_3) + rh4 * t0_4) +
            rh5 * t0_5) +
            rh6 * t0_6) +
            rh7 * t0_7) +
            rh8 * t0_8) +
            rh9 * t0_9) +
            rh10 * t0_10) +
            rh11 * t0_11);
        let yr = s0b0 * xr + rs0;
        rs0 = s0b1 * xr - s0a1 * yr + rs1;
        rs1 = s0b2 * xr - s0a2 * yr;
        xr = yr;
        yr = s1b0 * xr + rs2;
        rs2 = s1b1 * xr - s1a1 * yr + rs3;
        rs3 = s1b2 * xr - s1a2 * yr;
        xr = yr;
        const wr0 = s2b0 * xr + rs4;
        rs4 = s2b1 * xr - s2a1 * wr0 + rs5;
        rs5 = s2b2 * xr - s2a2 * wr0;

        squareSum += 0.5 * (wl0 * wl0 + wr0 * wr0);

        // Phase 2 (exact left-to-right summation order matching dotFir + stepCascade)
        xl =
          ((((((((((0 + lh0 * t2_0 + lh1 * t2_1 + lh2 * t2_2) + lh3 * t2_3) + lh4 * t2_4) +
            lh5 * t2_5) +
            lh6 * t2_6) +
            lh7 * t2_7) +
            lh8 * t2_8) +
            lh9 * t2_9) +
            lh10 * t2_10) +
            lh11 * t2_11);
        yl = s0b0 * xl + ls0;
        ls0 = s0b1 * xl - s0a1 * yl + ls1;
        ls1 = s0b2 * xl - s0a2 * yl;
        xl = yl;
        yl = s1b0 * xl + ls2;
        ls2 = s1b1 * xl - s1a1 * yl + ls3;
        ls3 = s1b2 * xl - s1a2 * yl;
        xl = yl;
        const wl2 = s2b0 * xl + ls4;
        ls4 = s2b1 * xl - s2a1 * wl2 + ls5;
        ls5 = s2b2 * xl - s2a2 * wl2;

        xr =
          ((((((((((0 + rh0 * t2_0 + rh1 * t2_1 + rh2 * t2_2) + rh3 * t2_3) + rh4 * t2_4) +
            rh5 * t2_5) +
            rh6 * t2_6) +
            rh7 * t2_7) +
            rh8 * t2_8) +
            rh9 * t2_9) +
            rh10 * t2_10) +
            rh11 * t2_11);
        yr = s0b0 * xr + rs0;
        rs0 = s0b1 * xr - s0a1 * yr + rs1;
        rs1 = s0b2 * xr - s0a2 * yr;
        xr = yr;
        yr = s1b0 * xr + rs2;
        rs2 = s1b1 * xr - s1a1 * yr + rs3;
        rs3 = s1b2 * xr - s1a2 * yr;
        xr = yr;
        const wr2 = s2b0 * xr + rs4;
        rs4 = s2b1 * xr - s2a1 * wr2 + rs5;
        rs5 = s2b2 * xr - s2a2 * wr2;

        squareSum += 0.5 * (wl2 * wl2 + wr2 * wr2);
      }

      lHist[0] = lh0;
      lHist[1] = lh1;
      lHist[2] = lh2;
      lHist[3] = lh3;
      lHist[4] = lh4;
      lHist[5] = lh5;
      lHist[6] = lh6;
      lHist[7] = lh7;
      lHist[8] = lh8;
      lHist[9] = lh9;
      lHist[10] = lh10;
      lHist[11] = lh11;

      rHist[0] = rh0;
      rHist[1] = rh1;
      rHist[2] = rh2;
      rHist[3] = rh3;
      rHist[4] = rh4;
      rHist[5] = rh5;
      rHist[6] = rh6;
      rHist[7] = rh7;
      rHist[8] = rh8;
      rHist[9] = rh9;
      rHist[10] = rh10;
      rHist[11] = rh11;

      this.weightedSamples += frames * 2;
    } else {
      for (let i = 0; i < frames; i += 1) {
        let xl = left[i];
        let yl = s0b0 * xl + ls0;
        ls0 = s0b1 * xl - s0a1 * yl + ls1;
        ls1 = s0b2 * xl - s0a2 * yl;
        xl = yl;
        yl = s1b0 * xl + ls2;
        ls2 = s1b1 * xl - s1a1 * yl + ls3;
        ls3 = s1b2 * xl - s1a2 * yl;
        xl = yl;
        const wl = s2b0 * xl + ls4;
        ls4 = s2b1 * xl - s2a1 * wl + ls5;
        ls5 = s2b2 * xl - s2a2 * wl;

        let xr = right[i];
        let yr = s0b0 * xr + rs0;
        rs0 = s0b1 * xr - s0a1 * yr + rs1;
        rs1 = s0b2 * xr - s0a2 * yr;
        xr = yr;
        yr = s1b0 * xr + rs2;
        rs2 = s1b1 * xr - s1a1 * yr + rs3;
        rs3 = s1b2 * xr - s1a2 * yr;
        xr = yr;
        const wr = s2b0 * xr + rs4;
        rs4 = s2b1 * xr - s2a1 * wr + rs5;
        rs5 = s2b2 * xr - s2a2 * wr;

        squareSum += 0.5 * (wl * wl + wr * wr);
      }
      this.weightedSamples += frames;
    }

    lState[0] = ls0;
    lState[1] = ls1;
    lState[2] = ls2;
    lState[3] = ls3;
    lState[4] = ls4;
    lState[5] = ls5;
    rState[0] = rs0;
    rState[1] = rs1;
    rState[2] = rs2;
    rState[3] = rs3;
    rState[4] = rs4;
    rState[5] = rs5;
    this.weightedSquareSum = squareSum;
    this.framesProcessed += frames;
    return this.snapshot();
  }

  /** Return the current cumulative dose observation without advancing the stream. */
  snapshot(): AcousticDoseSnapshot {
    const elapsedSeconds = this.framesProcessed / this.sampleRateHz;
    const meanSq =
      this.weightedSamples > 0 ? this.weightedSquareSum / this.weightedSamples : 0;
    const laeqDbfs = meanSq > 1e-24 ? 10 * Math.log10(meanSq) : null;
    const estimatedLaeqDba = laeqDbfs !== null ? laeqDbfs + this.referenceSplDba : null;
    let lex8hDba: number | null = null;
    let dosePct = 0;
    if (estimatedLaeqDba !== null && elapsedSeconds > 0) {
      lex8hDba = estimatedLaeqDba + 10 * Math.log10(elapsedSeconds / EIGHT_HOUR_SECONDS);
      dosePct =
        100 *
        (elapsedSeconds / EIGHT_HOUR_SECONDS) *
        10 ** ((estimatedLaeqDba - DAILY_DOSE_REFERENCE_DBA) / 10);
    }
    return {
      sample_rate_hz: this.sampleRateHz,
      frames_processed: this.framesProcessed,
      elapsed_seconds: elapsedSeconds,
      reference_spl_dba: this.referenceSplDba,
      laeq_dbfs: laeqDbfs,
      estimated_laeq_dba: estimatedLaeqDba,
      lex_8h_dba: lex8hDba,
      dose_percent_80dba_8h: dosePct,
      status: classifyDoseStatus(estimatedLaeqDba, dosePct),
      authority: ACOUSTIC_DOSE_AUTHORITY,
    };
  }
}
