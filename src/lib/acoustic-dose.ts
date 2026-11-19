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

function stepCascade(
  sections: readonly [BiquadCoeffs, BiquadCoeffs, BiquadCoeffs],
  state: Float64Array,
  input: number,
): number {
  let x = input;
  for (let idx = 0; idx < 3; idx += 1) {
    const s = sections[idx];
    const base = idx * 2;
    const out = s.b0 * x + state[base];
    state[base] = s.b1 * x - s.a1 * out + state[base + 1];
    state[base + 1] = s.b2 * x - s.a2 * out;
    x = out;
  }
  return x;
}

function pushHistory(history: Float64Array, sample: number): void {
  history.copyWithin(1, 0, 11);
  history[0] = sample;
}

function dotFir(history: Float64Array, taps: readonly number[]): number {
  let acc = 0;
  for (let i = 0; i < 12; i += 1) acc += history[i] * taps[i];
  return acc;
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
    if (left.length !== right.length) {
      throw new Error("left and right channels must have identical frame counts");
    }
    for (let i = 0; i < left.length; i += 1) {
      if (!Number.isFinite(left[i]) || !Number.isFinite(right[i])) {
        throw new Error("acoustic dose samples must be finite");
      }
    }
    const taps0 = TRUE_PEAK_FIR[0];
    const taps2 = TRUE_PEAK_FIR[2];
    for (let i = 0; i < left.length; i += 1) {
      const l = left[i];
      const r = right[i];
      if (this.oversample2x) {
        pushHistory(this.leftHistory, l);
        pushHistory(this.rightHistory, r);
        for (const taps of [taps0, taps2]) {
          const upL = dotFir(this.leftHistory, taps);
          const upR = dotFir(this.rightHistory, taps);
          const wl = stepCascade(this.sections, this.leftState, upL);
          const wr = stepCascade(this.sections, this.rightState, upR);
          this.weightedSquareSum += 0.5 * (wl * wl + wr * wr);
          this.weightedSamples += 1;
        }
      } else {
        const wl = stepCascade(this.sections, this.leftState, l);
        const wr = stepCascade(this.sections, this.rightState, r);
        this.weightedSquareSum += 0.5 * (wl * wl + wr * wr);
        this.weightedSamples += 1;
      }
      this.framesProcessed += 1;
    }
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
