// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Local-only acoustic breath-phase AudioWorklet processor (200-2400 Hz airflow).
/* global AudioWorkletProcessor, registerProcessor, sampleRate */

// Zero raw microphone PCM ever leaves this processor: only scalar airflow envelope,
// respiratory phase [0, 2*pi), breath rate (bpm), SNR and trust-class telemetry are
// posted to the main thread. Acoustic breath extraction is strictly bounded to
// Tier-2 macro control or Tier-3 observational monitoring and never promoted to
// Tier-1 sub-cycle EEG phase locking.

/** Lower corner frequency of the 2nd-order Butterworth airflow high-pass filter (Hz). */
const AIRFLOW_HPF_HZ = 200;
/** Upper corner frequency of the 2nd-order Butterworth airflow low-pass filter (Hz). */
const AIRFLOW_LPF_HZ = 2400;
/** Envelope decimation rate in hertz (50 ms hop). */
const TARGET_ENV_RATE_HZ = 20;
/** Ring buffer span in seconds for respiratory periodicity estimation. */
const RING_SPAN_SECONDS = 26;
/** Minimum detectable breath period in seconds (30 bpm). */
const MIN_PERIOD_SECONDS = 2.0;
/** Maximum detectable breath period in seconds (4 bpm). */
const MAX_PERIOD_SECONDS = 15.0;
/** Minimum correlation window span in seconds required for a valid lock. */
const MIN_CORR_WINDOW_SECONDS = 6.0;
/** Minimum periodicity SNR (dB) required to emit a locked Tier-2 breath frame. */
const MIN_VALID_SNR_DB = 6.0;
/** Minimum band-limited RMS floor to reject silent or muted microphones. */
const MIN_ENVELOPE_RMS_FLOOR = 1e-4;
/** Maximum clipped input sample fraction before rejecting motion/tap saturation. */
const MAX_CLIP_FRACTION = 0.02;
/** Raw input absolute amplitude threshold marking rail saturation or tap artefacts. */
const CLIP_THRESHOLD = 0.985;
/** Minimum relative peak-to-peak respiratory modulation depth over mean envelope. */
const MIN_MODULATION_DEPTH = 0.12;
/** Fundamental-peak relative threshold against global autocorrelation peak (prevents octave aliasing). */
const FUNDAMENTAL_PEAK_RATIO = 0.85;
/** Absolute minimum normalised autocorrelation peak to treat breathing as periodic. */
const MIN_AUTOCORR_PEAK = 0.45;
/** Two pi constant. */
const TWO_PI = 2 * Math.PI;

/**
 * @typedef {object} BiquadCoefficients Normalised coefficients for a Direct Form II Transposed biquad.
 * @property {number} b0 Feedforward coefficient for the current input.
 * @property {number} b1 Feedforward coefficient for the first input delay.
 * @property {number} b2 Feedforward coefficient for the second input delay.
 * @property {number} a1 Denominator coefficient for the first feedback delay.
 * @property {number} a2 Denominator coefficient for the second feedback delay.
 */

/**
 * Compute Direct Form II Transposed biquad coefficients for a 2nd-order Butterworth filter.
 * @param {"highpass" | "lowpass"} kind Filter response kind.
 * @param {number} cutoffHz Corner frequency in hertz.
 * @param {number} fs Sampling rate in hertz.
 * @returns {BiquadCoefficients} Normalised coefficients.
 */
function butterworthBiquad(kind, cutoffHz, fs) {
  const clamped = Math.min(0.45 * fs, Math.max(1, cutoffHz));
  const w0 = TWO_PI * (clamped / fs);
  const cosW0 = Math.cos(w0);
  const sinW0 = Math.sin(w0);
  const alpha = sinW0 / Math.SQRT2;
  const a0 = 1 + alpha;
  if (kind === "highpass") {
    return {
      b0: ((1 + cosW0) * 0.5) / a0,
      b1: -(1 + cosW0) / a0,
      b2: ((1 + cosW0) * 0.5) / a0,
      a1: (-2 * cosW0) / a0,
      a2: (1 - alpha) / a0,
    };
  }
  return {
    b0: ((1 - cosW0) * 0.5) / a0,
    b1: (1 - cosW0) / a0,
    b2: ((1 - cosW0) * 0.5) / a0,
    a1: (-2 * cosW0) / a0,
    a2: (1 - alpha) / a0,
  };
}

/**
 * Normalise an angle in radians into [0, 2*pi).
 * @param {number} rad Raw angle in radians.
 * @returns {number} Wrapped phase in [0, 2*pi).
 */
function wrapPhase(rad) {
  const wrapped = rad % TWO_PI;
  return wrapped < 0 ? wrapped + TWO_PI : wrapped;
}

