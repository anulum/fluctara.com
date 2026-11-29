// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Monaural Beat & Spatial-AM TypeScript Parity Helpers

/**
 * Generate a coherent stereo monaural beat matching Rust `MonauralBeatGenerator`
 * (`0.5 * amplitude * (sin(2*pi*(fc - fb/2)*t) + sin(2*pi*(fc + fb/2)*t))`).
 */
export function generateMonauralBeat(
  sampleRateHz: number,
  carrierHz: number,
  beatHz: number,
  amplitude: number,
  numFrames: number,
): {
  /** Samples for the left speaker. */
  left: Float32Array;
  /** Samples for the right speaker. */
  right: Float32Array;
} {
  const nyquist = 0.5 * sampleRateHz;
  if (
    !Number.isFinite(sampleRateHz) ||
    sampleRateHz < 8000 ||
    sampleRateHz > 192000 ||
    !Number.isFinite(carrierHz) ||
    !Number.isFinite(beatHz) ||
    !Number.isFinite(amplitude) ||
    beatHz < 0 ||
    beatHz > 100 ||
    carrierHz - 0.5 * beatHz < 20 ||
    carrierHz + 0.5 * beatHz >= nyquist ||
    amplitude < 0 ||
    amplitude > 1 ||
    !Number.isInteger(numFrames) ||
    numFrames < 0
  ) {
    throw new RangeError("Invalid monaural beat synthesis parameters.");
  }
  const tau = Math.PI * 2;
  const invSr = 1 / sampleRateHz;
  const f1 = carrierHz - 0.5 * beatHz;
  const f2 = carrierHz + 0.5 * beatHz;
  const left = new Float32Array(numFrames);
  const right = new Float32Array(numFrames);
  let p1 = 0;
  let p2 = 0;
  for (let i = 0; i < numFrames; i++) {
    const sample = Math.fround(0.5 * amplitude * (Math.sin(p1) + Math.sin(p2)));
    left[i] = sample;
    right[i] = sample;
    p1 = (p1 + tau * f1 * invSr) % tau;
    p2 = (p2 + tau * f2 * invSr) % tau;
  }
  return { left, right };
}

/**
 * Apply phase-locked raised-cosine `Spatial-AM` envelope modulation matching
 * Rust `SpatialAmProcessor::process_stereo_in_place`.
 */
export function applySpatialAm(
  left: Float32Array,
  right: Float32Array,
  sampleRateHz: number,
  modHz: number,
  depth: number,
  interauralPhaseOffsetRad = 0,
): {
  /** Left channel with spatial modulation applied. */
  left: Float32Array;
  /** Right channel with spatial modulation applied. */
  right: Float32Array;
} {
  if (
    left.length !== right.length ||
    !Number.isFinite(sampleRateHz) ||
    sampleRateHz < 8000 ||
    sampleRateHz > 192000 ||
    !Number.isFinite(modHz) ||
    modHz < 0.1 ||
    modHz > 100 ||
    !Number.isFinite(depth) ||
    depth < 0 ||
    depth > 1 ||
    !Number.isFinite(interauralPhaseOffsetRad) ||
    Math.abs(interauralPhaseOffsetRad) > Math.PI
  ) {
    throw new RangeError("Invalid Spatial-AM modulation parameters.");
  }
  const tau = Math.PI * 2;
  const invSr = 1 / sampleRateHz;
  const outL = new Float32Array(left.length);
  const outR = new Float32Array(right.length);
  let phase = 0;
  for (let i = 0; i < left.length; i++) {
    const envL = 1 - depth + depth * 0.5 * (1 + Math.cos(phase));
    const envR = 1 - depth + depth * 0.5 * (1 + Math.cos(phase + interauralPhaseOffsetRad));
    outL[i] = Math.fround(left[i] * envL);
    outR[i] = Math.fround(right[i] * envR);
    phase = (phase + tau * modHz * invSr) % tau;
  }
  return { left: outL, right: outR };
}
