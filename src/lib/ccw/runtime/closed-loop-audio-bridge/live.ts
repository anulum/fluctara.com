// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Live closed-loop bridge helpers

import type { AdaptationRule } from '../closed-loop/types';

export const LIVE_CLOSED_LOOP_DEFAULTS: Record<string, number> = {
	heart_rate: 72,
	hrv_rmssd: 42,
	hrv_sdnn: 50,
	coherence: 0.55,
	stress: 0.5,
	respiratory_rate: 6,
	eeg_alpha: 0.32,
	eeg_theta: 0.22,
	eeg_beta: 0.18,
	eeg_gamma: 0.11
};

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

export type LiveClosedLoopTelemetry = {
	heartRate?: number | null;
	hrvRmssd?: number | null;
	hrvSdnn?: number | null;
	hrvCoherence?: number | null;
	stress?: number | null;
	respiratoryRate?: number | null;
	eegBands?: {
		alpha?: number | null;
		beta?: number | null;
		gamma?: number | null;
		theta?: number | null;
	} | null;
};

export function buildClosedLoopTelemetrySnapshot(
	source: LiveClosedLoopTelemetry,
	overrides: Record<string, unknown> = {}
): Record<string, number> {
	return clampMetricSnapshot(
		{
			heart_rate: source.heartRate,
			hrv_rmssd: source.hrvRmssd,
			hrv_sdnn: source.hrvSdnn,
			coherence: source.hrvCoherence,
			stress: source.stress,
			respiratory_rate: source.respiratoryRate,
			eeg_alpha: source.eegBands?.alpha,
			eeg_theta: source.eegBands?.theta,
			eeg_beta: source.eegBands?.beta,
			eeg_gamma: source.eegBands?.gamma,
			...overrides
		},
		LIVE_CLOSED_LOOP_DEFAULTS
	);
}
