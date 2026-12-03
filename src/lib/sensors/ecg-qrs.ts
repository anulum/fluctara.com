// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — ECG QRS detection (Butterworth band-pass and online Pan-Tompkins)

/** Coefficients of one normalised second-order IIR section (`a0 = 1`). */
export interface BiquadCoeffs {
  /** Feed-forward coefficient of the current input. */
  readonly b0: number;
  /** Feed-forward coefficient of the previous input. */
  readonly b1: number;
  /** Feed-forward coefficient of the input two samples back. */
  readonly b2: number;
  /** Feedback coefficient of the previous output. */
  readonly a1: number;
  /** Feedback coefficient of the output two samples back. */
  readonly a2: number;
}

/**
 * Design a second-order Butterworth low-pass or high-pass section with the bilinear transform
 * (cutoff pre-warped, `Q = 1/√2`), so the gain at `fcHz` is `1/√2` (−3 dB).
 */
export function butterworthBiquad(kind: "lowpass" | "highpass", fcHz: number, fsHz: number): BiquadCoeffs {
  const k = Math.tan((Math.PI * fcHz) / fsHz);
  const k2 = k * k;
  const sqrt2K = Math.SQRT2 * k;
  const norm = 1 / (1 + sqrt2K + k2);
  if (kind === "lowpass") {
    return {
      b0: k2 * norm,
      b1: 2 * k2 * norm,
      b2: k2 * norm,
      a1: 2 * (k2 - 1) * norm,
      a2: (1 - sqrt2K + k2) * norm,
    };
  }
  return {
    b0: norm,
    b1: -2 * norm,
    b2: norm,
    a1: 2 * (k2 - 1) * norm,
    a2: (1 - sqrt2K + k2) * norm,
  };
}

/** Direct-form I state of one biquad section, filtering one sample at a time. */
export class BiquadFilterState {
  private x1 = 0;
  private x2 = 0;
  private y1 = 0;
  private y2 = 0;

  /** Start from rest with the given section coefficients. */
  constructor(private readonly c: BiquadCoeffs) {}

  /** Filter one input sample and return the output sample. */
  step(x: number): number {
    const y =
      this.c.b0 * x +
      this.c.b1 * this.x1 +
      this.c.b2 * this.x2 -
      this.c.a1 * this.y1 -
      this.c.a2 * this.y2;
    this.x2 = this.x1;
    this.x1 = x;
    this.y2 = this.y1;
    this.y1 = y;
    return y;
  }
}

/**
 * Offset, in samples, of the vertex of the parabola through three equally spaced points around a
 * maximum, clamped to `[-0.5, 0.5]`. A flat top has no unique vertex and gives `0`.
 *
 * @param before - Value one sample before the maximum.
 * @param peak - The maximum.
 * @param after - Value one sample after the maximum.
 * @returns How far the true peak lies from the sampled maximum.
 */
export function parabolicPeakOffset(before: number, peak: number, after: number): number {
  const curvature = before - 2 * peak + after;
  if (Math.abs(curvature) <= 1e-12) return 0;
  return Math.max(-0.5, Math.min(0.5, (0.5 * (before - after)) / curvature));
}

/** Shortest and longest beat-to-beat interval the detector reports, in milliseconds. */
export const QRS_RR_LIMITS_MS = {
  /** Shortest reported interval (240 bpm). */
  min: 250,
  /** Longest reported interval (24 bpm). */
  max: 2500,
} as const;

/** Accepted intervals that form the running average used to judge the next one. */
const RR_HISTORY = 8;
/** An interval outside `[0.6, 1.66] ×` the running average is held back: a missed or an extra beat. */
const RR_LOW_FACTOR = 0.6;
const RR_HIGH_FACTOR = 1.66;
/** Consecutive intervals agree when each lies within 15 % of their mean. */
const RR_RUN_TOLERANCE = 0.15;
/** A detection whose MWI peak is below this share of the next beat's was noise. */
const WEAK_PEAK_RATIO = 0.2;
/** Without a beat for this long (no running average yet), the signal level starts to decay. */
const LOST_WITHOUT_AVERAGE_S = 2;
/** While no beat is found, the signal level halves every this many seconds. */
const LOST_HALVING_S = 0.25;

