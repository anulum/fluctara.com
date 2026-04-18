// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Cross-Modal Master Phase Clock (pure)
//
// Compute the phase of an oscillator at a given wall-clock time.
// `phaseAt` maps `t` (ms since startedAt) to `[0, 2π)` using
// `ω = 2π × frequencyHz`. `phaseDelta` gives the shortest signed
// angular distance between two phases in `(-π, π]` — the sign
// tells the caller whether a modality is leading or lagging the
// master.

import { PHASE_LOCK_TOLERANCE_RAD, TWO_PI, type SyncQuality } from './types';

/**
 * Wrap any angle into `[0, 2π)` for consistent phase comparisons.
 */
export function wrapPhase(rad: number): number {
	if (!Number.isFinite(rad)) return 0;
	const mod = rad % TWO_PI;
	return mod < 0 ? mod + TWO_PI : mod;
}

/**
 * Shortest signed difference between two phases, in `(-π, π]`.
 * Positive → `a` leads `b`; negative → `a` lags `b`.
 */
export function phaseDelta(a: number, b: number): number {
	const diff = wrapPhase(a - b);
	return diff > Math.PI ? diff - TWO_PI : diff;
}

/**
 * Absolute phase (rad) at time `tMs` for an oscillator of `frequencyHz`
 * started at `startedAtMs` with an optional constant offset.
 */
export function phaseAt(
	frequencyHz: number,
	startedAtMs: number,
	tMs: number,
	offsetRad: number = 0
): number {
	if (frequencyHz <= 0) return wrapPhase(offsetRad);
	const seconds = Math.max(0, (tMs - startedAtMs) / 1000);
	return wrapPhase(TWO_PI * frequencyHz * seconds + offsetRad);
}

/**
 * Detect whether the observed phase of an oscillator crossed zero
 * between two successive samples. Used to drive the pulse callback.
 *
 * `prevPhase` and `nextPhase` must be in `[0, 2π)`. Returns `true`
 * when the phase wrapped (next < prev), which only happens at the
 * zero crossing once per cycle for monotonic time.
 */
export function crossedZero(prevPhase: number, nextPhase: number): boolean {
	return nextPhase < prevPhase;
}

/**
 * Convert an absolute phase-delta magnitude into a qualitative label.
 */
export function qualityFor(deltaMagRad: number): SyncQuality {
	if (!Number.isFinite(deltaMagRad)) return 'idle';
	if (deltaMagRad <= PHASE_LOCK_TOLERANCE_RAD) return 'locked';
	if (deltaMagRad <= PHASE_LOCK_TOLERANCE_RAD * 4) return 'searching';
	return 'drift';
}

/**
 * Number of whole cycles elapsed since `startedAt`. Useful for
 * bookkeeping per-modality pulse counts independent of the running
 * phase value.
 */
export function cyclesElapsed(
	frequencyHz: number,
	startedAtMs: number,
	tMs: number
): number {
	if (frequencyHz <= 0) return 0;
	const seconds = Math.max(0, (tMs - startedAtMs) / 1000);
	return Math.floor(seconds * frequencyHz);
}
