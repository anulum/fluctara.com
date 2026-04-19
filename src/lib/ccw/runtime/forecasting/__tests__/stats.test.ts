// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Forecasting Stats Tests

import { describe, expect, it } from 'vitest';
import { ewma, linearTrend, movingAverage, project, zScore } from '../stats';
import type { TimeSeriesPoint } from '../types';

describe('movingAverage', () => {
	it('averages the last N samples', () => {
		expect(movingAverage([1, 2, 3, 4, 5], 3).value).toBeCloseTo(4, 6);
	});

	it('handles window larger than input', () => {
		const r = movingAverage([1, 2], 5);
		expect(r.samples).toBe(2);
		expect(r.value).toBeCloseTo(1.5, 6);
	});

	it('ignores non-finite entries', () => {
		const r = movingAverage([1, Number.NaN, 2, Infinity, 3], 5);
		expect(r.samples).toBe(3);
		expect(r.value).toBeCloseTo(2, 6);
	});

	it('empty input returns 0 samples, value=0', () => {
		expect(movingAverage([], 5)).toEqual({ window: 5, samples: 0, value: 0 });
	});

	it('window clamped to minimum 1', () => {
		expect(movingAverage([7], 0).value).toBe(7);
	});
});

describe('ewma', () => {
	it('seeds on the first finite sample', () => {
		expect(ewma([5], 0.5).value).toBe(5);
	});

	it('smooths towards the new sample', () => {
		const r = ewma([10, 20], 0.5);
		expect(r.value).toBeCloseTo(15, 6);
	});

	it('alpha clamped into (0, 1]', () => {
		expect(ewma([5, 10], 5).value).toBe(10); // alpha = 1 → fully reactive
		expect(ewma([5, 10], -1).alpha).toBeGreaterThan(0);
	});

	it('ignores non-finite samples', () => {
		expect(ewma([5, Number.NaN, 10], 1).value).toBe(10);
	});

	it('empty input yields 0', () => {
		expect(ewma([], 0.3).value).toBe(0);
	});
});

describe('linearTrend', () => {
	const makeLine = (count: number, slope: number, intercept: number): TimeSeriesPoint[] =>
		Array.from({ length: count }, (_, i) => ({
			timestamp: 1_000 * i,
			value: slope * i + intercept
		}));

	it('recovers slope / intercept for a perfect line', () => {
		const r = linearTrend(makeLine(10, 0.5, 1));
		expect(r.slope).toBeCloseTo(0.5, 6);
		expect(r.intercept).toBeCloseTo(1, 6);
		expect(r.rSquared).toBeCloseTo(1, 6);
	});

	it('rSquared drops with added noise', () => {
		const noisy: TimeSeriesPoint[] = makeLine(40, 1, 0).map((p, i) => ({
			...p,
			value: p.value + (i % 2 === 0 ? 5 : -5)
		}));
		const r = linearTrend(noisy);
		expect(r.rSquared).toBeGreaterThan(0);
		expect(r.rSquared).toBeLessThan(1);
	});

	it('empty / single-sample gives slope=0 intercept=first', () => {
		expect(linearTrend([]).slope).toBe(0);
		expect(linearTrend([{ timestamp: 0, value: 4 }]).slope).toBe(0);
		expect(linearTrend([{ timestamp: 0, value: 4 }]).intercept).toBe(4);
	});

	it('ignores non-finite samples', () => {
		const pts: TimeSeriesPoint[] = [
			{ timestamp: 0, value: 1 },
			{ timestamp: 1000, value: Number.NaN },
			{ timestamp: 2000, value: 3 }
		];
		const r = linearTrend(pts);
		expect(r.samples).toBe(2);
		expect(r.slope).toBeGreaterThan(0);
	});

	it('constant series has slope=0 and rSquared=1', () => {
		const flat: TimeSeriesPoint[] = Array.from({ length: 5 }, (_, i) => ({
			timestamp: 1_000 * i,
			value: 7
		}));
		const r = linearTrend(flat);
		expect(r.slope).toBeCloseTo(0, 6);
		expect(r.rSquared).toBeCloseTo(1, 6);
	});
});

describe('project', () => {
	const ramp: TimeSeriesPoint[] = Array.from({ length: 5 }, (_, i) => ({
		timestamp: 1_000 * i,
		value: i
	}));

	it('extrapolates `horizon` future samples from the trend', () => {
		const r = project(ramp, 3);
		expect(r).toHaveLength(3);
		expect(r[0].value).toBeCloseTo(5, 2);
		expect(r[1].value).toBeCloseTo(6, 2);
		expect(r[2].value).toBeCloseTo(7, 2);
	});

	it('uses the inter-sample gap by default', () => {
		const r = project(ramp, 2);
		expect(r[0].timestamp).toBe(ramp[ramp.length - 1].timestamp + 1000);
	});

	it('accepts a custom stepMs', () => {
		const r = project(ramp, 2, undefined, 500);
		expect(r[1].timestamp - r[0].timestamp).toBe(500);
	});

	it('empty input or horizon=0 returns []', () => {
		expect(project([], 5)).toEqual([]);
		expect(project(ramp, 0)).toEqual([]);
	});
});

describe('zScore', () => {
	it('reports signed distance from the sample mean', () => {
		const z = zScore([10, 20, 30, 40, 50], 10);
		expect(z).toBeLessThan(0);
	});

	it('returns 0 for < 2 samples', () => {
		expect(zScore([], 1)).toBe(0);
		expect(zScore([5], 10)).toBe(0);
	});

	it('returns 0 when all samples are identical', () => {
		expect(zScore([3, 3, 3, 3], 10)).toBe(0);
	});
});
