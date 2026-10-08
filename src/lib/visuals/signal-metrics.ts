// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Digital signal units and declared spectral band measurements
import type { StereoSignalSnapshot } from "./signal-observer";

/** Explicit channel choice; stereo analysis preserves independent channels. */
export type SignalChannel = "left" | "right";

/** Measurements of a native readout, without acoustic or medical interpretation. */
export interface SignalMetrics {
  /** RMS of the selected waveform in digital full-scale fractions. */
  readonly rms: number;
  /** Maximum absolute selected-channel sample in digital full-scale fractions. */
  readonly peak: number;
  /** Strongest finite native spectrum bin frequency, or null for silence. */
  readonly peakHz: number | null;
  /** Selected native spectrum's strongest bin, in analyser dB. */
  readonly peakDb: number;
  /** Normalised stereo sample correlation, or null when either channel is silent. */
  readonly correlation: number | null;
  /** Relative right-minus-left phase at the selected peak bin, or null for silence. */
  readonly relativePhaseRad: number | null;
  /** Sum of squared linear native FFT magnitudes in the selected half-open Hz band. */
  readonly bandEnergy: number;
  /** Native frequency spacing in Hz per bin. */
  readonly binWidthHz: number;
  /** Window duration in milliseconds. */
  readonly windowMs: number;
}

/** Project an observed time window onto one native FFT bin without computing another FFT. */
function binPhase(samples: Float32Array, bin: number): number {
  let real = 0, imaginary = 0;
  for (let i = 0; i < samples.length; i++) {
    const angle = 2 * Math.PI * bin * i / samples.length;
    real += samples[i] * Math.cos(angle); imaginary -= samples[i] * Math.sin(angle);
  }
  return Math.atan2(imaginary, real);
}

/**
 * Measure actual samples and native bins; the band includes lower and excludes upper Hz.
 * @param snapshot Native stereo window and Blackman spectrum with no temporal smoothing.
 * @param channel Explicit selected channel; anti-phase stereo is never downmixed.
 * @param lowerHz Inclusive lower frequency boundary.
 * @param upperHz Exclusive upper frequency boundary, bounded by Nyquist.
 * @returns Digital measurements; absent signal has no fabricated peak or relative phase.
 * @throws RangeError For a nonfinite, inverted, negative or out-of-Nyquist band.
 */
export function measureSignal(snapshot: StereoSignalSnapshot, channel: SignalChannel,
  lowerHz: number, upperHz: number): SignalMetrics {
  if (!Number.isFinite(lowerHz) || !Number.isFinite(upperHz) || lowerHz < 0 ||
      upperHz <= lowerHz || upperHz > snapshot.sampleRateHz / 2) throw new RangeError("Choose a band within 0 Hz and Nyquist.");
  const samples = channel === "left" ? snapshot.left : snapshot.right;
  const spectrum = channel === "left" ? snapshot.leftDb : snapshot.rightDb;
  let sum = 0, peak = 0, leftPower = 0, rightPower = 0, product = 0;
  for (let i = 0; i < samples.length; i++) {
    sum += samples[i] ** 2; peak = Math.max(peak, Math.abs(samples[i]));
    leftPower += snapshot.left[i] ** 2; rightPower += snapshot.right[i] ** 2;
    product += snapshot.left[i] * snapshot.right[i];
  }
  const binWidthHz = snapshot.sampleRateHz / snapshot.fftSize;
  let peakBin = -1, peakDb = -Infinity, bandEnergy = 0;
  for (let bin = 0; bin < spectrum.length; bin++) {
    const db = spectrum[bin];
    if (Number.isFinite(db) && db > peakDb) { peakDb = db; peakBin = bin; }
    const hz = bin * binWidthHz;
    if (Number.isFinite(db) && hz >= lowerHz && hz < upperHz) bandEnergy += 10 ** (db / 10);
  }
  const bothPresent = leftPower > 0 && rightPower > 0;
  let relativePhaseRad: number | null = null;
  if (bothPresent && peakBin >= 0) {
    const difference = binPhase(snapshot.right, peakBin) - binPhase(snapshot.left, peakBin);
    relativePhaseRad = Math.atan2(Math.sin(difference), Math.cos(difference));
  }
  return { rms: Math.sqrt(sum / samples.length), peak, peakDb,
    peakHz: peakBin < 0 ? null : peakBin * binWidthHz,
    correlation: bothPresent ? Math.max(-1, Math.min(1, product / Math.sqrt(leftPower * rightPower))) : null,
    relativePhaseRad, bandEnergy, binWidthHz, windowMs: snapshot.fftSize / snapshot.sampleRateHz * 1000 };
}
