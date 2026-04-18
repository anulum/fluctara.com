// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Bridge Health Tests

import { describe, expect, it } from 'vitest';
import { assessBridge, summariseBridgeHealth } from '../health';
import type { BridgeDeviceRecord } from '../types';

const NOW = Date.parse('2026-04-18T12:00:00Z');

function rec(overrides: Partial<BridgeDeviceRecord> & { device_id: string }): BridgeDeviceRecord {
	return {
		device_id: overrides.device_id,
		type: overrides.type,
		connected: overrides.connected,
		battery_pct: overrides.battery_pct,
		rssi: overrides.rssi,
		last_seen: overrides.last_seen
	};
}

describe('assessBridge — connection gating', () => {
	it('a disconnected bridge always reads offline', () => {
		const out = assessBridge(rec({ device_id: 'a', connected: false, battery_pct: 90, rssi: -50 }), NOW);
		expect(out.status).toBe('offline');
		expect(out.connected).toBe(false);
		expect(out.warnings).toContain('disconnected');
	});

	it('a freshly connected bridge with full battery and strong signal scores ≥75', () => {
		const out = assessBridge(
			rec({
				device_id: 'b',
				connected: true,
				battery_pct: 95,
				rssi: -45,
				last_seen: NOW - 30_000
			}),
			NOW
		);
		expect(out.score).toBeGreaterThanOrEqual(75);
		expect(out.status).toBe('healthy');
		expect(out.warnings).toHaveLength(0);
	});
});

describe('assessBridge — warnings', () => {
	it('flags critical battery', () => {
		const out = assessBridge(rec({ device_id: 'c', connected: true, battery_pct: 3 }), NOW);
		expect(out.warnings.some((w) => w.includes('critical'))).toBe(true);
	});

	it('flags low battery but keeps some points', () => {
		const out = assessBridge(rec({ device_id: 'd', connected: true, battery_pct: 15 }), NOW);
		expect(out.warnings.some((w) => w.includes('low'))).toBe(true);
	});

	it('flags weak signal at -85 dBm', () => {
		const out = assessBridge(rec({ device_id: 'e', connected: true, rssi: -85 }), NOW);
		expect(out.warnings.some((w) => w.includes('weak'))).toBe(true);
	});

	it('flags stale feed beyond 5 minutes', () => {
		const out = assessBridge(rec({ device_id: 'f', connected: true, last_seen: NOW - 20 * 60_000 }), NOW);
		expect(out.warnings.some((w) => w.includes('stale'))).toBe(true);
		expect(out.ageMinutes).toBeCloseTo(20, 5);
	});

	it('no stale flag when last_seen is within the window', () => {
		const out = assessBridge(rec({ device_id: 'g', connected: true, last_seen: NOW - 60_000 }), NOW);
		expect(out.warnings.some((w) => w.includes('stale'))).toBe(false);
	});
});

describe('assessBridge — robustness', () => {
	it('non-finite battery / rssi / last_seen earn zero points in those slots', () => {
		const out = assessBridge(
			rec({
				device_id: 'h',
				connected: true,
				battery_pct: Number.NaN,
				rssi: Number.POSITIVE_INFINITY,
				last_seen: Number.NaN
			}) as BridgeDeviceRecord,
			NOW
		);
		// only connection points (40) should count
		expect(out.score).toBeCloseTo(40, 5);
		expect(out.status).toBe('critical');
	});

	it('score is clamped into [0, 100]', () => {
		const out = assessBridge(
			rec({
				device_id: 'i',
				connected: true,
				battery_pct: 100,
				rssi: -20,
				last_seen: NOW
			}),
			NOW
		);
		expect(out.score).toBeLessThanOrEqual(100);
		expect(out.score).toBeGreaterThanOrEqual(0);
	});

	it('ageMinutes is undefined when last_seen is missing', () => {
		const out = assessBridge(rec({ device_id: 'j', connected: true }), NOW);
		expect(out.ageMinutes).toBeUndefined();
	});
});

describe('summariseBridgeHealth', () => {
	const now = NOW;

	it('counts each status exactly once', () => {
		const digest = summariseBridgeHealth(
			[
				rec({ device_id: '1', connected: true, battery_pct: 90, rssi: -50, last_seen: now - 30_000 }),
				rec({ device_id: '2', connected: true, battery_pct: 10, rssi: -85, last_seen: now - 120_000 }),
				rec({ device_id: '3', connected: true, battery_pct: 3, rssi: -90, last_seen: now - 30 * 60_000 }),
				rec({ device_id: '4', connected: false })
			],
			now
		);
		expect(digest.total).toBe(4);
		expect(digest.healthy + digest.degraded + digest.critical + digest.offline).toBe(4);
		expect(digest.offline).toBe(1);
		expect(digest.healthy).toBe(1);
	});

	it('worst points at the lowest-scoring bridge', () => {
		const digest = summariseBridgeHealth(
			[
				rec({ device_id: 'good', connected: true, battery_pct: 90, rssi: -50, last_seen: now }),
				rec({ device_id: 'bad', connected: false })
			],
			now
		);
		expect(digest.worst?.device_id).toBe('bad');
	});

	it('avgScore is the arithmetic mean', () => {
		const digest = summariseBridgeHealth(
			[
				rec({ device_id: 'a', connected: true, battery_pct: 90, rssi: -45, last_seen: now }),
				rec({ device_id: 'b', connected: true, battery_pct: 90, rssi: -45, last_seen: now })
			],
			now
		);
		expect(digest.avgScore).toBeCloseTo(digest.worst?.score ?? 0, 5);
	});

	it('byType groups and sorts by total desc, name asc', () => {
		const digest = summariseBridgeHealth(
			[
				rec({ device_id: '1', type: 'eeg', connected: true, battery_pct: 80, rssi: -50, last_seen: now }),
				rec({ device_id: '2', type: 'eeg', connected: true, battery_pct: 70, rssi: -55, last_seen: now }),
				rec({ device_id: '3', type: 'hrv', connected: false })
			],
			now
		);
		expect(digest.byType[0].type).toBe('eeg');
		expect(digest.byType[0].total).toBe(2);
		expect(digest.byType[0].connected).toBe(2);
	});

	it('untyped bridges are grouped under "unknown"', () => {
		const digest = summariseBridgeHealth(
			[rec({ device_id: 'x', connected: false })],
			now
		);
		expect(digest.byType[0].type).toBe('unknown');
	});

	it('empty input returns all-zero digest', () => {
		const digest = summariseBridgeHealth([], now);
		expect(digest.total).toBe(0);
		expect(digest.avgScore).toBe(0);
		expect(digest.worst).toBeUndefined();
		expect(digest.byType).toEqual([]);
	});

	it('tie-break on byType falls back to type name ascending', () => {
		const digest = summariseBridgeHealth(
			[
				rec({ device_id: 'a', type: 'zeta', connected: false }),
				rec({ device_id: 'b', type: 'alpha', connected: false })
			],
			now
		);
		expect(digest.byType.map((t) => t.type)).toEqual(['alpha', 'zeta']);
	});
});
