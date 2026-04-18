// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Alert Triage Tests

import { describe, expect, it } from 'vitest';
import { normaliseAlertRecord, summariseAlerts, triageAlerts } from '../triage';
import type { AlertRecord } from '../types';

const NOW = Date.parse('2026-04-18T12:00:00Z');

function rec(overrides: Partial<AlertRecord> & { id: string }): AlertRecord {
	return {
		id: overrides.id,
		message: overrides.message ?? 'Generic alert',
		source: overrides.source ?? 'device',
		severity: overrides.severity,
		timestamp: overrides.timestamp,
		acknowledged: overrides.acknowledged,
		payload: overrides.payload
	};
}

describe('triageAlerts — classification', () => {
	it('keeps an explicit severity', () => {
		const [out] = triageAlerts([rec({ id: 'a', severity: 'warn' })], NOW);
		expect(out.severity).toBe('warn');
	});

	it('infers critical from keywords', () => {
		const [out] = triageAlerts(
			[rec({ id: 'a', message: 'CRITICAL — device disconnected' })],
			NOW
		);
		expect(out.severity).toBe('critical');
	});

	it('infers warn from keywords', () => {
		const [out] = triageAlerts(
			[rec({ id: 'a', message: 'Low battery advisory' })],
			NOW
		);
		expect(out.severity).toBe('warn');
	});

	it('defaults to info when no signal is present', () => {
		const [out] = triageAlerts([rec({ id: 'a', message: 'heartbeat' })], NOW);
		expect(out.severity).toBe('info');
	});

	it('ignores an invalid severity string and re-classifies', () => {
		const [out] = triageAlerts(
			[
				rec({
					id: 'a',
					message: 'fatal oops',
					severity: 'nonsense' as unknown as 'info'
				})
			],
			NOW
		);
		expect(out.severity).toBe('critical');
	});
});

describe('triageAlerts — priority ordering', () => {
	it('critical ranks above warn ranks above info', () => {
		const alerts = [
			rec({ id: '1', severity: 'info', timestamp: '2026-04-18T11:59:00Z' }),
			rec({ id: '2', severity: 'warn', timestamp: '2026-04-18T11:59:00Z' }),
			rec({ id: '3', severity: 'critical', timestamp: '2026-04-18T11:59:00Z' })
		];
		const out = triageAlerts(alerts, NOW);
		expect(out.map((a) => a.id)).toEqual(['3', '2', '1']);
	});

	it('fresh alerts outrank stale ones of the same severity', () => {
		const alerts = [
			rec({ id: 'stale', severity: 'critical', timestamp: '2026-04-18T00:00:00Z' }),
			rec({ id: 'fresh', severity: 'critical', timestamp: '2026-04-18T11:50:00Z' })
		];
		const out = triageAlerts(alerts, NOW);
		expect(out[0].id).toBe('fresh');
	});

	it('acknowledged alerts drop below unacknowledged peers', () => {
		const alerts = [
			rec({ id: 'ack', severity: 'critical', acknowledged: true }),
			rec({ id: 'open', severity: 'warn' })
		];
		const out = triageAlerts(alerts, NOW);
		expect(out[0].id).toBe('open');
	});

	it('exposes ageMinutes when timestamp is valid', () => {
		const [out] = triageAlerts(
			[rec({ id: 'a', severity: 'info', timestamp: '2026-04-18T11:30:00Z' })],
			NOW
		);
		expect(out.ageMinutes).toBeCloseTo(30, 5);
	});

	it('undefined ageMinutes when timestamp missing or unparseable', () => {
		const out = triageAlerts(
			[
				rec({ id: 'none' }),
				rec({ id: 'bad', timestamp: 'not-a-date' })
			],
			NOW
		);
		expect(out.every((a) => a.ageMinutes === undefined)).toBe(true);
	});
});

