// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Sleep Statistics Types

export type SleepStageId = 'wake' | 'rem' | 'n1' | 'n2' | 'n3';

export interface SleepSession {
	id?: string;
	startedAt: string; // ISO timestamp of sleep onset
	endedAt: string; // ISO timestamp of wake
	stageMinutes?: Partial<Record<SleepStageId, number>>;
}

export interface SleepDebt {
	targetHoursPerNight: number;
	totalHoursLogged: number;
	totalHoursTarget: number;
	debtHours: number; // positive = sleep deficit
	surplusHours: number; // positive = slept more than target
	nightsCounted: number;
}

export interface RegularityScore {
	samples: number;
	bedtimeStdHours: number;
	waketimeStdHours: number;
	score: number; // 0-100, 100 = perfectly regular
}

export interface StageDistribution {
	totalMinutes: number;
	fractions: Record<SleepStageId, number>;
	withinRecommendedRange: boolean;
}

export const DEFAULT_TARGET_HOURS = 8;

/**
 * Healthy adult stage-fraction ranges per the 2015 NSF consensus.
 * Tolerant boundaries so a person logging via a consumer wearable
 * still gets a `withinRecommendedRange=true` when most nights are OK.
 */
export const HEALTHY_STAGE_FRACTIONS: Record<
	SleepStageId,
	{ low: number; high: number }
> = {
	wake: { low: 0, high: 0.08 },
	n1: { low: 0.02, high: 0.1 },
	n2: { low: 0.4, high: 0.6 },
	n3: { low: 0.13, high: 0.23 },
	rem: { low: 0.2, high: 0.25 }
};