/**
 * Zero-hardware local acoustic breath-phase extractor processor.
 *
 * Reads channel 0 microphone input, filters the 200-2400 Hz turbulent airflow band,
 * computes a smoothed 20 Hz RMS envelope, rejects silence, clipping and broadband
 * noise via periodicity SNR gating, and posts scalar breath-rate/phase telemetry.
 */
class FluctaraBreathMicProcessor extends AudioWorkletProcessor {
  /**
   * @param {{processorOptions?: {minSnrDb?: unknown}}} options Worklet node options.
   */
  constructor(options) {
    super();
    const opts = options?.processorOptions ?? {};
    const requestedSnr = Number(opts.minSnrDb);
    /** Minimum periodicity SNR (dB) required for a valid Tier-2 breath lock. */
    this._minSnrDb = Number.isFinite(requestedSnr) && requestedSnr >= 0 ? requestedSnr : MIN_VALID_SNR_DB;
    /** 200 Hz high-pass biquad coefficients. */
    this._hpf = butterworthBiquad("highpass", AIRFLOW_HPF_HZ, sampleRate);
    /** 2400 Hz low-pass biquad coefficients. */
    this._lpf = butterworthBiquad("lowpass", AIRFLOW_LPF_HZ, sampleRate);
    /** First delay register for the high-pass filter. */
    this._hpfZ1 = 0;
    /** Second delay register for the high-pass filter. */
    this._hpfZ2 = 0;
    /** First delay register for the low-pass filter. */
    this._lpfZ1 = 0;
    /** Second delay register for the low-pass filter. */
    this._lpfZ2 = 0;
    /** Number of audio samples accumulated per 20 Hz envelope hop. */
    this._hopSamples = Math.max(128, Math.round(sampleRate / TARGET_ENV_RATE_HZ));
    /** Exact effective envelope sampling rate in hertz. */
    this._envRateHz = sampleRate / this._hopSamples;
    /** Capacity of the envelope ring in samples. */
    this._ringLen = Math.max(256, Math.round(RING_SPAN_SECONDS * this._envRateHz));
    /** Circular buffer of smoothed airflow envelope samples. */
    this._envRing = new Float64Array(this._ringLen);
    /** Pre-allocated scratch buffer for mean-removed smoothed series (zero GC in process). */
    this._workBuf = new Float64Array(this._ringLen);
    /** Next write index in `_envRing`. */
    this._ringPos = 0;
    /** Total envelope samples written (saturated at `_ringLen` for window size). */
    this._ringCount = 0;
    /** Sum of squared band-limited samples in the current hop. */
    this._hopSumSq = 0;
    /** Number of samples accumulated in the current hop. */
    this._hopCount = 0;
    /** Number of samples at or beyond the clipping threshold in the current hop. */
    this._hopClipCount = 0;
    /** Discard this whole hop if any microphone sample was nonfinite. */
    this._hopInvalid = false;
    /** Single-pole low-pass filter state on the envelope (cutoff ~0.60 Hz). */
    this._envSmooth = 0;
    /** Smoothing coefficient for the envelope low-pass filter. */
    this._envAlpha = 1 - Math.exp((-TWO_PI * 0.6) / this._envRateHz);
    /** Total audio frames processed since start. */
    this._totalFrames = 0;
    /** Stop flag controlled by main-thread message. */
    this._stopped = false;
    /** Whether stop confirmation has been emitted. */
    this._stopReported = false;
    /** Minimum respiratory lag in envelope samples. */
    this._minLag = Math.max(2, Math.round(MIN_PERIOD_SECONDS * this._envRateHz));
    /** Maximum respiratory lag, bounded by the available ring capacity. */
    this._maxLag = Math.min(this._ringLen - 4, Math.round(MAX_PERIOD_SECONDS * this._envRateHz));
    /** Minimum sample overlap required for an autocorrelation estimate. */
    this._minCorrSamples = Math.max(16, Math.round(MIN_CORR_WINDOW_SECONDS * this._envRateHz));

    this.port.onmessage = (event) => {
      const msg = event?.data;
      if (!msg || typeof msg !== "object") return;
      if (msg.type === "stop") {
        this._stopped = true;
      } else if (msg.type === "reset") {
        this._resetState();
      }
    };
  }

  /** Clear filter registers and envelope ring buffer without reallocating memory. */
  _resetState() {
    this._hpfZ1 = 0;
    this._hpfZ2 = 0;
    this._lpfZ1 = 0;
    this._lpfZ2 = 0;
    this._envRing.fill(0);
    this._workBuf.fill(0);
    this._ringPos = 0;
    this._ringCount = 0;
    this._hopSumSq = 0;
    this._hopCount = 0;
    this._hopClipCount = 0;
    this._hopInvalid = false;
    this._envSmooth = 0;
  }