/**
 * Online Pan-Tompkins QRS detector for single-lead ECG, used at the Polar H10's `130 Hz`.
 *
 * The chain is a `5–15 Hz` Butterworth band-pass, the 5-point derivative, squaring and a `150 ms`
 * moving-window integral (MWI). A candidate beat starts when the MWI crosses the adaptive threshold
 * outside the `200 ms` refractory period. It ends when the MWI falls below half of its maximum, has
 * not grown for one window, or after one second. The R peak is the largest band-passed sample of the
 * candidate, refined to a fraction of a sample with a parabola. When a beat is five times stronger
 * than the one before it, that earlier detection was noise from before the signal level was known,
 * and the interval between them is not used. When no beat has been found for `1.66 ×` the
 * average interval (two seconds before there is one), the signal level halves every quarter second
 * until one is found, so a large artefact cannot hold the threshold above every later beat.
 *
 * Intervals are validated before they are reported. One within `0.6–1.66 ×` the average of the last
 * eight reported intervals is reported at once. Otherwise it is held back, since a missed beat merges
 * two intervals and an extra beat splits one. Held intervals are reported only as a run of mutually
 * consistent intervals: two when there is no average yet, three when the rhythm has changed. A run
 * therefore reaches the caller one or two beats late, never out of order.
 */
export class PanTompkinsDetector {
  private readonly sampleRateHz: number;
  private readonly hpf: BiquadFilterState;
  private readonly lpf: BiquadFilterState;
  private readonly mwiLen: number;
  private readonly refractorySamples: number;
  private readonly warmupSamples: number;
  private readonly maxPeakSamples: number;
  private readonly ringMask: number;
  private readonly lostDecayPerSample: number;
  private readonly bpRing: Float64Array;
  private readonly sqRing: Float64Array;
  private sqRingPos = 0;
  private sqSum = 0;
  private sampleIndex = 0;
  private spki = 0;
  private npki = 0;
  private inPeak = false;
  private peakMwi = 0;
  private peakMwiIdx = 0;
  private peakStartIdx = 0;
  private lastRPeakSample: number | null = null;
  private lastPeakMwi = 0;
  private lastConfirmedIdx = -Infinity;
  private readonly history: number[] = [];
  private averageRrMs: number | null = null;
  private run: number[] = [];

  /**
   * Prepare the filters and windows for ECG sampled at `sampleRateHz`.
   *
   * @throws RangeError when the rate is not a finite number above 30 Hz, the Nyquist limit of the
   *   15 Hz low-pass section.
   */
  constructor(sampleRateHz: number) {
    if (!Number.isFinite(sampleRateHz) || sampleRateHz <= 30) {
      throw new RangeError(`ECG sample rate must be a finite number above 30 Hz, got ${sampleRateHz}`);
    }
    this.sampleRateHz = sampleRateHz;
    this.hpf = new BiquadFilterState(butterworthBiquad("highpass", 5, sampleRateHz));
    this.lpf = new BiquadFilterState(butterworthBiquad("lowpass", 15, sampleRateHz));
    this.mwiLen = Math.max(4, Math.round(0.15 * sampleRateHz));
    this.refractorySamples = Math.max(8, Math.round(0.2 * sampleRateHz));
    this.warmupSamples = Math.round(0.4 * sampleRateHz);
    this.maxPeakSamples = Math.round(sampleRateHz);
    this.lostDecayPerSample = 0.5 ** (1 / (LOST_HALVING_S * sampleRateHz));
    // Two seconds of band-passed history cover the longest candidate (one second plus its window).
    let ringSize = 64;
    while (ringSize < 2 * sampleRateHz) ringSize *= 2;
    this.ringMask = ringSize - 1;
    this.bpRing = new Float64Array(ringSize);
    this.sqRing = new Float64Array(this.mwiLen);
  }

  /** Read the band-passed sample at absolute sample `index` from the ring. */
  private bpAt(index: number): number {
    return this.bpRing[index & this.ringMask];
  }

