// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tactile stem signal bounds: passband, excursion ceiling and ramps
//
// The fixed limits every tactile stem obeys, whichever route plays it: the 25–80 Hz
// transducer passband and its sub-bass carrier, the hard -12 dBFS excursion ceiling and the
// WaveShaper curve that enforces it, the passive resonance-damping notch, the bounds of the
// bone-conduction delay and trim, and the 12 ms click-free parameter ramp.

/** Lower cutoff of the tactile transducer passband in hertz (infrasonic excursion guard). */
export const TACTILE_MIN_HZ = 25;

/** Upper cutoff of the 4th-order Linkwitz-Riley low-pass filter in hertz. */
export const TACTILE_MAX_HZ = 80;

/**
 * Centre carrier in hertz for sub-25 Hz rhythms so raised-cosine AM sidebands
 * `52.5 ± rhythmHz` remain strictly inside `(27.5, 77.5) Hz ⊂ [25, 80] Hz`.
 */
export const TACTILE_SUBBASS_CARRIER_HZ = 52.5;

/** Hard tactile amplitude ceiling in dBFS (`-12 dBFS`). */
export const TACTILE_CEILING_DBFS = -12;

/** Linear peak gain corresponding to {@link TACTILE_CEILING_DBFS} (`10^(-12/20) ≈ 0.251189`). */
export const TACTILE_CEILING_GAIN = Math.pow(10, TACTILE_CEILING_DBFS / 20);

/** Passive resonance-damping notch attenuation in decibels (`-3 dB`, strictly attenuating). */
export const RESONANCE_DAMPING_GAIN_DB = -3;

/** Quality factor of the passive resonance-damping peaking filter (`2.0`). */
export const RESONANCE_DAMPING_Q = 2;

/** Maximum caller-calibrated bone-conduction delay compensation in milliseconds (`20 ms`). */
export const MAX_BONE_CONDUCTION_DELAY_MS = 20;

/** Minimum passive bone-conduction trim attenuation in decibels (`-24 dB`). */
export const MIN_BONE_CONDUCTION_TRIM_DB = -24;

/** Odd lookup-table length for the hard `-12 dBFS` `WaveShaperNode` ceiling curve. */
export const TACTILE_CEILING_CURVE_SAMPLES = 8193;

/**
 * Build an odd-symmetric `WaveShaperNode` transfer curve that passes `[-c, +c]` linearly and
 * hard-clips every sample outside `[-c, +c]` to `±TACTILE_CEILING_GAIN` (`-12 dBFS`).
 *
 * Web Audio maps input `x ∈ [-1, 1]` linearly across `curve[0 .. N-1]` and clamps `|x| > 1` to
 * the endpoints, so `curve[i] = max(-c, min(c, x_i))` with `oversample = "none"` guarantees
 * `|y[n]| <= TACTILE_CEILING_GAIN` regardless of AM envelope products, FM glides or LR4
 * biquad step-response overshoot.
 *
 * @param samples Odd sample count (`>= 3`, defaults to `8193`) so `x = 0` maps to an exact `0` entry.
 * @returns `Float32Array` transfer curve bounded by `±TACTILE_CEILING_GAIN`.
 */
export function buildTactileCeilingCurve(
  samples: number = TACTILE_CEILING_CURVE_SAMPLES,
): Float32Array<ArrayBuffer> {
  const count = Math.max(3, Math.floor(samples) | 1);
  const ceiling = Math.fround(TACTILE_CEILING_GAIN);
  const curve = new Float32Array(new ArrayBuffer(count * Float32Array.BYTES_PER_ELEMENT));
  const half = (count - 1) / 2;
  for (let i = 0; i < count; i += 1) {
    const x = (i - half) / half;
    if (x <= -ceiling) curve[i] = -ceiling;
    else if (x >= ceiling) curve[i] = ceiling;
    else curve[i] = Math.fround(x);
  }
  return curve;
}

/** The shared default ceiling curve every tactile `WaveShaperNode` uses; never mutated. */
export const TACTILE_CEILING_CURVE = buildTactileCeilingCurve();

/** Click-free AudioParam ramp duration in seconds (`12 ms`). */
export const TACTILE_RAMP_S = 0.012;

/**
 * Clamp a gain or level to the unit interval `[0, 1]`.
 *
 * @param value Any number; a non-finite value is treated as silence.
 * @returns `value` limited to `[0, 1]`, or `0` when it is not finite.
 */
export function clampUnit(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}