  /**
   * Estimate respiratory rate (bpm), phase [0, 2*pi), SNR (dB) and validity from the ring.
   * @param {number} rawRms Unsmoothed hop RMS in the 200-2400 Hz band.
   * @param {number} clipFraction Fraction of saturated input samples in this hop.
   */
  _emitTelemetry(rawRms, clipFraction) {
    const n = this._ringCount;
    let sum = 0;
    let minVal = Infinity;
    let maxVal = -Infinity;
    const start = (this._ringPos - n + this._ringLen) % this._ringLen;
    for (let i = 0; i < n; i++) {
      const v = this._envRing[(start + i) % this._ringLen];
      this._workBuf[i] = v;
      sum += v;
      if (v < minVal) minVal = v;
      if (v > maxVal) maxVal = v;
    }
    const mean = n > 0 ? sum / n : 0;
    for (let i = 0; i < n; i++) {
      this._workBuf[i] -= mean;
    }
    const modDepth = mean > 0 ? (maxVal - minVal) / mean : 0;
    const clipped = clipFraction > MAX_CLIP_FRACTION;
    const silent = mean < MIN_ENVELOPE_RMS_FLOOR || modDepth < MIN_MODULATION_DEPTH;

    let valid = false;
    let breathRateBpm = 0;
    let phaseRad = 0;
    let snrDb = -20;
    let quality = 0;
    let reason = "warming_up";

    if (clipped) {
      reason = "input_clipped";
    } else if (n > 0 && silent) {
      reason = "low_signal_floor";
    } else if (n >= this._minLag + this._minCorrSamples) {
      const maxSearchLag = Math.min(this._maxLag, n - this._minCorrSamples);
      // Scan normalised autocorrelation across respiratory lags [minLag..maxSearchLag].
      let globalBestR = -1;
      // Store compactly via two-pass scan (zero allocation!).
      const lagCount = maxSearchLag - this._minLag + 1;
      if (lagCount >= 3) {
        // First pass: find global peak to set fundamental selection threshold.
        for (let lag = this._minLag; lag <= maxSearchLag; lag++) {
          const r = this._normalisedAutocorr(n, lag);
          if (r > globalBestR) globalBestR = r;
        }
        // Second pass: pick the earliest local maximum within FUNDAMENTAL_PEAK_RATIO of global peak.
        const threshold = Math.max(MIN_AUTOCORR_PEAK, globalBestR * FUNDAMENTAL_PEAK_RATIO);
        let prevR = this._normalisedAutocorr(n, this._minLag);
        let currR = this._normalisedAutocorr(n, this._minLag + 1);
        let chosenLag = -1;
        let chosenR = -1;
        let chosenPrev = 0;
        let chosenNext = 0;
        for (let lag = this._minLag + 1; lag < maxSearchLag; lag++) {
          const nextR = this._normalisedAutocorr(n, lag + 1);
          if (currR >= prevR && currR >= nextR && currR >= threshold) {
            chosenLag = lag;
            chosenR = currR;
            chosenPrev = prevR;
            chosenNext = nextR;
            break;
          }
          prevR = currR;
          currR = nextR;
        }
        if (chosenLag < 0 && globalBestR >= MIN_AUTOCORR_PEAK) {
          // Handle boundary maximum cleanly.
          for (let lag = this._minLag; lag <= maxSearchLag; lag++) {
            const r = this._normalisedAutocorr(n, lag);
            if (r >= threshold) {
              chosenLag = lag;
              chosenR = r;
              chosenPrev = lag > this._minLag ? this._normalisedAutocorr(n, lag - 1) : r;
              chosenNext = lag < maxSearchLag ? this._normalisedAutocorr(n, lag + 1) : r;
              break;
            }
          }
        }
        if (chosenLag > 0 && chosenR > 0) {
          const denom = chosenPrev - 2 * chosenR + chosenNext;
          const delta = Math.abs(denom) > 1e-12 ? Math.max(-0.5, Math.min(0.5, 0.5 * (chosenPrev - chosenNext) / denom)) : 0;
          const refinedLag = chosenLag + delta;
          const periodSec = refinedLag / this._envRateHz;
          const rClamped = Math.max(0, Math.min(0.9999, chosenR));
          snrDb = 10 * Math.log10(rClamped / Math.max(1 - rClamped, 1e-4));
          if (snrDb >= this._minSnrDb && periodSec >= MIN_PERIOD_SECONDS && periodSec <= MAX_PERIOD_SECONDS) {
            breathRateBpm = 60 / periodSec;
            // Single-cycle matched quadrature projection at omega = 2*pi / periodSec.
            const cycleSamples = Math.max(4, Math.min(n, Math.round(refinedLag)));
            const omegaStep = TWO_PI / refinedLag;
            let xCos = 0;
            let xSin = 0;
            for (let k = 0; k < cycleSamples; k++) {
              const s = this._workBuf[n - 1 - k];
              const angle = omegaStep * k;
              xCos += s * Math.cos(angle);
              xSin += s * Math.sin(angle);
            }
            phaseRad = wrapPhase(Math.atan2(xCos, -xSin));
            quality = Math.max(0, Math.min(1, rClamped));
            valid = true;
            reason = "locked";
          } else {
            reason = "low_periodicity_snr";
          }
        } else {
          reason = "no_periodic_breath";
        }
      }
    }

    this.port.postMessage({
      type: "breath_frame",
      frame: this._totalFrames,
      timestampSec: this._totalFrames / sampleRate,
      envelopeRms: rawRms,
      breathRateBpm,
      phaseRad,
      snrDb,
      quality,
      valid,
      reason,
      trustClass: valid ? "tier2_macro_control" : "tier3_observational",
    });
  }

