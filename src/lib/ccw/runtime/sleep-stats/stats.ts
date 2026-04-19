// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Sleep Statistics (pure)
//
// Derives sleep debt, bedtime / waketime regularity, and per-stage
// distribution from a list of `SleepSession` records. Pure functions —
// no reactive state, no I/O.

import type {
	RegularityScore,
	SleepDebt,
	SleepSession,
	SleepStageId,
	StageDistribution
} from './types';
import {
	DEFAULT_TARGET_HOURS,
	HEALTHY_STAGE_FRACTIONS
} from './types';

function isValidSession(session: SleepSession): boolean {
	const start = Date.parse(session.startedAt);
	const end = Date.parse(session.endedAt);
	return Number.isFinite(start) && Number.isFinite(end) && end > start;
}

function durationHours(session: SleepSession): number {
	const start = Date.parse(session.startedAt);
	const end = Date.parse(session.endedAt);
	return (end - start) / 3_600_000;
}

/**
 * Total sleep vs target across the session set. A positive `debtHours`
 * means the subject is under-slept; a positive `surplusHours` means
 * they slept more than target (the two fields are mutually exclusive).
 */
export function sleepDebt(
	sessions: ReadonlyArray<SleepSession>,
	targetHoursPerNight: number = DEFAULT_TARGET_HOURS
): SleepDebt {
	const valid = sessions.filter(isValidSession);
	const nights = valid.length;
	const totalLogged = valid.reduce((sum, s) => sum + durationHours(s), 0);
	const totalTarget = nights * targetHoursPerNight;
	const delta = totalTarget - totalLogged;
	return {
		targetHoursPerNight,
		totalHoursLogged: totalLogged,
		totalHoursTarget: totalTarget,
		debtHours: Math.max(0, delta),
		surplusHours: Math.max(0, -delta),
		nightsCounted: nights
	};
}

/**
 * Decimal hour-of-day (0–24) for a timestamp using the local zone of
 * the runtime environment.
 */
function hourOfDay(timestamp: string): number {
	const t = Date.parse(timestamp);
	if (!Number.isFinite(t)) return Number.NaN;
	const d = new Date(t);
	return d.getHours() + d.getMinutes() / 60 + d.getSeconds() / 3600;
}

/**
 * Circular standard deviation in hours, treating the 24 h cycle as a
 * ring so a bedtime that oscillates around midnight (23:50 vs 00:10)
 * does not get scored as 11.7 h apart.
 */
function circularStdHours(hours: ReadonlyArray<number>): number {
	const finite = hours.filter((h) => Number.isFinite(h));
	if (finite.length === 0) return 0;
	let sinSum = 0;
	let cosSum = 0;
	for (const h of finite) {
		const theta = (h / 24) * 2 * Math.PI;
		sinSum += Math.sin(theta);
		cosSum += Math.cos(theta);
	}
	const r = Math.sqrt(sinSum * sinSum + cosSum * cosSum) / finite.length;
	if (r >= 1) return 0;
	const radStd = Math.sqrt(-2 * Math.log(r));
	return (radStd / (2 * Math.PI)) * 24;
}

/**
 * Regularity score: inverse of the combined bedtime + waketime
 * circular standard deviation. Perfect consistency → 100; a full
 * 12-hour spread → 0.
 */
export function regularityScore(
	sessions: ReadonlyArray<SleepSession>
): RegularityScore {
	const valid = sessions.filter(isValidSession);
	if (valid.length === 0) {
		return { samples: 0, bedtimeStdHours: 0, waketimeStdHours: 0, score: 0 };
	}
	const bedtimes = valid.map((s) => hourOfDay(s.startedAt));
	const waketimes = valid.map((s) => hourOfDay(s.endedAt));
	const bedStd = circularStdHours(bedtimes);
	const wakeStd = circularStdHours(waketimes);
	const combined = (bedStd + wakeStd) / 2;
	const score = Math.max(0, 100 - (combined / 6) * 100);
	return {
		samples: valid.length,
		bedtimeStdHours: bedStd,
		waketimeStdHours: wakeStd,
		score: Math.min(100, score)
	};
}

/**
 * Aggregate per-stage minutes across sessions and report each stage
 * as a fraction of the total tracked sleep time. Flags whether every
 * fraction lands in its healthy band (per NSF 2015 consensus).
 */
export function stageDistribution(
	sessions: ReadonlyArray<SleepSession>
): StageDistribution {
	const totals: Record<SleepStageId, number> = {
		wake: 0,
		n1: 0,
		n2: 0,
		n3: 0,
		rem: 0
	};
	for (const session of sessions) {
		const stages = session.stageMinutes;
		if (!stages) continue;
		for (const id of Object.keys(totals) as SleepStageId[]) {
			const value = stages[id];
			if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
				totals[id] += value;
			}
		}
	}
	const total = Object.values(totals).reduce((a, v) => a + v, 0);
	if (total === 0) {
		const zero: Record<SleepStageId, number> = {
			wake: 0,
			n1: 0,
			n2: 0,
			n3: 0,
			rem: 0
		};
		return { totalMinutes: 0, fractions: zero, withinRecommendedRange: false };
	}
	const fractions = {} as Record<SleepStageId, number>;
	let within = true;
	for (const id of Object.keys(totals) as SleepStageId[]) {
		const f = totals[id] / total;
		fractions[id] = f;
		const band = HEALTHY_STAGE_FRACTIONS[id];
		if (f < band.low || f > band.high) within = false;
	}
	return { totalMinutes: total, fractions, withinRecommendedRange: within };
}
