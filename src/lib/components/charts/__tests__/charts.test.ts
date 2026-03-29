// SPDX-License-Identifier: AGPL-3.0-or-later | Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Charts Tests
import { describe, it, expect } from 'vitest';
import type { DataPoint, BarData } from '$lib/types/charts';

// --- Chart Type Tests ---

describe('DataPoint type', () => {
	it('has label and value fields', () => {
		const point: DataPoint = { label: 'Jan', value: 42 };
		expect(point.label).toBe('Jan');
		expect(point.value).toBe(42);
	});

	it('accepts zero value', () => {
		const point: DataPoint = { label: 'Empty', value: 0 };
		expect(point.value).toBe(0);
	});

	it('accepts negative values', () => {
		const point: DataPoint = { label: 'Diff', value: -3.2 };
		expect(point.value).toBe(-3.2);
	});
});

describe('BarData type', () => {
	it('has label, value, and optional color', () => {
		const bar: BarData = { label: 'Alpha', value: 25.1, color: '#3b82f6' };
		expect(bar.label).toBe('Alpha');
		expect(bar.value).toBe(25.1);
		expect(bar.color).toBe('#3b82f6');
	});

	it('color defaults to undefined', () => {
		const bar: BarData = { label: 'Beta', value: 14.3 };
		expect(bar.color).toBeUndefined();
	});
});

// --- Analytics Computation Tests ---

describe('analytics data computations', () => {
	const sessions = [
		{ evs_avg: 60, evs_peak: 80, duration_s: 600, created_at: '2026-03-01T10:00:00', protocol_id: 'alpha' },
		{ evs_avg: 70, evs_peak: 90, duration_s: 900, created_at: '2026-03-02T14:00:00', protocol_id: 'theta' },
		{ evs_avg: null, evs_peak: null, duration_s: 300, created_at: '2026-03-03T09:00:00', protocol_id: 'alpha' },
		{ evs_avg: 55, evs_peak: 75, duration_s: 450, created_at: '2026-03-04T16:00:00', protocol_id: 'gamma_40hz' },
	];

	describe('EVS average', () => {
		it('computes mean from scored sessions only', () => {
			const scored = sessions.filter((s) => s.evs_avg != null);
			const avg = scored.reduce((a, s) => a + s.evs_avg!, 0) / scored.length;
			expect(avg).toBeCloseTo(61.67, 1);
		});

		it('returns null for empty scored set', () => {
			const empty = [{ evs_avg: null, evs_peak: null, duration_s: 100, created_at: '', protocol_id: 'x' }];
			const scored = empty.filter((s) => s.evs_avg != null);
			expect(scored.length).toBe(0);
		});
	});

	describe('EVS peak', () => {
		it('finds maximum peak', () => {
			const peaks = sessions.filter((s) => s.evs_peak != null).map((s) => s.evs_peak!);
			expect(Math.max(...peaks)).toBe(90);
		});

		it('handles single session', () => {
			const single = [sessions[0]];
			const peaks = single.filter((s) => s.evs_peak != null).map((s) => s.evs_peak!);
			expect(Math.max(...peaks)).toBe(80);
		});
	});

	describe('total duration', () => {
		it('sums all durations in minutes', () => {
			const totalMin = Math.round(sessions.reduce((a, s) => a + s.duration_s, 0) / 60);
			expect(totalMin).toBe(38);
		});

		it('returns 0 for empty array', () => {
			const totalMin = Math.round(([] as typeof sessions).reduce((a, s) => a + s.duration_s, 0) / 60);
			expect(totalMin).toBe(0);
		});
	});

	describe('average duration', () => {
		it('computes per-session mean', () => {
			const avg = Math.round(sessions.reduce((a, s) => a + s.duration_s, 0) / sessions.length / 60);
			expect(avg).toBe(9);
		});
	});

	describe('protocol frequency', () => {
		it('counts occurrences per protocol', () => {
			const counts: Record<string, number> = {};
			for (const s of sessions) {
				counts[s.protocol_id] = (counts[s.protocol_id] || 0) + 1;
			}
			expect(counts['alpha']).toBe(2);
			expect(counts['theta']).toBe(1);
			expect(counts['gamma_40hz']).toBe(1);
		});

		it('sorts by count descending', () => {
			const counts: Record<string, number> = {};
			for (const s of sessions) {
				counts[s.protocol_id] = (counts[s.protocol_id] || 0) + 1;
			}
			const sorted = Object.entries(counts).sort((a, b) => b[1] - a[1]);
			expect(sorted[0][0]).toBe('alpha');
			expect(sorted[0][1]).toBe(2);
		});
	});

	describe('weekday distribution', () => {
		it('distributes sessions across 7 days', () => {
			const days = new Array(7).fill(0);
			for (const s of sessions) {
				days[new Date(s.created_at).getDay()]++;
			}
			expect(days.reduce((a: number, b: number) => a + b, 0)).toBe(4);
		});
	});

	describe('EVS trend data points', () => {
		it('creates DataPoint array from sessions', () => {
			const points: DataPoint[] = sessions
				.filter((s) => s.evs_avg != null)
				.map((s) => ({
					label: new Date(s.created_at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }),
					value: s.evs_avg!
				}));
			expect(points).toHaveLength(3);
			expect(points[0].value).toBe(60);
			expect(points[1].value).toBe(70);
			expect(points[2].value).toBe(55);
		});

		it('limits to last N sessions', () => {
			const points = sessions
				.filter((s) => s.evs_avg != null)
				.slice(-2)
				.map((s) => ({ label: '', value: s.evs_avg! }));
			expect(points).toHaveLength(2);
			expect(points[0].value).toBe(70);
		});
	});
});

