// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Scene crossfade curves (pure).
//
// Ported from the legacy runtime's fade math. A scene boundary plays the
// outgoing scene through `complementaryFadeGain` and the incoming scene through
// `fadeGain`; for the raised-cosine curve the two are sin/cos of the same angle,
// so their squared gains sum to 1 — the summed acoustic power stays flat across
// the transition (a constant-power, click-free crossfade).

/** The fade shapes the timeline may request at a scene boundary. */
export type CrossfadeCurve = "linear" | "logarithmic" | "raised-cosine" | "hold";

/** Clamp a fade ratio to [0, 1]; non-finite input is treated as fully faded in. */
export function clamp01(x: number): number {
  if (!Number.isFinite(x)) return 1;
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  return x;
}

/** Linear ramp: `gain = p`. */
export function linearFade(p: number): number {
  return clamp01(p);
}

/**
 * Raised-cosine (equal-power) fade-in: `gain = sin(π·p/2)`. Paired with its
 * `cos(π·p/2)` outgoing counterpart it preserves summed power through the fade.
 */
export function raisedCosineFade(p: number): number {
  return Math.sin((Math.PI * clamp01(p)) / 2);
}

/**
 * Logarithmic fade — perceptually closer to constant loudness for small ratios.
 * Maps `20·log10(p)` into [0, 1] with a −40 dB floor (below p≈0.01 it clips to
 * 0); returns 1 at p=1.
 */
export function logarithmicFade(p: number): number {
  const c = clamp01(p);
  if (c === 0) return 0;
  const db = 20 * Math.log10(c);
  const FLOOR_DB = -40;
  if (db <= FLOOR_DB) return 0;
  return (db - FLOOR_DB) / -FLOOR_DB;
}

/** "Hold" — step from 0 to 1 at p=1. Used when a scene should not fade in. */
export function holdFade(p: number): number {
  return p >= 1 ? 1 : 0;
}

/** Incoming (fade-in) gain for a curve at progress `p` ∈ [0, 1]. */
export function fadeGain(curve: CrossfadeCurve, progress: number): number {
  switch (curve) {
    case "linear":
      return linearFade(progress);
    case "logarithmic":
      return logarithmicFade(progress);
    case "raised-cosine":
      return raisedCosineFade(progress);
    case "hold":
      return holdFade(progress);
  }
}

/** Outgoing (fade-out) gain that complements {@link fadeGain} for the same curve. */
export function complementaryFadeGain(
  curve: CrossfadeCurve,
  progress: number,
): number {
  const c = clamp01(progress);
  switch (curve) {
    case "linear":
      return 1 - c;
    case "logarithmic":
      return logarithmicFade(1 - c);
    case "raised-cosine":
      return Math.cos((Math.PI * c) / 2);
    case "hold":
      return c < 1 ? 1 : 0;
  }
}

/**
 * Sample a fade curve into `steps + 1` gain values across p ∈ [0, 1] inclusive.
 * The incoming side ({@link fadeGain}) feeds Web Audio's `setValueCurveAtTime`;
 * the outgoing side uses {@link complementaryFadeGain}. A curve table is exact
 * (no per-frame `linearRamp` approximation), so the constant-power property of
 * the raised-cosine pair survives into the scheduled crossfade.
 */
export function fadeCurveTable(
  curve: CrossfadeCurve,
  outgoing: boolean,
  steps = 64,
): Float32Array {
  const n = Math.max(1, Math.floor(steps));
  const table = new Float32Array(n + 1);
  for (let i = 0; i <= n; i++) {
    const p = i / n;
    table[i] = outgoing ? complementaryFadeGain(curve, p) : fadeGain(curve, p);
  }
  return table;
}

/**
 * Shortest fade a scene boundary may schedule, in seconds.
 *
 * A zero-length `setValueCurveAtTime` is not a fade at all, and a step between
 * two running oscillators clicks. The floor lives here beside the curves rather
 * than in the player because anything reconstructing the scheduled envelope —
 * the peak-headroom policy does — has to apply the same floor to agree with it.
 */
export const MIN_FADE_S = 0.02;

/**
 * Map a requested curve to the one a boundary actually schedules.
 *
 * "hold" means "do not fade in", which is honest at a session's start but at a
 * boundary between two running scenes it is a step, and a step clicks. Boundary
 * scheduling therefore substitutes the linear pair.
 */
export function audibleCurve(curve: CrossfadeCurve): CrossfadeCurve {
  return curve === "hold" ? "linear" : curve;
}