  /**
   * Process a contiguous block of ECG samples in µV and return the beat-to-beat intervals, in
   * milliseconds, that this block confirms. Packets may have any length: the detector keeps its state
   * between calls, so splitting the stream does not change the result. Intervals are computed across
   * contiguous sample indices without hardware packet-gap reconciliation; end-to-end timing precision
   * requires hardware qualification.
   */
  ingest(samplesUv: readonly number[]): number[] {
    const rrMs: number[] = [];
    for (let i = 0; i < samplesUv.length; i += 1) {
      const idx = this.sampleIndex;
      const bp = this.lpf.step(this.hpf.step(samplesUv[i]));
      this.bpRing[idx & this.ringMask] = bp;

      // 5-point Pan-Tompkins derivative once 4 samples are buffered.
      let deriv = 0;
      if (idx >= 4) {
        deriv =
          (2 * bp + this.bpAt(idx - 1) - this.bpAt(idx - 3) - 2 * this.bpAt(idx - 4)) * 0.125;
      }
      const sq = deriv * deriv;

      this.sqSum -= this.sqRing[this.sqRingPos];
      this.sqRing[this.sqRingPos] = sq;
      this.sqSum += sq;
      this.sqRingPos = (this.sqRingPos + 1) % this.mwiLen;
      const mwi = this.sqSum / this.mwiLen;
      this.sampleIndex += 1;

      // Warm up the noise and signal thresholds over the first 0.4 s without firing.
      if (idx < this.warmupSamples) {
        if (mwi > this.spki) this.spki = mwi;
        this.npki = 0.9 * this.npki + 0.1 * mwi;
        continue;
      }

      if (this.inPeak) {
        if (mwi > this.peakMwi) {
          this.peakMwi = mwi;
          this.peakMwiIdx = idx;
        }
        const fell = mwi < 0.5 * this.peakMwi;
        const stalled = idx - this.peakMwiIdx >= this.mwiLen;
        const tooLong = idx - this.peakStartIdx >= this.maxPeakSamples;
        if (fell || stalled || tooLong) this.confirmBeat(idx, rrMs);
        continue;
      }

      const sinceBeatS = (idx - Math.max(this.lastConfirmedIdx, this.warmupSamples)) / this.sampleRateHz;
      const lostAfterS =
        this.averageRrMs === null ? LOST_WITHOUT_AVERAGE_S : (RR_HIGH_FACTOR * this.averageRrMs) / 1000;
      if (sinceBeatS > lostAfterS) this.spki *= this.lostDecayPerSample;

      const outsideRefractory = idx - this.lastConfirmedIdx >= this.refractorySamples;
      const threshold1 = this.npki + 0.25 * (this.spki - this.npki);
      if (mwi > threshold1 && outsideRefractory) {
        this.inPeak = true;
        this.peakMwi = mwi;
        this.peakMwiIdx = idx;
        this.peakStartIdx = Math.max(0, idx - this.mwiLen);
      } else if (outsideRefractory) {
        this.npki = 0.125 * mwi + 0.875 * this.npki;
      }
    }
    return rrMs;
  }

  /** Close the candidate at sample `idx`: reject it as noise, or locate its R peak and judge the interval. */
  private confirmBeat(idx: number, rrMs: number[]): void {
    this.inPeak = false;
    this.lastConfirmedIdx = idx;
    // The search stops one sample short of `idx` and starts after the oldest sample in the ring, so
    // both neighbours of the maximum are always real samples for the parabolic refinement.
    const searchStart = Math.max(this.peakStartIdx, idx - this.ringMask + 1);
    let bestIdx = searchStart;
    let bestAbs = -1;
    for (let k = searchStart; k < idx; k += 1) {
      const v = Math.abs(this.bpAt(k));
      if (v > bestAbs) {
        bestAbs = v;
        bestIdx = k;
      }
    }
    const refinedIdx =
      bestIdx +
      parabolicPeakOffset(
        Math.abs(this.bpAt(bestIdx - 1)),
        Math.abs(this.bpAt(bestIdx)),
        Math.abs(this.bpAt(bestIdx + 1)),
      );
    this.spki = 0.125 * this.peakMwi + 0.875 * this.spki;
    if (this.lastRPeakSample !== null && this.lastPeakMwi >= WEAK_PEAK_RATIO * this.peakMwi) {
      this.judgeInterval(((refinedIdx - this.lastRPeakSample) * 1000) / this.sampleRateHz, rrMs);
    } else {
      this.run = [];
    }
    this.lastRPeakSample = refinedIdx;
    this.lastPeakMwi = this.peakMwi;
  }

  /** Report an interval that fits the rhythm, or hold it until consistent intervals confirm it. */
  private judgeInterval(intervalMs: number, rrMs: number[]): void {
    if (intervalMs < QRS_RR_LIMITS_MS.min || intervalMs > QRS_RR_LIMITS_MS.max) {
      this.run = [];
      return;
    }
    const average = this.averageRrMs;
    if (average !== null) {
      if (intervalMs >= RR_LOW_FACTOR * average && intervalMs <= RR_HIGH_FACTOR * average) {
        this.run = [];
        this.remember(intervalMs);
        rrMs.push(intervalMs);
        return;
      }
    }
    const candidate = [...this.run, intervalMs];
    const runMean = candidate.reduce((sum, rr) => sum + rr, 0) / candidate.length;
    const consistent = candidate.every((rr) => Math.abs(rr - runMean) <= RR_RUN_TOLERANCE * runMean);
    this.run = consistent ? candidate : [intervalMs];
    if (this.run.length >= (average !== null ? 3 : 2)) {
      this.history.length = 0;
      for (const rr of this.run) {
        this.remember(rr);
        rrMs.push(rr);
      }
      this.run = [];
    }
  }

  /** Add an accepted interval to the running average, which covers the last eight. */
  private remember(intervalMs: number): void {
    this.history.push(intervalMs);
    if (this.history.length > RR_HISTORY) this.history.shift();
    this.averageRrMs = this.history.reduce((sum, rr) => sum + rr, 0) / this.history.length;
  }
}
