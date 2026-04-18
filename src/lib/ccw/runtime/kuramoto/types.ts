// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Kuramoto Sync Types
//
// Multi-oscillator synchronisation model (Kuramoto 1975).
//
//   dθ_i/dt = ω_i + (K/N) Σ sin(θ_j - θ_i)
//
// where θ_i is the phase of oscillator i, ω_i is its natural angular
// frequency, K is the coupling strength, and N is the oscillator
// count. The order parameter `R = |1/N Σ e^(iθ_j)|` reports
// coherence: 0 = disordered, 1 = fully locked.

export interface KuramotoConfig {
	oscillatorCount: number;
	couplingForce: number;
	naturalFrequencyMeanHz: number;
	naturalFrequencySpreadHz: number;
	stepDt: number;
	noiseLevel: number;
}

export interface KuramotoState {
	phases: Float64Array;
	frequenciesRad: Float64Array;
	stepCount: number;
	elapsedSec: number;
	orderParameter: number;
	meanPhaseRad: number;
}

export type TargetId =
	| 'deep_sleep'
	| 'vagal_reset'
	| 'focus'
	| 'meditation'
	| 'gamma_burst'
	| 'theta_alpha_bridge';

export interface TargetPreset {
	id: TargetId;
	label: string;
	description: string;
	config: KuramotoConfig;
}

export const DEFAULT_STEP_DT = 0.01;
export const DEFAULT_OSCILLATOR_COUNT = 32;
export const KURAMOTO_TICK_MS = 33; // ~30 Hz tick rate
