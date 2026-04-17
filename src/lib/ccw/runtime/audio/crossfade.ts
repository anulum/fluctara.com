// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Scene Crossfade Curves (pure)
//
// Produce a gain ratio in [0, 1] for a fade-in at progress `p` (0 = start,
// 1 = complete). Callers apply `1 - ratio` to the outgoing scene to get
// a constant-power-ish crossfade when the outgoing + incoming curves
// are complementary.

import type { CrossfadeCurve } from './types';

function clamp01(x: number): number {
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
 * Logarithmic fade — perceptually closer to constant loudness for small
 * ratios. Uses `20 * log10(p)` mapped into [0, 1] with a floor of
 * -40 dB (i.e. below p≈0.01 the gain clips to 0). For p=1 returns 1.
 */
export function logarithmicFade(p: number): number {
	const c = clamp01(p);
	if (c === 0) return 0;
	const db = 20 * Math.log10(c);
	const FLOOR_DB = -40;
	if (db <= FLOOR_DB) return 0;
	return (db - FLOOR_DB) / -FLOOR_DB;
}

/**
 * Raised-cosine (a.k.a. equal-power) fade. `gain = sin(pi * p / 2)`.
 * Complementary with its `1 - cos(pi * p / 2)` counterpart on the
 * outgoing channel to preserve summed power through the crossfade.
 */
export function raisedCosineFade(p: number): number {
	const c = clamp01(p);
	return Math.sin((Math.PI * c) / 2);
}

/** "Hold" — step from 0 to 1 at p=1. Used when you want no fade. */
export function holdFade(p: number): number {
	return p >= 1 ? 1 : 0;
}

export function fadeGain(curve: CrossfadeCurve, progress: number): number {
	switch (curve) {
		case 'linear':
			return linearFade(progress);
		case 'logarithmic':
			return logarithmicFade(progress);
		case 'raised-cosine':
			return raisedCosineFade(progress);
		case 'hold':
			return holdFade(progress);
	}
}

/** Complementary outgoing gain for a fade-in. Used for constant-power crossfades. */
export function complementaryFadeGain(curve: CrossfadeCurve, progress: number): number {
	const c = clamp01(progress);
	switch (curve) {
		case 'linear':
			return 1 - c;
		case 'logarithmic':
			return logarithmicFade(1 - c);
		case 'raised-cosine':
			return Math.cos((Math.PI * c) / 2);
		case 'hold':
			return c < 1 ? 1 : 0;
	}
}