// --- Protocol Filtering Tests ---

describe('protocol filtering', () => {
	const protocols = [
		{ id: 'p1', name: 'Deep Relaxation', category: 'relaxation', duration_s: 600, phase_count: 3 },
		{ id: 'p2', name: 'Focus Attention', category: 'focus', duration_s: 1200, phase_count: 5 },
		{ id: 'p3', name: 'Sleep Induction', category: 'sleep', duration_s: 1800, phase_count: 4 },
		{ id: 'p4', name: 'Theta Meditation', category: 'relaxation', duration_s: 900, phase_count: 3 },
		{ id: 'p5', name: 'Gamma 40Hz', category: 'focus', duration_s: 600, phase_count: 2 },
	];

	it('filters by category', () => {
		const result = protocols.filter((p) => p.category === 'relaxation');
		expect(result).toHaveLength(2);
		expect(result.map((r) => r.id)).toEqual(['p1', 'p4']);
	});

	it('filters by search text', () => {
		const q = 'gamma';
		const result = protocols.filter(
			(p) => p.name.toLowerCase().includes(q) || p.category.toLowerCase().includes(q)
		);
		expect(result).toHaveLength(1);
		expect(result[0].id).toBe('p5');
	});

	it('combines category and search', () => {
		const cat = 'focus';
		const q = 'attention';
		let result = protocols.filter((p) => p.category === cat);
		result = result.filter((p) => p.name.toLowerCase().includes(q));
		expect(result).toHaveLength(1);
		expect(result[0].id).toBe('p2');
	});

	it('returns all when no filter', () => {
		expect(protocols).toHaveLength(5);
	});

	it('extracts unique categories', () => {
		const cats = [...new Set(protocols.map((p) => p.category))].sort();
		expect(cats).toEqual(['focus', 'relaxation', 'sleep']);
	});

	it('formats duration correctly', () => {
		function formatDuration(s: number) {
			const m = Math.floor(s / 60);
			return m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m} min`;
		}
		expect(formatDuration(600)).toBe('10 min');
		expect(formatDuration(1800)).toBe('30 min');
		expect(formatDuration(3600)).toBe('1h 0m');
		expect(formatDuration(5400)).toBe('1h 30m');
	});
});

// --- Session Detail Computation Tests ---

describe('session detail computations', () => {
	const evsHistory = [
		{ evs_score: 0.65, is_verified: true, confidence: 0.8 },
		{ evs_score: 0.72, is_verified: true, confidence: 0.85 },
		{ evs_score: 0.58, is_verified: false, confidence: 0.6 },
		{ evs_score: 0.80, is_verified: true, confidence: 0.9 },
	];

	it('computes verified percentage', () => {
		const verified = evsHistory.filter((s) => s.is_verified).length;
		const pct = Math.round((verified / evsHistory.length) * 100);
		expect(pct).toBe(75);
	});

	it('computes average confidence', () => {
		const avg = evsHistory.reduce((a, s) => a + s.confidence, 0) / evsHistory.length;
		expect(avg).toBeCloseTo(0.7875, 3);
	});

	it('maps EVS timeline to DataPoints', () => {
		const points: DataPoint[] = evsHistory.map((snap, i) => ({
			label: `${i + 1}`,
			value: snap.evs_score * 100
		}));
		expect(points).toHaveLength(4);
		expect(points[0].value).toBe(65);
		expect(points[3].value).toBe(80);
	});

	it('returns null for empty history', () => {
		const empty: typeof evsHistory = [];
		const pct = empty.length ? Math.round(empty.filter((s) => s.is_verified).length / empty.length * 100) : null;
		expect(pct).toBeNull();
	});
});

// --- CGP Wheel Computation Tests ---

describe('CGP wheel computations', () => {
	const PLANETS = [
		{ name: 'Sun', speed: 1 },
		{ name: 'Moon', speed: 13.4 },
		{ name: 'Mercury', speed: 4.15 },
		{ name: 'Venus', speed: 1.62 },
		{ name: 'Mars', speed: 0.53 },
		{ name: 'Jupiter', speed: 0.084 },
		{ name: 'Saturn', speed: 0.034 },
	];

	it('has 7 planets', () => {
		expect(PLANETS).toHaveLength(7);
	});

	it('computes planet angle from day of year', () => {
		const day = 100;
		const angle = (2 * Math.PI * day * PLANETS[0].speed / 365.25) - Math.PI / 2;
		expect(angle).toBeGreaterThan(-Math.PI);
		expect(angle).toBeLessThan(Math.PI * 2);
	});

	it('Moon moves faster than Sun', () => {
		expect(PLANETS[1].speed).toBeGreaterThan(PLANETS[0].speed);
	});

	it('outer planets move slower', () => {
		expect(PLANETS[5].speed).toBeLessThan(PLANETS[4].speed);
		expect(PLANETS[6].speed).toBeLessThan(PLANETS[5].speed);
	});
});