describe('summariseAlerts', () => {
	it('histogram counts every alert exactly once', () => {
		const alerts = [
			rec({ id: '1', severity: 'info' }),
			rec({ id: '2', severity: 'warn' }),
			rec({ id: '3', severity: 'warn' }),
			rec({ id: '4', severity: 'critical' })
		];
		const digest = summariseAlerts(alerts, 60, NOW);
		expect(digest.total).toBe(4);
		expect(digest.bySeverity).toEqual({ info: 1, warn: 2, critical: 1 });
	});

	it('groups sources and subtotals critical per source', () => {
		const alerts = [
			rec({ id: '1', source: 'eeg', severity: 'critical' }),
			rec({ id: '2', source: 'eeg', severity: 'warn' }),
			rec({ id: '3', source: 'spaceweather', severity: 'info' })
		];
		const digest = summariseAlerts(alerts, 60, NOW);
		expect(digest.bySource[0].source).toBe('eeg');
		expect(digest.bySource[0].count).toBe(2);
		expect(digest.bySource[0].criticalCount).toBe(1);
	});

	it('rate-per-hour reflects only alerts inside the window', () => {
		const alerts = [
			rec({ id: '1', timestamp: '2026-04-18T11:59:00Z' }),
			rec({ id: '2', timestamp: '2026-04-18T11:30:00Z' }),
			rec({ id: '3', timestamp: '2026-04-18T01:00:00Z' })
		];
		const digest = summariseAlerts(alerts, 60, NOW);
		expect(digest.ratePerHour).toBeCloseTo(2, 5);
	});

	it('mostRecent points at the lowest-age alert', () => {
		const alerts = [
			rec({ id: 'old', timestamp: '2026-04-18T08:00:00Z' }),
			rec({ id: 'new', timestamp: '2026-04-18T11:55:00Z' })
		];
		const digest = summariseAlerts(alerts, 60, NOW);
		expect(digest.mostRecent?.id).toBe('new');
	});

	it('unacknowledged count excludes ack=true', () => {
		const alerts = [
			rec({ id: '1', acknowledged: true }),
			rec({ id: '2' }),
			rec({ id: '3' })
		];
		expect(summariseAlerts(alerts, 60, NOW).unacknowledged).toBe(2);
	});

	it('empty input returns zeroed digest', () => {
		const digest = summariseAlerts([], 60, NOW);
		expect(digest.total).toBe(0);
		expect(digest.ratePerHour).toBe(0);
		expect(digest.mostRecent).toBeUndefined();
		expect(digest.bySource).toEqual([]);
	});

	it('windowMinutes=0 keeps ratePerHour at zero', () => {
		const alerts = [rec({ id: '1', timestamp: '2026-04-18T11:59:00Z' })];
		expect(summariseAlerts(alerts, 0, NOW).ratePerHour).toBe(0);
	});

	it('criticalInWindow counts critical alerts that fall inside the window', () => {
		const alerts = [
			rec({ id: '1', severity: 'critical', timestamp: '2026-04-18T11:55:00Z' }),
			rec({ id: '2', severity: 'critical', timestamp: '2026-04-18T01:00:00Z' }),
			rec({ id: '3', severity: 'warn', timestamp: '2026-04-18T11:58:00Z' })
		];
		const digest = summariseAlerts(alerts, 60, NOW);
		expect(digest.criticalInWindow).toBe(1);
	});

	it('sources with equal counts are tiebroken by critical count', () => {
		const alerts = [
			rec({ id: '1', source: 'eeg', severity: 'warn' }),
			rec({ id: '2', source: 'eeg', severity: 'warn' }),
			rec({ id: '3', source: 'bridge', severity: 'critical' }),
			rec({ id: '4', source: 'bridge', severity: 'info' })
		];
		const digest = summariseAlerts(alerts, 60, NOW);
		expect(digest.bySource[0].source).toBe('bridge');
		expect(digest.bySource[0].criticalCount).toBe(1);
		expect(digest.bySource[1].source).toBe('eeg');
	});
});

describe('normaliseAlertRecord', () => {
	it('accepts canonical shape', () => {
		const out = normaliseAlertRecord({
			id: 'a',
			message: 'x',
			source: 'eeg',
			severity: 'warn',
			timestamp: '2026-04-18T11:55:00Z'
		});
		expect(out).not.toBeNull();
		expect(out?.severity).toBe('warn');
	});

	it('maps legacy field names (alert_id / title / category / created_at / dismissed)', () => {
		const out = normaliseAlertRecord({
			alert_id: 'legacy',
			title: 'disconnected',
			category: 'bridge',
			created_at: '2026-04-18T11:00:00Z',
			dismissed: true
		});
		expect(out?.id).toBe('legacy');
		expect(out?.message).toBe('disconnected');
		expect(out?.source).toBe('bridge');
		expect(out?.timestamp).toBe('2026-04-18T11:00:00Z');
		expect(out?.acknowledged).toBe(true);
	});

	it('rejects records without any id', () => {
		expect(normaliseAlertRecord({ message: 'orphan' })).toBeNull();
	});

	it('drops an unknown severity literal', () => {
		const out = normaliseAlertRecord({ id: 'a', severity: 'meh' });
		expect(out?.severity).toBeUndefined();
	});
});
