// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Federated Learning Consensus (pure)
//
// Local preview of the federated aggregator's math so /app/federated
// can show clients what their submission will contribute to the
// global protocol before it leaves the device.

import type {
	ClientUpdate,
	ConsensusWeights,
	ConvergenceMetric,
	PrivacyBudget
} from './types';
import { DEFAULT_EPSILON, DEFAULT_SENSITIVITY } from './types';

function sanitiseWeight(w: number | undefined): number {
	if (typeof w !== 'number' || !Number.isFinite(w) || w < 0) return 0;
	return w;
}

/**
 * Federated averaging (McMahan et al. 2017): each client update is
 * weighted by its submitted `weight` (default 1), the global
 * parameter is the weighted mean across clients. Missing parameter
 * keys default to zero contribution for that client.
 */
export function fedAvg(updates: ReadonlyArray<ClientUpdate>): ConsensusWeights {
	const accum: Record<string, number> = {};
	const weightSum: Record<string, number> = {};
	let totalWeight = 0;
	let protocol_id = '';

	for (const update of updates) {
		const w = sanitiseWeight(update.weight ?? 1);
		if (w === 0) continue;
		if (!protocol_id) protocol_id = update.protocol_id;
		totalWeight += w;
		for (const [key, raw] of Object.entries(update.parameters)) {
			if (typeof raw !== 'number' || !Number.isFinite(raw)) continue;
			accum[key] = (accum[key] ?? 0) + raw * w;
			weightSum[key] = (weightSum[key] ?? 0) + w;
		}
	}

	const parameters: Record<string, number> = {};
	for (const key of Object.keys(accum)) {
		const denom = weightSum[key];
		if (denom > 0) parameters[key] = accum[key] / denom;
	}

	return {
		protocol_id: protocol_id || 'global',
		parameters,
		totalWeight,
		participants: updates.filter((u) => sanitiseWeight(u.weight ?? 1) > 0).length
	};
}

/**
 * L2 distance + max absolute delta + per-parameter delta between
 * two consensus weights. Missing keys in one side are treated as
 * zero so additions / removals surface as deltas rather than
 * crashes.
 */
export function convergenceMetric(
	a: ConsensusWeights,
	b: ConsensusWeights
): ConvergenceMetric {
	const keys = new Set([...Object.keys(a.parameters), ...Object.keys(b.parameters)]);
	let sq = 0;
	let maxDelta = 0;
	const perParameter: Record<string, number> = {};
	for (const key of keys) {
		const av = a.parameters[key] ?? 0;
		const bv = b.parameters[key] ?? 0;
		const delta = bv - av;
		perParameter[key] = delta;
		sq += delta * delta;
		const absDelta = Math.abs(delta);
		if (absDelta > maxDelta) maxDelta = absDelta;
	}
	return { l2Distance: Math.sqrt(sq), maxDelta, perParameter };
}

/**
 * Compose a privacy-budget summary given an epsilon / sensitivity
 * pair and a round budget. Uses the standard Laplace-mechanism
 * relationship b = sensitivity / ε. `expectedNoiseMagnitude` is the
 * mean |X| of a Laplace(0, b) draw, which equals b.
 */
export function privacyBudget(
	epsilon: number = DEFAULT_EPSILON,
	sensitivity: number = DEFAULT_SENSITIVITY,
	rounds: number = 1
): PrivacyBudget {
	const safeEpsilon = epsilon > 0 ? epsilon : Number.POSITIVE_INFINITY;
	const safeSensitivity = sensitivity >= 0 ? sensitivity : 0;
	const noiseScale = safeEpsilon === Number.POSITIVE_INFINITY ? 0 : safeSensitivity / safeEpsilon;
	const safeRounds = rounds > 0 ? rounds : 1;
	return {
		epsilon: safeEpsilon === Number.POSITIVE_INFINITY ? Infinity : safeEpsilon,
		sensitivity: safeSensitivity,
		noiseScale,
		expectedNoiseMagnitude: noiseScale,
		perRoundBudget: safeEpsilon / safeRounds
	};
}

/**
 * Relative contribution of a single client update to the global
 * consensus — the fraction of total weight this client carries. A
 * sanity check so users see how much their data is about to
 * influence the aggregate.
 */
export function contributionFraction(
	update: ClientUpdate,
	updates: ReadonlyArray<ClientUpdate>
): number {
	const myWeight = sanitiseWeight(update.weight ?? 1);
	if (myWeight === 0) return 0;
	let totalWeight = 0;
	for (const u of updates) totalWeight += sanitiseWeight(u.weight ?? 1);
	return totalWeight > 0 ? myWeight / totalWeight : 0;
}
