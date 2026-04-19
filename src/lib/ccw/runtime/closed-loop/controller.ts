// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Closed-Loop Controller (pure)
//
// Lints and simulates the adaptation-rule set before it is shipped
// to the server's closed-loop engine. Lets /app/closedloop-dashboard
// surface bad configurations (duplicates, contradictions, coverage
// gaps) and preview what will happen for a given metric snapshot.

import type {
	AdaptationRule,
	FiredRule,
	LintSeverity,
	RuleAction,
	RuleComparator,
	RuleLint,
	RuleMetric,
	SimulationOutcome
} from './types';
import { ACTION_DIRECTION } from './types';

function comparatorOf(rule: AdaptationRule): RuleComparator {
	return rule.comparator ?? '>=';
}

function matches(observed: number, threshold: number, comparator: RuleComparator): boolean {
	switch (comparator) {
		case '>=':
			return observed >= threshold;
		case '<=':
			return observed <= threshold;
		case '==':
			return observed === threshold;
	}
}

function lint(severity: LintSeverity, message: string, indices: number[]): RuleLint {
	return { severity, message, ruleIndices: indices };
}

/**
 * Static lint over a rule set. Flags duplicates (exact metric +
 * threshold + action), contradictions (same metric + threshold,
 * different action), coverage gaps against a supplied metric list,
 * and invalid numeric thresholds (non-finite).
 */
export function validateRules(
	rules: ReadonlyArray<AdaptationRule>,
	expectedMetrics: ReadonlyArray<RuleMetric> = []
): RuleLint[] {
	const out: RuleLint[] = [];

	rules.forEach((rule, i) => {
		if (!Number.isFinite(rule.threshold)) {
			out.push(lint('error', `rule ${i + 1}: threshold is not a finite number`, [i]));
		}
		if (!rule.metric) {
			out.push(lint('error', `rule ${i + 1}: metric missing`, [i]));
		}
		if (!rule.action) {
			out.push(lint('error', `rule ${i + 1}: action missing`, [i]));
		}
	});

	for (let i = 0; i < rules.length; i++) {
		for (let j = i + 1; j < rules.length; j++) {
			const a = rules[i];
			const b = rules[j];
			if (a.metric !== b.metric || a.threshold !== b.threshold || comparatorOf(a) !== comparatorOf(b)) continue;
			if (a.action === b.action) {
				out.push(lint('info', `rules ${i + 1} and ${j + 1}: exact duplicate`, [i, j]));
			} else if (
				ACTION_DIRECTION[a.action] &&
				ACTION_DIRECTION[b.action] &&
				ACTION_DIRECTION[a.action] !== ACTION_DIRECTION[b.action]
			) {
				out.push(
					lint('warn', `rules ${i + 1} and ${j + 1}: contradictory actions on same metric / threshold`, [i, j])
				);
			}
		}
	}

	if (expectedMetrics.length > 0) {
		const covered = new Set(rules.map((r) => r.metric));
		for (const m of expectedMetrics) {
			if (!covered.has(m)) {
				out.push(lint('info', `no rule covers metric "${m}"`, []));
			}
		}
	}

	return out;
}

/**
 * Evaluate every rule against the observed metric snapshot and
 * resolve the winning action per metric. Tiebreak order:
 *   1. Rule with the tighter threshold (closer to `observed`)
 *   2. Earlier rule index
 * "Tighter threshold" is chosen so specific rules outrank broad
 * ones in the obvious case of `hrv ≥ 30 → maintain` vs
 * `hrv ≥ 50 → deepen` at hrv = 60.
 */
export function simulateRules(
	rules: ReadonlyArray<AdaptationRule>,
	observed: Record<string, number>
): SimulationOutcome {
	const fired: FiredRule[] = [];
	rules.forEach((rule, index) => {
		const value = observed[rule.metric];
		if (typeof value !== 'number' || !Number.isFinite(value)) return;
		const comparator = comparatorOf(rule);
		if (!matches(value, rule.threshold, comparator)) return;
		fired.push({
			ruleIndex: index,
			metric: rule.metric,
			action: rule.action,
			threshold: rule.threshold,
			observed: value,
			comparator
		});
	});

	const resolvedActions: Record<string, RuleAction> = {};
	const byMetric = new Map<string, FiredRule[]>();
	for (const f of fired) {
		const bucket = byMetric.get(f.metric) ?? [];
		bucket.push(f);
		byMetric.set(f.metric, bucket);
	}
	for (const [metric, bucket] of byMetric) {
		bucket.sort((a, b) => {
			const tightnessA = Math.abs(a.observed - a.threshold);
			const tightnessB = Math.abs(b.observed - b.threshold);
			if (tightnessA !== tightnessB) return tightnessA - tightnessB;
			return a.ruleIndex - b.ruleIndex;
		});
		resolvedActions[metric] = bucket[0].action;
	}

	const observedKeys = Object.keys(observed);
	const uncovered: RuleMetric[] = observedKeys.filter((m) => !(m in resolvedActions));

	return { fired, resolvedActions, uncovered };
}