  /**
   * Compute normalised Pearson autocorrelation over the newest correlation window.
   * @param {number} n Number of valid samples in `_workBuf`.
   * @param {number} lag Non-negative lag in envelope samples.
   * @returns {number} Normalised autocorrelation in [-1, 1].
   */
  _normalisedAutocorr(n, lag) {
    const windowLen = Math.min(n - lag, Math.round(12 * this._envRateHz));
    const startA = n - windowLen;
    const startB = startA - lag;
    let num = 0;
    let energyA = 0;
    let energyB = 0;
    for (let i = 0; i < windowLen; i++) {
      const a = this._workBuf[startA + i];
      const b = this._workBuf[startB + i];
      num += a * b;
      energyA += a * a;
      energyB += b * b;
    }
    const denom = Math.sqrt(energyA * energyB);
    return denom > 1e-18 ? num / denom : 0;
  }

  /**
   * Process one 128-frame audio render quantum from microphone channel 0.
   * @param {Float32Array[][]} inputs Input audio buffers (channel 0 microphone).
   * @param {Float32Array[][]} outputs Output audio buffers (kept strictly silent).
   * @returns {boolean} True while running, false after graceful stop.
   */
  process(inputs, outputs) {
    // Keep any connected output strictly silent so mic audio never echoes to speakers.
    for (let o = 0; o < outputs.length; o++) {
      for (let c = 0; c < outputs[o].length; c++) {
        outputs[o][c].fill(0);
      }
    }
    if (this._stopped) {
      if (!this._stopReported) {
        this._stopReported = true;
        this.port.postMessage({ type: "stopped", frame: this._totalFrames });
      }
      return false;
    }
    const channel = inputs[0]?.[0];
    const blockLen = channel ? channel.length : (outputs[0]?.[0]?.length ?? 128);
    if (channel) {
      const h = this._hpf;
      const l = this._lpf;
      let hz1 = this._hpfZ1;
      let hz2 = this._hpfZ2;
      let lz1 = this._lpfZ1;
      let lz2 = this._lpfZ2;
      for (let i = 0; i < blockLen; i++) {
        let raw = channel[i];
        if (!Number.isFinite(raw)) {
          this._hopInvalid = true;
          raw = 0;
        }
        if (Math.abs(raw) >= CLIP_THRESHOLD) this._hopClipCount++;
        const hp = h.b0 * raw + hz1;
        hz1 = h.b1 * raw - h.a1 * hp + hz2;
        hz2 = h.b2 * raw - h.a2 * hp;
        const bp = l.b0 * hp + lz1;
        lz1 = l.b1 * hp - l.a1 * bp + lz2;
        lz2 = l.b2 * hp - l.a2 * bp;
        this._hopSumSq += bp * bp;
        this._hopCount++;
        this._totalFrames++;
        if (this._hopCount >= this._hopSamples) {
          if (this._hopInvalid) {
            // Keep the frame clock, but let no part of the damaged hop enter the next estimate.
            this._resetState();
            hz1 = hz2 = lz1 = lz2 = 0;
            this._emitTelemetry(0, 0);
            continue;
          }
          const rms = Math.sqrt(this._hopSumSq / this._hopCount);
          const clipFrac = this._hopClipCount / this._hopCount;
          this._envSmooth = this._ringCount === 0
            ? rms
            : this._envSmooth + this._envAlpha * (rms - this._envSmooth);
          this._envRing[this._ringPos] = this._envSmooth;
          this._ringPos = (this._ringPos + 1) % this._ringLen;
          if (this._ringCount < this._ringLen) this._ringCount++;
          this._hopSumSq = 0;
          this._hopCount = 0;
          this._hopClipCount = 0;
          this._emitTelemetry(rms, clipFrac);
        }
      }
      this._hpfZ1 = hz1;
      this._hpfZ2 = hz2;
      this._lpfZ1 = lz1;
      this._lpfZ2 = lz2;
    } else {
      this._totalFrames += blockLen;
    }
    return true;
  }
}

registerProcessor("fluctara-breath-mic", FluctaraBreathMicProcessor);
