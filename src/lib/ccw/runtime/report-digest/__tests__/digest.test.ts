// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Report Digest Tests

import { describe, expect, it } from 'vitest';
import {
	classifySchedule,
	normaliseReport,
	reportsToCsv,
	summariseReports
} from '../digest';
import type { ReportRecord, ScheduleRecord } from '../types';

const NOW = Date.parse('2026-04-18T12:00:00Z');

function report(overrides: Partial<ReportRecord> & { id: string; type: string; status: ReportRecord['status'] }): ReportRecord {
	return {
		id: overrides.id,
		type: overrides.type,
		status: overrides.status,
		createdAt: overrides.createdAt,
		completedAt: overrides.completedAt
	};
}

describe('summariseReports', () => {
	it('counts by status exactly once', () => {
		const digest = summariseReports(
			[
				report({ id: '1', type: 'clinical', status: 'complete' }),
				report({ id: '2', type: 'clinical', status: 'pending' }),
				report({ id: '3', type: 'progress', status: 'complete' }),
				report({ id: '4', type: 'progress', status: 'failed' })
			],
			NOW
		);
		expect(digest.total).toBe(4);
		expect(digest.byStatus.complete).toBe(2);
		expect(digest.byStatus.pending).toBe(1);
		expect(digest.byStatus.failed).toBe(1);
	});

	it('completion rate = complete / total', () => {
		const digest = summariseReports(
			[
				report({ id: '1', type: 'x', status: 'complete' }),
				report({ id: '2', type: 'x', status: 'complete' }),
				report({ id: '3', type: 'x', status: 'pending' }),
				report({ id: '4', type: 'x', status: 'failed' })
			],
			NOW
		);
		expect(digest.completionRate).toBeCloseTo(0.5, 5);
	});

	it('stale = non-complete reports older than STALE_DAYS', () => {
		const digest = summariseReports(
			[
				report({ id: '1', type: 'x', status: 'complete', createdAt: '2026-04-01T00:00:00Z' }),
				report({ id: '2', type: 'x', status: 'pending', createdAt: '2026-04-01T00:00:00Z' }),
				report({ id: '3', type: 'x', status: 'pending', createdAt: '2026-04-17T00:00:00Z' })
			],
			NOW
		);
		expect(digest.staleCount).toBe(1); // only the old pending counts
	});

	it('avgAgeDays ignores reports without a parseable createdAt', () => {
		const digest = summariseReports(
			[
				report({ id: '1', type: 'x', status: 'complete', createdAt: '2026-04-17T00:00:00Z' }),
				report({ id: '2', type: 'x', status: 'complete' }) // no createdAt
			],
			NOW
		);
		expect(digest.avgAgeDays).toBeCloseTo(1.5, 1);
	});

	it('byType sorts by count desc then type asc', () => {
		const digest = summariseReports(
			[
				report({ id: '1', type: 'zz', status: 'complete' }),
				report({ id: '2', type: 'aa', status: 'complete' }),
				report({ id: '3', type: 'aa', status: 'failed' })
			],
			NOW
		);
		expect(digest.byType.map((t) => t.type)).toEqual(['aa', 'zz']);
		expect(digest.byType[0].completeCount).toBe(1);
	});

	it('mostRecent = smallest age, oldest = largest', () => {
		const digest = summariseReports(
			[
				report({ id: 'old', type: 'x', status: 'complete', createdAt: '2026-03-01T00:00:00Z' }),
				report({ id: 'new', type: 'x', status: 'complete', createdAt: '2026-04-17T12:00:00Z' })
			],
			NOW
		);
		expect(digest.mostRecent?.id).toBe('new');
		expect(digest.oldest?.id).toBe('old');
	});

	it('empty input returns fully-zeroed digest', () => {
		const digest = summariseReports([], NOW);
		expect(digest.total).toBe(0);
		expect(digest.completionRate).toBe(0);
		expect(digest.avgAgeDays).toBe(0);
		expect(digest.mostRecent).toBeUndefined();
		expect(digest.oldest).toBeUndefined();
		expect(digest.byType).toEqual([]);
	});
});

