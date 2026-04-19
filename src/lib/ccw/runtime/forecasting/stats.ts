// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Time-Series Statistical Helpers (pure)
//
// Each function is pure and operates on `TimeSeriesPoint[]` or plain
// number arrays. The slightly awkward windowing lives here so the
// facade does not have to re-implement it.

import type {
	ExponentialSmoothingResult,
	LinearTrendResult,
	MovingAverageResult,
	TimeSeriesPoint
} from './types';

export function isFinite(value: unknown): value is number {
	return typeof value === 'number' && Number.isFinite(value);
}

/**
 * Rolling mean over the last `window` samples. Ignores non-finite
 * values. Returns 0 when no finite samples exist.
 */
export function movingAverage(
	values: ReadonlyArray<number>,
	window: number
): MovingAverageResult {
	const w = Math.max(1, Math.floor(window));
	const slice = values.slice(-w).filter(isFinite);
	if (slice.length === 0) return { window: w, samples: 0, value: 0 };
	const sum = slice.reduce((acc, v) => acc + v, 0);
	return { window: w, samples: slice.length, value: sum / slice.length };
}

/**
 * Exponentially weighted moving average with smoothing factor
 * `alpha ∈ (0, 1]`. Higher α reacts faster; lower α smooths more.
 * First finite sample seeds the state; subsequent finite samples
 * update `s := α·x + (1-α)·s`.
 */
export function ewma(
	values: ReadonlyArray<number>,
	alpha: number
): ExponentialSmoothingResult {
	const a = Math.max(0.001, Math.min(1, alpha));
	let state: number | null = null;
	for (const v of values) {
		if (!isFinite(v)) continue;
		state = state === null ? v : a * v + (1 - a) * state;
	}
	return { alpha: a, value: state ?? 0 };
}

/**
 * Ordinary-least-squares linear fit `y = slope · x + intercept` over
 * `TimeSeriesPoint`s. `x` is seconds-since-earliest-sample so the
 * slope has units of `value-per-second`. Reports r² to indicate fit
 * quality; r² ∈ [0, 1] where 1 is a perfect line.
 */
export function linearTrend(points: ReadonlyArray<TimeSeriesPoint>): LinearTrendResult {
	const finite = points.filter((p) => isFinite(p.value) && isFinite(p.timestamp));
	const n = finite.length;
	if (n < 2) return { slope: 0, intercept: finite[0]?.value ?? 0, rSquared: 0, samples: n };

	const t0 = finite[0].timestamp;
	let sumX = 0;
	let sumY = 0;
	let sumXX = 0;
	let sumXY = 0;
	let sumYY = 0;
	for (const p of finite) {
		const x = (p.timestamp - t0) / 1000; // seconds
		const y = p.value;
		sumX += x;
		sumY += y;
		sumXX += x * x;
		sumXY += x * y;
		sumYY += y * y;
	}
	const meanX = sumX / n;
	const meanY = sumY / n;
	const denom = sumXX - n * meanX * meanX;
	const slope = denom === 0 ? 0 : (sumXY - n * meanX * meanY) / denom;
	const intercept = meanY - slope * meanX;
	const ssTot = sumYY - n * meanY * meanY;
	const ssRes = finite.reduce((acc, p) => {
		const x = (p.timestamp - t0) / 1000;
		const predicted = slope * x + intercept;
		return acc + (p.value - predicted) ** 2;
	}, 0);
	const rSquared = ssTot <= 0 ? 1 : Math.max(0, 1 - ssRes / ssTot);
	return { slope, intercept, rSquared, samples: n };
}

/**
 * Extrapolate `horizon` evenly-spaced future samples from the last
 * observed timestamp using a linear trend. `stepMs` defaults to the
 * mean gap between the last two samples (or 1 000 ms if unknown).
 */
export function project(
	points: ReadonlyArray<TimeSeriesPoint>,
	horizon: number,
	trend?: LinearTrendResult,
	stepMs?: number
): TimeSeriesPoint[] {
	const n = points.length;
	if (n === 0 || horizon <= 0) return [];
	const fit = trend ?? linearTrend(points);
	const last = points[n - 1];
	const gap =
		stepMs ??
		(n >= 2 ? Math.max(1, last.timestamp - points[n - 2].timestamp) : 1000);
	const t0 = points[0].timestamp;
	const out: TimeSeriesPoint[] = [];
	for (let k = 1; k <= horizon; k++) {
		const ts = last.timestamp + k * gap;
		const xSec = (ts - t0) / 1000;
		out.push({ timestamp: ts, value: fit.slope * xSec + fit.intercept });
	}
	return out;
}

/**
 * Standard z-score of `value` against the sample's mean + std-dev.
 * Returns 0 when fewer than two finite samples exist.
 */
export function zScore(values: ReadonlyArray<number>, value: number): number {
	const finite = values.filter(isFinite);
	if (finite.length < 2) return 0;
	const mean = finite.reduce((a, v) => a + v, 0) / finite.length;
	const variance =
		finite.reduce((a, v) => a + (v - mean) ** 2, 0) / (finite.length - 1);
	const sd = Math.sqrt(variance);
	if (sd === 0) return 0;
	return (value - mean) / sd;
}
