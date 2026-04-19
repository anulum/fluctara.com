// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Client-Side Risk Scoring
//
// Weighted threshold-breach risk model. Each metric carries a warn
// level, a danger level, a direction (breaches above or below), and
// a relative weight. Score = Σ weight · severityFactor normalised
// to [0, 1] against the total registered weight.
//
// This is a lightweight fallback so the /app/predictive surface still
// has a meaningful risk readout when the server's richer model is
// unreachable. Not a replacement for clinical risk assessment.

import type { MetricThreshold, RiskLevel } from './types';

type Severity = 'safe' | 'warn' | 'danger';

function severityFactor(
	value: number,
	threshold: MetricThreshold
): { severity: Severity; factor: number } {
	const { warn, danger, direction } = threshold;
	if (direction === 'above') {
		if (value >= danger) return { severity: 'danger', factor: 1 };
		if (value >= warn) {
			const range = Math.max(1e-9, danger - warn);
			const ratio = Math.max(0, Math.min(1, (value - warn) / range));
			// Linear ramp from 0 at warn to 1 at danger, so the final
			// score lands in the 'warn' label band when mid-range and
			// only crosses into 'danger' near the danger threshold.
			return { severity: 'warn', factor: ratio };
		}
		return { severity: 'safe', factor: 0 };
	}
	if (value <= danger) return { severity: 'danger', factor: 1 };
	if (value <= warn) {
		const range = Math.max(1e-9, warn - danger);
		const ratio = Math.max(0, Math.min(1, (warn - value) / range));
		return { severity: 'warn', factor: ratio };
	}
	return { severity: 'safe', factor: 0 };
}

/**
 * Multiple thresholds can share a metric (e.g. heartRate above AND
 * below). Group them per metric and take the worst severity / highest
 * factor for each so a one-directional breach is not diluted by the
 * quiet opposite-direction threshold.
 *
 * Only metrics that were actually sampled contribute to `totalWeight`
 * — unsampled metrics add zero on both sides of the ratio so the
 * score reflects the *observed* risk rather than the *possible* risk.
 */
export function scoreRisk(
	samples: Record<string, number>,
	thresholds: ReadonlyArray<MetricThreshold>
): RiskLevel {
	const breaches: RiskLevel['breaches'] = [];
	const grouped = new Map<string, MetricThreshold[]>();
	for (const t of thresholds) {
		const bucket = grouped.get(t.metric) ?? [];
		bucket.push(t);
		grouped.set(t.metric, bucket);
	}
	let totalWeight = 0;
	let weighted = 0;
	for (const [metric, group] of grouped) {
		const value = samples[metric];
		if (typeof value !== 'number' || !Number.isFinite(value)) continue;
		let maxFactor = 0;
		let maxSeverity: Severity = 'safe';
		let weight = 0;
		for (const t of group) {
			const { severity, factor } = severityFactor(value, t);
			if (factor > maxFactor) {
				maxFactor = factor;
				maxSeverity = severity;
			}
			weight = Math.max(weight, Math.max(0, t.weight));
		}
		totalWeight += weight;
		weighted += weight * maxFactor;
		if (maxSeverity !== 'safe') {
			breaches.push({
				metric,
				value,
				severity: maxSeverity === 'warn' ? 'warn' : 'danger'
			});
		}
	}
	const score = totalWeight > 0 ? Math.min(1, weighted / totalWeight) : 0;
	const label: RiskLevel['label'] =
		score >= 0.66 ? 'danger' : score >= 0.33 ? 'warn' : score > 0 ? 'watch' : 'safe';
	return { score, label, breaches };
}

/** A reasonable default threshold set for basic biometric monitoring. */
export const DEFAULT_THRESHOLDS: ReadonlyArray<MetricThreshold> = [
	{ metric: 'heartRate', warn: 95, danger: 120, direction: 'above', weight: 1 },
	{ metric: 'heartRate', warn: 55, danger: 40, direction: 'below', weight: 1 },
	{ metric: 'hrvRmssd', warn: 30, danger: 15, direction: 'below', weight: 0.8 },
	{ metric: 'spo2', warn: 94, danger: 90, direction: 'below', weight: 1.2 },
	{ metric: 'temperature', warn: 37.8, danger: 39, direction: 'above', weight: 1 },
	{ metric: 'temperature', warn: 36, danger: 35, direction: 'below', weight: 0.6 }
];