describe('classifySchedule', () => {
	const S = (o: Partial<ScheduleRecord> & { id: string }): ScheduleRecord => ({ id: o.id, type: o.type, frequency: o.frequency, active: o.active });

	it('identifies hourly / daily / weekly / monthly', () => {
		expect(classifySchedule(S({ id: '1', frequency: 'hourly' })).period).toBe('hourly');
		expect(classifySchedule(S({ id: '2', frequency: 'daily' })).period).toBe('daily');
		expect(classifySchedule(S({ id: '3', frequency: 'weekly' })).period).toBe('weekly');
		expect(classifySchedule(S({ id: '4', frequency: 'monthly' })).period).toBe('monthly');
	});

	it('substring forms work too ("every day", "per week")', () => {
		expect(classifySchedule(S({ id: '1', frequency: 'every day' })).period).toBe('daily');
		expect(classifySchedule(S({ id: '2', frequency: 'per week' })).period).toBe('weekly');
	});

	it('missing / unrecognised frequency → unknown', () => {
		expect(classifySchedule(S({ id: '1' })).period).toBe('unknown');
		expect(classifySchedule(S({ id: '2', frequency: 'bimonthly' })).period).toBe('unknown');
	});

	it('warns when an active schedule has an unknown frequency', () => {
		const out = classifySchedule(S({ id: 's1', frequency: 'bimonthly', active: true }));
		expect(out.warning).toContain('bimonthly');
	});

	it('does not warn when the schedule is paused', () => {
		const out = classifySchedule(S({ id: 's1', frequency: 'bimonthly', active: false }));
		expect(out.warning).toBeUndefined();
	});

	it('periodMinutes matches the canonical map', () => {
		expect(classifySchedule(S({ id: '1', frequency: 'hourly' })).periodMinutes).toBe(60);
		expect(classifySchedule(S({ id: '2', frequency: 'daily' })).periodMinutes).toBe(1440);
		expect(classifySchedule(S({ id: '3', frequency: 'weekly' })).periodMinutes).toBe(10080);
		expect(classifySchedule(S({ id: '4', frequency: 'monthly' })).periodMinutes).toBe(43200);
	});
});

describe('normaliseReport', () => {
	it('accepts id or report_id', () => {
		expect(normaliseReport({ id: 'a', type: 'x', status: 'complete' })?.id).toBe('a');
		expect(normaliseReport({ report_id: 'b', type: 'x', status: 'complete' })?.id).toBe('b');
		expect(normaliseReport({ name: 'no-id' })).toBeNull();
	});

	it('coerces unknown / mis-cased status to the canonical enum', () => {
		expect(normaliseReport({ id: '1', type: 'x', status: 'Complete' })?.status).toBe('complete');
		expect(normaliseReport({ id: '2', type: 'x', status: 'in progress' })?.status).toBe('in_progress');
		expect(normaliseReport({ id: '3', type: 'x', status: 'nonsense' })?.status).toBe('unknown');
	});

	it('accepts camelCase or snake_case timestamps', () => {
		const snake = normaliseReport({
			id: '1',
			type: 'x',
			status: 'complete',
			created_at: '2026-04-01T00:00:00Z',
			completed_at: '2026-04-02T00:00:00Z'
		});
		expect(snake?.createdAt).toBe('2026-04-01T00:00:00Z');
		expect(snake?.completedAt).toBe('2026-04-02T00:00:00Z');
		const camel = normaliseReport({
			id: '2',
			type: 'x',
			status: 'complete',
			createdAt: '2026-04-03T00:00:00Z'
		});
		expect(camel?.createdAt).toBe('2026-04-03T00:00:00Z');
	});

	it('falls back to name for type when type is missing', () => {
		const out = normaliseReport({ id: '1', name: 'progress', status: 'complete' });
		expect(out?.type).toBe('progress');
	});

	it('uses "unknown" type when neither field is a string', () => {
		const out = normaliseReport({ id: '1', status: 'complete' });
		expect(out?.type).toBe('unknown');
	});

	it('drops a non-string status to "unknown"', () => {
		const out = normaliseReport({ id: '1', type: 'x', status: 42 });
		expect(out?.status).toBe('unknown');
	});
});

describe('reportsToCsv', () => {
	it('writes the header row for an empty list', () => {
		expect(reportsToCsv([])).toBe('id,type,status,created_at,completed_at');
	});

	it('serialises one report per row', () => {
		const csv = reportsToCsv([
			report({ id: '1', type: 'clinical', status: 'complete', createdAt: '2026-04-18T00:00:00Z' })
		]);
		expect(csv.split('\n')).toHaveLength(2);
	});

	it('escapes cells containing commas, quotes, or newlines', () => {
		const csv = reportsToCsv([
			report({ id: 'x,y', type: 'has "quote"', status: 'complete', createdAt: 'line\nbreak' })
		]);
		expect(csv).toContain('"x,y"');
		expect(csv).toContain('"has ""quote"""');
		expect(csv).toContain('"line\nbreak"');
	});

	it('fills empty cells for missing dates', () => {
		const csv = reportsToCsv([
			report({ id: '1', type: 'x', status: 'pending' })
		]);
		expect(csv.split('\n')[1].endsWith(',,')).toBe(true);
	});
});
