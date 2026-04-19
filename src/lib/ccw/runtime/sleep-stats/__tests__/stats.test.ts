// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Sleep Statistics Tests

import { describe, expect, it } from 'vitest';
import { regularityScore, sleepDebt, stageDistribution } from '../stats';
import type { SleepSession } from '../types';

function session(
	startedAt: string,
	endedAt: string,
	stageMinutes?: SleepSession['stageMinutes']
): SleepSession {
	return { startedAt, endedAt, stageMinutes };
}

describe('sleepDebt', () => {
	it('zero debt when every night hits target', () => {
		const sessions = [
			session('2026-04-15T23:00:00Z', '2026-04-16T07:00:00Z'),
			session('2026-04-16T23:00:00Z', '2026-04-17T07:00:00Z')
		];
		const debt = sleepDebt(sessions, 8);
		expect(debt.debtHours).toBe(0);
		expect(debt.surplusHours).toBe(0);
		expect(debt.totalHoursLogged).toBe(16);
		expect(debt.nightsCounted).toBe(2);
	});

	it('reports positive debt under target', () => {
		const sessions = [
			session('2026-04-15T01:00:00Z', '2026-04-15T07:00:00Z'),
			session('2026-04-16T02:00:00Z', '2026-04-16T06:30:00Z')
		];
		const debt = sleepDebt(sessions, 8);
		expect(debt.debtHours).toBeGreaterThan(5);
		expect(debt.surplusHours).toBe(0);
	});

	it('reports surplus over target', () => {
		const sessions = [session('2026-04-15T23:00:00Z', '2026-04-16T09:00:00Z')];
		const debt = sleepDebt(sessions, 8);
		expect(debt.surplusHours).toBeCloseTo(2, 5);
		expect(debt.debtHours).toBe(0);
	});

	it('skips invalid timestamps', () => {
		const sessions = [
			session('not-a-date', '2026-04-16T07:00:00Z'),
			session('2026-04-16T23:00:00Z', 'also-not-a-date'),
			session('2026-04-17T23:00:00Z', '2026-04-17T22:00:00Z') // end before start
		];
		expect(sleepDebt(sessions).nightsCounted).toBe(0);
	});

	it('empty set returns zero totals', () => {
		const debt = sleepDebt([]);
		expect(debt.nightsCounted).toBe(0);
		expect(debt.totalHoursTarget).toBe(0);
		expect(debt.totalHoursLogged).toBe(0);
	});

	it('respects a custom target', () => {
		const sessions = [session('2026-04-15T23:00:00Z', '2026-04-16T06:00:00Z')];
		expect(sleepDebt(sessions, 7).debtHours).toBe(0);
		expect(sleepDebt(sessions, 9).debtHours).toBeCloseTo(2, 5);
	});
});

describe('regularityScore', () => {
	it('identical schedules score 100', () => {
		const sessions = Array.from({ length: 7 }, (_, i) => {
			const day = String(15 + i).padStart(2, '0');
			return session(`2026-04-${day}T23:00:00Z`, `2026-04-${String(16 + i).padStart(2, '0')}T07:00:00Z`);
		});
		const result = regularityScore(sessions);
		expect(result.samples).toBe(7);
		expect(result.bedtimeStdHours).toBeCloseTo(0, 5);
		expect(result.score).toBeCloseTo(100, 5);
	});

	it('wildly irregular schedules score lower', () => {
		const sessions = [
			session('2026-04-15T20:00:00Z', '2026-04-16T04:00:00Z'),
			session('2026-04-16T02:00:00Z', '2026-04-16T10:00:00Z'),
			session('2026-04-17T23:00:00Z', '2026-04-18T07:00:00Z')
		];
		const regular = regularityScore([
			session('2026-04-15T23:00:00Z', '2026-04-16T07:00:00Z'),
			session('2026-04-16T23:00:00Z', '2026-04-17T07:00:00Z')
		]);
		const irregular = regularityScore(sessions);
		expect(irregular.score).toBeLessThan(regular.score);
	});

	it('circular metric handles midnight crossover', () => {
		// 23:50 one night, 00:10 the next should read as 0.2 h spread,
		// not 11.7 h.
		const sessions = [
			session('2026-04-15T23:50:00Z', '2026-04-16T07:50:00Z'),
			session('2026-04-17T00:10:00Z', '2026-04-17T08:10:00Z')
		];
		expect(regularityScore(sessions).bedtimeStdHours).toBeLessThan(1);
	});

	it('empty set returns samples=0 score=0', () => {
		expect(regularityScore([])).toEqual({
			samples: 0,
			bedtimeStdHours: 0,
			waketimeStdHours: 0,
			score: 0
		});
	});
});

describe('stageDistribution', () => {
	it('aggregates fractions across sessions', () => {
		const sessions: SleepSession[] = [
			{
				startedAt: '2026-04-15T23:00:00Z',
				endedAt: '2026-04-16T07:00:00Z',
				stageMinutes: { wake: 20, n1: 30, n2: 250, n3: 90, rem: 90 }
			},
			{
				startedAt: '2026-04-16T23:00:00Z',
				endedAt: '2026-04-17T07:00:00Z',
				stageMinutes: { wake: 10, n1: 40, n2: 270, n3: 80, rem: 100 }
			}
		];
		const dist = stageDistribution(sessions);
		expect(dist.totalMinutes).toBe(980);
		expect(dist.fractions.n2).toBeCloseTo(520 / 980, 3);
		expect(dist.fractions.rem).toBeCloseTo(190 / 980, 3);
	});

	it('missing stageMinutes is skipped', () => {
		const dist = stageDistribution([
			{ startedAt: '2026-04-15T23:00:00Z', endedAt: '2026-04-16T07:00:00Z' }
		]);
		expect(dist.totalMinutes).toBe(0);
		expect(dist.withinRecommendedRange).toBe(false);
	});

	it('flags ranges above the healthy band as non-recommended', () => {
		const dist = stageDistribution([
			{
				startedAt: '2026-04-15T23:00:00Z',
				endedAt: '2026-04-16T07:00:00Z',
				stageMinutes: { wake: 60, n1: 60, n2: 240, n3: 30, rem: 90 }
			}
		]);
		// 60/480 wake = 12.5%, well above 8% band → flagged
		expect(dist.withinRecommendedRange).toBe(false);
	});

	it('flags a healthy distribution as within range', () => {
		const dist = stageDistribution([
			{
				startedAt: '2026-04-15T23:00:00Z',
				endedAt: '2026-04-16T07:00:00Z',
				stageMinutes: { wake: 15, n1: 25, n2: 240, n3: 90, rem: 110 }
			}
		]);
		expect(dist.withinRecommendedRange).toBe(true);
	});

	it('ignores non-finite / negative stage entries', () => {
		const dist = stageDistribution([
			{
				startedAt: '2026-04-15T23:00:00Z',
				endedAt: '2026-04-16T07:00:00Z',
				stageMinutes: {
					n2: 240,
					rem: Number.NaN,
					n3: -5
				} as unknown as Record<'n2' | 'rem' | 'n3', number>
			}
		]);
		expect(dist.totalMinutes).toBe(240);
		expect(dist.fractions.n2).toBe(1);
	});
});
