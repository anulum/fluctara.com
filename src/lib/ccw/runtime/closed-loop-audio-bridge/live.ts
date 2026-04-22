// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Live closed-loop bridge helpers

import type { AdaptationRule } from '../closed-loop/types';

function toComparator(value: unknown): AdaptationRule['comparator'] | undefined {
	return value === '>=' || value === '<=' || value === '==' ? value : undefined;
}

function numericOr(value: unknown, fallback: number): number {
	return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

export function normalizeClosedLoopRules(
	rules: ReadonlyArray<Record<string, unknown>>
): AdaptationRule[] {
	return rules.flatMap((rule) => {
		const metric = typeof rule.metric === 'string' && rule.metric.length > 0
			? rule.metric
			: typeof rule.trigger_metric === 'string' && rule.trigger_metric.length > 0
				? rule.trigger_metric
				: '';
		const action = typeof rule.action === 'string' && rule.action.length > 0 ? rule.action : '';
		const threshold = numericOr(rule.threshold, Number.NaN);
		if (!metric || !action || !Number.isFinite(threshold)) return [];
		const comparator = toComparator(rule.comparator);
		return [
			{
				metric,
				action: action as AdaptationRule['action'],
				threshold,
				...(comparator ? { comparator } : {})
			}
		];
	});
}

export function clampMetricSnapshot(
	source: Record<string, unknown>,
	defaults: Record<string, number>
): Record<string, number> {
	const out: Record<string, number> = {};
	for (const [key, fallback] of Object.entries(defaults)) {
		out[key] = numericOr(source[key], fallback);
	}
	return out;
}
