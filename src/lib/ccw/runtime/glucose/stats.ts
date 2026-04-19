// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Glucose Statistics (pure)
//
// Derivations match the 2019 International Consensus on Time in
// Range and the ADAG study (Nathan et al. 2008) for eA1c.

import type {
	GlucoseRange,
	GlucoseReading,
	GlucoseSummary,
	HourlyBin,
	TimeInRangeResult
} from './types';
import { STANDARD_RANGE_MG_DL } from './types';

function isFiniteReading(reading: GlucoseReading): boolean {
	return (
		typeof reading.value_mg_dl === 'number' &&
		Number.isFinite(reading.value_mg_dl)
	);
}

function parseHour(timestamp: string): number | null {
	const t = Date.parse(timestamp);
	if (!Number.isFinite(t)) return null;
	return new Date(t).getHours();
}

export function timeInRange(
	readings: ReadonlyArray<GlucoseReading>,
	range: GlucoseRange = STANDARD_RANGE_MG_DL
): TimeInRangeResult {
	const finite = readings.filter(isFiniteReading);
	const n = finite.length;
	if (n === 0) {
		return { range, belowPct: 0, inRangePct: 0, abovePct: 0, samples: 0 };
	}
	let below = 0;
	let inRange = 0;
	let above = 0;
	for (const r of finite) {
		if (r.value_mg_dl < range.low) below++;
		else if (r.value_mg_dl > range.high) above++;
		else inRange++;
	}
	return {
		range,
		belowPct: (below / n) * 100,
		inRangePct: (inRange / n) * 100,
		abovePct: (above / n) * 100,
		samples: n
	};
}

/**
 * ADAG-derived estimated A1c from the mean mg/dL glucose
 * (Nathan et al. 2008, Diabetes Care):
 *   eA1c% = (mean_mg_dL + 46.7) / 28.7
 * Range-clamped to [4, 14] to stop out-of-distribution values
 * showing up in the UI.
 */
export function estimatedA1c(meanMgDl: number): number {
	if (!Number.isFinite(meanMgDl) || meanMgDl <= 0) return 0;
	const raw = (meanMgDl + 46.7) / 28.7;
	return Math.max(4, Math.min(14, raw));
}

export function summarise(
	readings: ReadonlyArray<GlucoseReading>,
	range: GlucoseRange = STANDARD_RANGE_MG_DL
): GlucoseSummary {
	const finite = readings.filter(isFiniteReading);
	const n = finite.length;
	if (n === 0) {
		return {
			samples: 0,
			mean: 0,
			stdDev: 0,
			min: 0,
			max: 0,
			variabilityPct: 0,
			estimatedA1cPct: 0,
			timeInRange: timeInRange([], range)
		};
	}
	let sum = 0;
	let min = Number.POSITIVE_INFINITY;
	let max = Number.NEGATIVE_INFINITY;
	for (const r of finite) {
		sum += r.value_mg_dl;
		if (r.value_mg_dl < min) min = r.value_mg_dl;
		if (r.value_mg_dl > max) max = r.value_mg_dl;
	}
	const mean = sum / n;
	let variance = 0;
	for (const r of finite) variance += (r.value_mg_dl - mean) ** 2;
	variance /= n;
	const stdDev = Math.sqrt(variance);
	const variabilityPct = mean > 0 ? (stdDev / mean) * 100 : 0;
	return {
		samples: n,
		mean,
		stdDev,
		min,
		max,
		variabilityPct,
		estimatedA1cPct: estimatedA1c(mean),
		timeInRange: timeInRange(finite, range)
	};
}

/**
 * Bin readings by local hour-of-day. Empty hours are omitted so the
 * caller can decide how to render gaps.
 */
export function hourlyProfile(readings: ReadonlyArray<GlucoseReading>): HourlyBin[] {
	const buckets = new Map<number, number[]>();
	for (const r of readings) {
		if (!isFiniteReading(r)) continue;
		const hour = parseHour(r.timestamp);
		if (hour === null) continue;
		const bucket = buckets.get(hour) ?? [];
		bucket.push(r.value_mg_dl);
		buckets.set(hour, bucket);
	}
	return [...buckets.entries()]
		.sort((a, b) => a[0] - b[0])
		.map(([hour, values]) => ({
			hour,
			samples: values.length,
			mean: values.reduce((a, v) => a + v, 0) / values.length,
			min: Math.min(...values),
			max: Math.max(...values)
		}));
}

/**
 * Build a CSV string from a readings list. Columns: timestamp,
 * value_mg_dl, device. Escapes embedded commas / quotes.
 */
export function toCsv(readings: ReadonlyArray<GlucoseReading>): string {
	const escape = (value: string): string =>
		value.includes(',') || value.includes('"') || value.includes('\n')
			? `"${value.replace(/"/g, '""')}"`
			: value;
	const header = 'timestamp,value_mg_dl,device';
	const rows = readings.map(
		(r) =>
			`${escape(String(r.timestamp))},${r.value_mg_dl},${escape(String(r.device ?? ''))}`
	);
	return [header, ...rows].join('\n');
}
