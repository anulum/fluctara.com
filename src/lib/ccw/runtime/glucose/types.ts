// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Glucose Types

export interface GlucoseReading {
	value_mg_dl: number;
	timestamp: string;
	device?: string;
}

export interface GlucoseRange {
	low: number;
	high: number;
}

export interface TimeInRangeResult {
	range: GlucoseRange;
	belowPct: number;
	inRangePct: number;
	abovePct: number;
	samples: number;
}

export interface GlucoseSummary {
	samples: number;
	mean: number;
	stdDev: number;
	min: number;
	max: number;
	variabilityPct: number;
	estimatedA1cPct: number;
	timeInRange: TimeInRangeResult;
}

export interface HourlyBin {
	hour: number;
	samples: number;
	mean: number;
	min: number;
	max: number;
}

/**
 * Standard CGM target range for non-diabetic adults per the 2019
 * International Consensus on Time in Range.
 */
export const STANDARD_RANGE_MG_DL: GlucoseRange = { low: 70, high: 180 };

/**
 * Tight CGM target range used in pregnancy / intensive control
 * studies.
 */
export const TIGHT_RANGE_MG_DL: GlucoseRange = { low: 63, high: 140 };
