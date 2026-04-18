// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Closed-Loop Controller Types

export type RuleMetric =
	| 'hrv_rmssd'
	| 'eeg_alpha'
	| 'eeg_theta'
	| 'coherence'
	| 'stress'
	| 'heart_rate'
	| (string & {}); // allow custom metrics

export type RuleAction =
	| 'increase_frequency'
	| 'decrease_frequency'
	| 'maintain'
	| 'deepen'
	| 'reduce_intensity'
	| 'pause'
	| (string & {});

export type RuleComparator = '>=' | '<=' | '==';

export interface AdaptationRule {
	metric: RuleMetric;
	threshold: number;
	action: RuleAction;
	comparator?: RuleComparator; // defaults to '>='
}

export type LintSeverity = 'info' | 'warn' | 'error';

export interface RuleLint {
	severity: LintSeverity;
	message: string;
	/** Zero-based rule indices the lint refers to. */
	ruleIndices: number[];
}

export interface FiredRule {
	ruleIndex: number;
	metric: RuleMetric;
	action: RuleAction;
	threshold: number;
	observed: number;
	comparator: RuleComparator;
}

export interface SimulationOutcome {
	fired: FiredRule[];
	/** Single winning action per metric, chosen deterministically. */
	resolvedActions: Record<RuleMetric, RuleAction>;
	/** List of metrics that had no rule fire (coverage gaps). */
	uncovered: RuleMetric[];
}

/**
 * Rough physiological direction that each action is expected to
 * push the underlying metric. Used to detect obviously contradictory
 * rules (e.g. both "increase" and "decrease" firing on the same
 * metric at the same time).
 */
export const ACTION_DIRECTION: Record<string, 'up' | 'down' | 'hold'> = {
	increase_frequency: 'up',
	deepen: 'up',
	decrease_frequency: 'down',
	reduce_intensity: 'down',
	pause: 'down',
	maintain: 'hold'
};
