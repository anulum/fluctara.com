// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Breath Pacer Timeline (pure)
//
// Given a `BreathPattern` and the number of milliseconds since the
// session started, return a `BreathPosition` describing which phase
// (inhale / hold_in / exhale / hold_out) is active, how far into the
// phase and the cycle we are, and how much of the total session
// remains. Zero-duration phases are skipped rather than entered.

import type { BreathPattern, BreathPhaseId, BreathPhaseSpec, BreathPosition } from './types';

/** Ordered list of non-zero phases for a pattern. */
export function phaseSchedule(pattern: BreathPattern): BreathPhaseSpec[] {
	return (
		[
			{ id: 'inhale' as BreathPhaseId, durationSec: pattern.inhale },
			{ id: 'hold_in' as BreathPhaseId, durationSec: pattern.holdIn },
			{ id: 'exhale' as BreathPhaseId, durationSec: pattern.exhale },
			{ id: 'hold_out' as BreathPhaseId, durationSec: pattern.holdOut }
		] satisfies BreathPhaseSpec[]
	).filter((p) => p.durationSec > 0);
}

export function cycleDurationSec(pattern: BreathPattern): number {
	return (
		(pattern.inhale > 0 ? pattern.inhale : 0) +
		(pattern.holdIn > 0 ? pattern.holdIn : 0) +
		(pattern.exhale > 0 ? pattern.exhale : 0) +
		(pattern.holdOut > 0 ? pattern.holdOut : 0)
	);
}

/**
 * Compute the current position within a breath session.
 *
 * - `elapsedMs` is time since session start (pauses excluded by caller).
 * - `totalDurationSec` is the session wall-clock length. Once exceeded,
 *   `remainingSec` is zero and `phase` reports the final phase clamped
 *   at its end; callers should treat `remainingSec <= 0` as the
 *   signal to stop the session.
 *
 * Returns `null` when the pattern has zero total duration (no phases
 * to schedule) — caller should treat this as a malformed pattern.
 */
export function breathPositionAt(
	pattern: BreathPattern,
	elapsedMs: number,
	totalDurationSec: number
): BreathPosition | null {
	const cycleSec = cycleDurationSec(pattern);
	if (cycleSec <= 0) return null;
	const schedule = phaseSchedule(pattern);
	if (schedule.length === 0) return null;

	const clampedTotalSec = totalDurationSec > 0 ? totalDurationSec : cycleSec;
	const boundedElapsedSec = Math.min(Math.max(elapsedMs / 1000, 0), clampedTotalSec);
	const remainingSec = Math.max(0, clampedTotalSec - boundedElapsedSec);

	const cycleElapsedSec = boundedElapsedSec % cycleSec;
	const cycleIndex = Math.floor(boundedElapsedSec / cycleSec);

	// Walk the schedule summing durations until `cycleElapsedSec` falls
	// inside a phase. The loop always terminates on or before the last
	// phase because `cycleElapsedSec` is `< cycleSec` by construction.
	let offset = 0;
	let phaseIndex = schedule.length - 1;
	for (let i = 0; i < schedule.length - 1; i++) {
		if (cycleElapsedSec < offset + schedule[i].durationSec) {
			phaseIndex = i;
			break;
		}
		offset += schedule[i].durationSec;
	}
	const phase = schedule[phaseIndex];
	const phaseElapsedSec = cycleElapsedSec - offset;
	const phaseProgress =
		phase.durationSec > 0 ? phaseElapsedSec / phase.durationSec : 1;
	return {
		phase: phase.id,
		phaseIndex,
		phaseElapsedSec,
		phaseDurationSec: phase.durationSec,
		phaseProgress: clamp01(phaseProgress),
		cycleIndex,
		cycleElapsedSec,
		cycleDurationSec: cycleSec,
		totalElapsedSec: boundedElapsedSec,
		remainingSec
	};
}

/**
 * Amplitude envelope for a "breathing circle" visual.
 * inhale → expands 0 → 1 (eased)
 * hold_in → stays at 1
 * exhale → contracts 1 → 0 (eased)
 * hold_out → stays at 0
 *
 * Uses a raised-cosine ease so the motion feels natural rather than
 * linear. The return value is a scale factor in [0, 1] callers can
 * map to CSS `transform: scale(0.4 + 0.6 * v)` or similar.
 */
export function breathAmplitude(position: BreathPosition): number {
	switch (position.phase) {
		case 'inhale':
			return easedRamp(position.phaseProgress, 0, 1);
		case 'hold_in':
			return 1;
		case 'exhale':
			return easedRamp(position.phaseProgress, 1, 0);
		case 'hold_out':
			return 0;
	}
}

function easedRamp(progress: number, from: number, to: number): number {
	const p = clamp01(progress);
	const eased = 0.5 - 0.5 * Math.cos(Math.PI * p);
	return from + (to - from) * eased;
}

function clamp01(x: number): number {
	if (!Number.isFinite(x)) return 0;
	if (x <= 0) return 0;
	if (x >= 1) return 1;
	return x;
}
