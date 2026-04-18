// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Federated Learning Types

/**
 * A single client's update as it would be submitted to the
 * federated aggregator. `weight` defaults to `evs_score` but any
 * non-negative scalar (sample count, confidence) is accepted.
 */
export interface ClientUpdate {
	protocol_id: string;
	parameters: Record<string, number>;
	weight?: number;
}

export interface ConsensusWeights {
	protocol_id: string;
	parameters: Record<string, number>;
	totalWeight: number;
	participants: number;
}

export interface ConvergenceMetric {
	l2Distance: number;
	maxDelta: number;
	perParameter: Record<string, number>;
}

export interface PrivacyBudget {
	epsilon: number;
	sensitivity: number;
	noiseScale: number; // b in Lap(b) — scale parameter
	expectedNoiseMagnitude: number; // mean |X| for X ~ Lap(b) = b
	perRoundBudget: number; // ε allotted per round under parallel composition
}

/**
 * Default DP hyper-parameters mirroring the fluctara/api/v1/federated
 * aggregator. Sensitivity is the EVS-normalised `1.0` per the
 * consensus endpoint's weight_cap argument.
 */
export const DEFAULT_SENSITIVITY = 1.0;
export const DEFAULT_EPSILON = 1.0;
