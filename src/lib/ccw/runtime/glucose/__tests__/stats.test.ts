// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Glucose Statistics Tests

import { describe, expect, it } from 'vitest';
import {
	estimatedA1c,
	hourlyProfile,
	summarise,
	timeInRange,
	toCsv
} from '../stats';
import type { GlucoseReading } from '../types';
import { STANDARD_RANGE_MG_DL, TIGHT_RANGE_MG_DL } from '../types';

function reading(value: number, timestamp = '2026-04-18T08:00:00Z'): GlucoseReading {
	return { value_mg_dl: value, timestamp };
}

describe('timeInRange', () => {
	it('buckets below / in / above the target range', () => {
		const readings: GlucoseReading[] = [
			reading(50),
			reading(80),
			reading(140),
			reading(200)
		];
		const tir = timeInRange(readings);
		expect(tir.samples).toBe(4);
		expect(tir.belowPct).toBe(25);
		expect(tir.inRangePct).toBe(50);
		expect(tir.abovePct).toBe(25);
	});

	it('empty input returns all-zero', () => {
		expect(timeInRange([])).toEqual({
			range: STANDARD_RANGE_MG_DL,
			belowPct: 0,
			inRangePct: 0,
			abovePct: 0,
			samples: 0
		});
	});

	it('skips non-finite readings', () => {
		const readings: GlucoseReading[] = [
			reading(120),
			{ value_mg_dl: Number.NaN, timestamp: '2026-04-18T08:00:00Z' }
		];
		expect(timeInRange(readings).samples).toBe(1);
	});

	it('accepts a custom range', () => {
		const readings = [reading(65), reading(100), reading(150)];
		const tir = timeInRange(readings, TIGHT_RANGE_MG_DL);
		// tight range: 63-140 → 65 in, 100 in, 150 above
		expect(tir.abovePct).toBeCloseTo(33.33, 1);
		expect(tir.inRangePct).toBeCloseTo(66.66, 1);
	});
});

describe('estimatedA1c (Nathan 2008)', () => {
	it('ADAG formula recovers reference values', () => {
		// mean=154 → A1c=(154+46.7)/28.7 ≈ 7.0
		expect(estimatedA1c(154)).toBeCloseTo(7.0, 1);
		// mean=183 → A1c ≈ 8.0
		expect(estimatedA1c(183)).toBeCloseTo(8.0, 1);
	});

	it('clamps out-of-distribution inputs', () => {
		expect(estimatedA1c(5)).toBe(4); // very low
		expect(estimatedA1c(400)).toBe(14); // very high
	});

	it('handles zero / negative / NaN', () => {
		expect(estimatedA1c(0)).toBe(0);
		expect(estimatedA1c(-5)).toBe(0);
		expect(estimatedA1c(Number.NaN)).toBe(0);
	});
});

describe('summarise', () => {
	it('reports min / max / mean / stdDev / variability', () => {
		const readings = [reading(90), reading(110), reading(130)];
		const s = summarise(readings);
		expect(s.samples).toBe(3);
		expect(s.mean).toBeCloseTo(110, 6);
		expect(s.min).toBe(90);
		expect(s.max).toBe(130);
		expect(s.stdDev).toBeGreaterThan(0);
		expect(s.variabilityPct).toBeCloseTo((s.stdDev / s.mean) * 100, 6);
		expect(s.estimatedA1cPct).toBeGreaterThan(4);
	});

	it('empty readings return all-zero summary', () => {
		const s = summarise([]);
		expect(s.samples).toBe(0);
		expect(s.mean).toBe(0);
		expect(s.stdDev).toBe(0);
		expect(s.estimatedA1cPct).toBe(0);
		expect(s.timeInRange.samples).toBe(0);
	});

	it('drops non-finite readings before reducing', () => {
		const readings: GlucoseReading[] = [
			reading(100),
			{ value_mg_dl: Number.NaN, timestamp: '2026-04-18T08:00:00Z' },
			reading(120)
		];
		expect(summarise(readings).samples).toBe(2);
	});

	it('time-in-range matches standalone helper', () => {
		const readings = [reading(50), reading(120), reading(200)];
		const s = summarise(readings);
		const tir = timeInRange(readings);
		expect(s.timeInRange).toEqual(tir);
	});
});

describe('hourlyProfile', () => {
	it('buckets readings by local hour', () => {
		const readings: GlucoseReading[] = [
			reading(90, '2026-04-18T08:15:00Z'),
			reading(110, '2026-04-18T08:45:00Z'),
			reading(120, '2026-04-18T10:20:00Z')
		];
		const bins = hourlyProfile(readings);
		expect(bins).toHaveLength(2);
		const hour8 = bins.find((b) => b.samples === 2);
		expect(hour8?.mean).toBeCloseTo(100, 1);
	});

	it('sorts bins by hour', () => {
		const readings: GlucoseReading[] = [
			reading(100, '2026-04-18T18:00:00Z'),
			reading(110, '2026-04-18T06:00:00Z'),
			reading(120, '2026-04-18T12:00:00Z')
		];
		const bins = hourlyProfile(readings);
		const hours = bins.map((b) => b.hour);
		expect(hours).toEqual([...hours].sort((a, b) => a - b));
	});

	it('skips unparseable timestamps', () => {
		const readings: GlucoseReading[] = [
			reading(100, 'not-a-date'),
			reading(110, '2026-04-18T08:00:00Z')
		];
		expect(hourlyProfile(readings)).toHaveLength(1);
	});

	it('empty list returns []', () => {
		expect(hourlyProfile([])).toEqual([]);
	});
});

describe('toCsv', () => {
	it('writes a header row and one line per reading', () => {
		const out = toCsv([
			reading(100, '2026-04-18T08:00:00Z'),
			{ value_mg_dl: 110, timestamp: '2026-04-18T08:15:00Z', device: 'dexcom' }
		]);
		expect(out.split('\n')).toHaveLength(3);
		expect(out.split('\n')[0]).toBe('timestamp,value_mg_dl,device');
	});

	it('escapes commas and quotes inside field values', () => {
		const out = toCsv([
			{ value_mg_dl: 120, timestamp: '2026,04,18', device: 'my "device"' }
		]);
		expect(out).toContain('"2026,04,18"');
		expect(out).toContain('"my ""device"""');
	});

	it('empty list returns just the header', () => {
		expect(toCsv([])).toBe('timestamp,value_mg_dl,device');
	});
});
