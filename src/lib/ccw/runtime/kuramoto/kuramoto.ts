// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Kuramoto Integrator (pure)
//
// Euler step of the Kuramoto model. Typed-array storage so the hot
// loop avoids Array allocations. Deterministic random sampling via
// a xorshift64 seed so runs are reproducible; swap for a time-seed
// when the caller wants a fresh walk.

import { TWO_PI } from '../crossmodal/types';
import type { KuramotoConfig, KuramotoState } from './types';

function xorshift64(seed: bigint): () => number {
	let state = seed === 0n ? 0xDEAD_BEEF_CAFE_BABEn : seed;
	const mask = (1n << 64n) - 1n;
	return () => {
		let x = state;
		x ^= (x << 13n) & mask;
		x ^= x >> 7n;
		x ^= (x << 17n) & mask;
		state = x & mask;
		// Scale to [0, 1)
		return Number(x & ((1n << 53n) - 1n)) / Number(1n << 53n);
	};
}

function sampleNormal(rand: () => number): number {
	// Box–Muller
	const u1 = Math.max(rand(), 1e-12);
	const u2 = rand();
	return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
}

/**
 * Initialise a fresh oscillator population. Phases start uniform in
 * [0, 2π); natural frequencies are drawn from a normal distribution
 * around `naturalFrequencyMeanHz` × 2π with standard deviation
 * `naturalFrequencySpreadHz` × 2π.
 */
export function initKuramoto(config: KuramotoConfig, seed: bigint = 1n): KuramotoState {
	const n = Math.max(1, Math.floor(config.oscillatorCount));
	const rand = xorshift64(seed);
	const phases = new Float64Array(n);
	const frequenciesRad = new Float64Array(n);
	const meanRad = TWO_PI * config.naturalFrequencyMeanHz;
	const spreadRad = TWO_PI * Math.max(0, config.naturalFrequencySpreadHz);
	for (let i = 0; i < n; i++) {
		phases[i] = rand() * TWO_PI;
		frequenciesRad[i] = meanRad + spreadRad * sampleNormal(rand);
	}
	return {
		phases,
		frequenciesRad,
		stepCount: 0,
		elapsedSec: 0,
		orderParameter: orderParameter(phases),
		meanPhaseRad: meanPhase(phases)
	};
}

/**
 * Complex-sum magnitude over unit-phase exponentials.
 * `R = |1/N Σ exp(iθ)|`.
 */
export function orderParameter(phases: Float64Array): number {
	const n = phases.length;
	if (n === 0) return 0;
	let sumRe = 0;
	let sumIm = 0;
	for (let i = 0; i < n; i++) {
		sumRe += Math.cos(phases[i]);
		sumIm += Math.sin(phases[i]);
	}
	return Math.sqrt(sumRe * sumRe + sumIm * sumIm) / n;
}

/** Mean phase (argument of the complex order parameter). */
export function meanPhase(phases: Float64Array): number {
	const n = phases.length;
	if (n === 0) return 0;
	let sumRe = 0;
	let sumIm = 0;
	for (let i = 0; i < n; i++) {
		sumRe += Math.cos(phases[i]);
		sumIm += Math.sin(phases[i]);
	}
	return Math.atan2(sumIm, sumRe);
}

function wrap(rad: number): number {
	const m = rad % TWO_PI;
	return m < 0 ? m + TWO_PI : m;
}

/**
 * Advance the system by `dt` seconds using an Euler step. Uses the
 * mean-field short-circuit so the cost is O(N) per step instead of
 * the naive O(N²) pair sum.
 *
 *   dθ_i = (ω_i + K·R·sin(ψ - θ_i) + η) · dt
 *
 * where `R` and `ψ` are the current order parameter and mean phase,
 * and `η` is a small gaussian noise term when `noiseLevel > 0`.
 */
export function step(state: KuramotoState, config: KuramotoConfig, rand?: () => number): KuramotoState {
	const n = state.phases.length;
	if (n === 0) return state;
	const dt = Math.max(1e-6, config.stepDt);
	const k = config.couplingForce;
	const r = orderParameter(state.phases);
	const psi = meanPhase(state.phases);
	const noise = config.noiseLevel;
	const drawNoise = rand ?? Math.random;
	const phases = new Float64Array(n);
	for (let i = 0; i < n; i++) {
		const coupling = k * r * Math.sin(psi - state.phases[i]);
		const eta = noise > 0 ? noise * (drawNoise() * 2 - 1) : 0;
		phases[i] = wrap(state.phases[i] + (state.frequenciesRad[i] + coupling + eta) * dt);
	}
	const nextR = orderParameter(phases);
	return {
		phases,
		frequenciesRad: state.frequenciesRad,
		stepCount: state.stepCount + 1,
		elapsedSec: state.elapsedSec + dt,
		orderParameter: nextR,
		meanPhaseRad: meanPhase(phases)
	};
}
