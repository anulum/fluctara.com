// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Risk Scoring Tests

import { describe, expect, it } from 'vitest';
import { DEFAULT_THRESHOLDS, scoreRisk } from '../risk';
import type { MetricThreshold } from '../types';

const hrAbove: MetricThreshold = {
	metric: 'heartRate',
	warn: 90,
	danger: 120,
	direction: 'above',
	weight: 1
};
const hrBelow: MetricThreshold = {
	metric: 'heartRate',
	warn: 60,
	danger: 40,
	direction: 'below',
	weight: 1
};
const spo2Below: MetricThreshold = {
	metric: 'spo2',
	warn: 94,
	danger: 90,
	direction: 'below',
	weight: 2
};

describe('scoreRisk — above direction', () => {
	it('label "safe" when all metrics are below warn', () => {
		const r = scoreRisk({ heartRate: 72 }, [hrAbove]);
		expect(r.label).toBe('safe');
		expect(r.score).toBe(0);
		expect(r.breaches).toEqual([]);
	});

	it('label "warn" mid-band between warn and danger', () => {
		const r = scoreRisk({ heartRate: 100 }, [hrAbove]);
		expect(r.label).toBe('warn');
		expect(r.breaches[0].severity).toBe('warn');
	});

	it('label "danger" when above the danger threshold', () => {
		const r = scoreRisk({ heartRate: 140 }, [hrAbove]);
		expect(r.label).toBe('danger');
		expect(r.score).toBe(1);
		expect(r.breaches[0].severity).toBe('danger');
	});
});

describe('scoreRisk — below direction', () => {
	it('safe above warn', () => {
		const r = scoreRisk({ heartRate: 72 }, [hrBelow]);
		expect(r.label).toBe('safe');
	});

	it('warn between warn and danger', () => {
		const r = scoreRisk({ heartRate: 50 }, [hrBelow]);
		expect(r.label).toBe('warn');
	});

	it('danger at or below danger', () => {
		const r = scoreRisk({ heartRate: 35 }, [hrBelow]);
		expect(r.label).toBe('danger');
	});
});

describe('scoreRisk — weighted aggregation', () => {
	it('heavier-weighted metric dominates the score', () => {
		const r = scoreRisk({ heartRate: 72, spo2: 88 }, [hrAbove, spo2Below]);
		expect(r.breaches.some((b) => b.metric === 'spo2')).toBe(true);
		expect(r.score).toBeGreaterThan(0.5);
	});

	it('multiple safe metrics → score 0', () => {
		const r = scoreRisk({ heartRate: 72, spo2: 98 }, [hrAbove, spo2Below]);
		expect(r.score).toBe(0);
	});

	it('missing metric is skipped (no breach, no weight counted against)', () => {
		const r = scoreRisk({}, [hrAbove, spo2Below]);
		expect(r.breaches).toEqual([]);
		expect(r.score).toBe(0);
	});

	it('zero total-weight returns 0', () => {
		const r = scoreRisk({ heartRate: 140 }, [{ ...hrAbove, weight: 0 }]);
		expect(r.score).toBe(0);
	});

	it('NaN / non-number metric value is ignored', () => {
		const r = scoreRisk(
			{ heartRate: Number.NaN } as Record<string, number>,
			[hrAbove]
		);
		expect(r.breaches).toEqual([]);
	});

	it('"watch" label appears at small but positive scores', () => {
		// hrAbove: warn=90, danger=120. At value=93 the ratio is 0.1
		// which maps to a 10% weighted score → label 'watch'.
		const r = scoreRisk({ heartRate: 93 }, [{ ...hrAbove, weight: 1 }]);
		expect(r.label).toBe('watch');
	});
});

describe('DEFAULT_THRESHOLDS', () => {
	it('covers heartRate / hrvRmssd / spo2 / temperature', () => {
		const metrics = new Set(DEFAULT_THRESHOLDS.map((t) => t.metric));
		expect(metrics.has('heartRate')).toBe(true);
		expect(metrics.has('hrvRmssd')).toBe(true);
		expect(metrics.has('spo2')).toBe(true);
		expect(metrics.has('temperature')).toBe(true);
	});

	it('every default threshold has a positive weight', () => {
		for (const t of DEFAULT_THRESHOLDS) expect(t.weight).toBeGreaterThan(0);
	});
});
