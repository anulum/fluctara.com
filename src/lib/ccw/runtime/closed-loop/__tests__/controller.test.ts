// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Closed-Loop Controller Tests

import { describe, expect, it } from 'vitest';
import { simulateRules, validateRules } from '../controller';
import type { AdaptationRule } from '../types';

const R = (overrides: Partial<AdaptationRule> & { metric: string; threshold: number; action: string }): AdaptationRule =>
	({ metric: overrides.metric, threshold: overrides.threshold, action: overrides.action, comparator: overrides.comparator });

describe('validateRules', () => {
	it('reports an exact duplicate as info', () => {
		const lints = validateRules([
			R({ metric: 'hrv_rmssd', threshold: 30, action: 'deepen' }),
			R({ metric: 'hrv_rmssd', threshold: 30, action: 'deepen' })
		]);
		expect(lints.some((l) => l.severity === 'info' && l.message.includes('duplicate'))).toBe(true);
	});

	it('warns on contradictory actions at the same metric / threshold', () => {
		const lints = validateRules([
			R({ metric: 'hrv_rmssd', threshold: 30, action: 'increase_frequency' }),
			R({ metric: 'hrv_rmssd', threshold: 30, action: 'reduce_intensity' })
		]);
		expect(lints.some((l) => l.severity === 'warn' && l.message.includes('contradictory'))).toBe(true);
	});

	it('flags a non-finite threshold as error', () => {
		const lints = validateRules([
			R({ metric: 'x', threshold: Number.NaN, action: 'maintain' })
		]);
		expect(lints.some((l) => l.severity === 'error' && l.message.includes('finite'))).toBe(true);
	});

	it('flags missing metric / action as error', () => {
		const lints = validateRules([
			R({ metric: '', threshold: 5, action: '' })
		]);
		expect(lints.filter((l) => l.severity === 'error')).toHaveLength(2);
	});

	it('info-reports metrics without a covering rule', () => {
		const lints = validateRules(
			[R({ metric: 'hrv_rmssd', threshold: 30, action: 'maintain' })],
			['hrv_rmssd', 'stress']
		);
		expect(lints.some((l) => l.severity === 'info' && l.message.includes('stress'))).toBe(true);
	});

	it('no expected metrics → no coverage warnings', () => {
		const lints = validateRules([R({ metric: 'x', threshold: 5, action: 'maintain' })]);
		expect(lints.filter((l) => l.message.includes('covers'))).toHaveLength(0);
	});

	it('different comparators at same threshold are not considered duplicates', () => {
		const lints = validateRules([
			R({ metric: 'hrv_rmssd', threshold: 30, action: 'maintain', comparator: '>=' }),
			R({ metric: 'hrv_rmssd', threshold: 30, action: 'maintain', comparator: '<=' })
		]);
		expect(lints.some((l) => l.message.includes('duplicate'))).toBe(false);
	});

	it('contradictions only fire when both actions have a known direction', () => {
		const lints = validateRules([
			R({ metric: 'hrv_rmssd', threshold: 30, action: 'custom_action_a' }),
			R({ metric: 'hrv_rmssd', threshold: 30, action: 'custom_action_b' })
		]);
		expect(lints.some((l) => l.severity === 'warn' && l.message.includes('contradictory'))).toBe(false);
	});
});

describe('simulateRules', () => {
	it('returns the rule that fires on a simple snapshot', () => {
		const rules: AdaptationRule[] = [
			R({ metric: 'hrv_rmssd', threshold: 30, action: 'deepen' })
		];
		const out = simulateRules(rules, { hrv_rmssd: 45 });
		expect(out.fired).toHaveLength(1);
		expect(out.resolvedActions.hrv_rmssd).toBe('deepen');
	});

	it('rules with observed < threshold do not fire', () => {
		const out = simulateRules(
			[R({ metric: 'hrv_rmssd', threshold: 30, action: 'deepen' })],
			{ hrv_rmssd: 20 }
		);
		expect(out.fired).toHaveLength(0);
	});

	it('<= comparator fires when observed ≤ threshold', () => {
		const out = simulateRules(
			[R({ metric: 'stress', threshold: 0.3, action: 'maintain', comparator: '<=' })],
			{ stress: 0.25 }
		);
		expect(out.resolvedActions.stress).toBe('maintain');
	});

	it('== comparator fires on equality', () => {
		const out = simulateRules(
			[R({ metric: 'heart_rate', threshold: 60, action: 'maintain', comparator: '==' })],
			{ heart_rate: 60 }
		);
		expect(out.fired).toHaveLength(1);
	});

	it('tighter threshold wins tiebreak on the same metric', () => {
		const rules: AdaptationRule[] = [
			R({ metric: 'hrv_rmssd', threshold: 30, action: 'maintain' }),
			R({ metric: 'hrv_rmssd', threshold: 50, action: 'deepen' })
		];
		const out = simulateRules(rules, { hrv_rmssd: 60 });
		// rule 2 has threshold=50 → |60-50|=10, rule 1 → |60-30|=30; rule 2 wins
		expect(out.resolvedActions.hrv_rmssd).toBe('deepen');
	});

	it('earlier-index rule wins a tightness tie', () => {
		const rules: AdaptationRule[] = [
			R({ metric: 'hrv_rmssd', threshold: 50, action: 'deepen' }),
			R({ metric: 'hrv_rmssd', threshold: 50, action: 'maintain' })
		];
		const out = simulateRules(rules, { hrv_rmssd: 60 });
		expect(out.resolvedActions.hrv_rmssd).toBe('deepen');
	});

	it('skips rules whose metric is missing from observed', () => {
		const out = simulateRules(
			[R({ metric: 'missing_metric', threshold: 5, action: 'deepen' })],
			{ other: 10 }
		);
		expect(out.fired).toHaveLength(0);
	});

	it('skips rules where observed value is non-finite', () => {
		const out = simulateRules(
			[R({ metric: 'hrv_rmssd', threshold: 30, action: 'deepen' })],
			{ hrv_rmssd: Number.NaN }
		);
		expect(out.fired).toHaveLength(0);
	});

	it('uncovered metrics report all observed keys without a match', () => {
		const rules: AdaptationRule[] = [R({ metric: 'hrv_rmssd', threshold: 30, action: 'deepen' })];
		const out = simulateRules(rules, { hrv_rmssd: 45, stress: 0.8, heart_rate: 72 });
		expect(out.uncovered.sort()).toEqual(['heart_rate', 'stress']);
	});

	it('empty observed → no fired rules, no uncovered', () => {
		const rules: AdaptationRule[] = [R({ metric: 'x', threshold: 5, action: 'maintain' })];
		expect(simulateRules(rules, {})).toEqual({
			fired: [],
			resolvedActions: {},
			uncovered: []
		});
	});

	it('multiple metrics resolve independently', () => {
		const rules: AdaptationRule[] = [
			R({ metric: 'hrv_rmssd', threshold: 30, action: 'deepen' }),
			R({ metric: 'stress', threshold: 0.7, action: 'reduce_intensity' })
		];
		const out = simulateRules(rules, { hrv_rmssd: 50, stress: 0.9 });
		expect(out.resolvedActions).toEqual({
			hrv_rmssd: 'deepen',
			stress: 'reduce_intensity'
		});
	});
});
