// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Kuramoto Integrator Tests

import { describe, expect, it } from 'vitest';
import { initKuramoto, meanPhase, orderParameter, step } from '../kuramoto';
import { getTargetPreset, listTargetIds, TARGET_PRESETS } from '../presets';
import type { KuramotoConfig } from '../types';

const baseConfig: KuramotoConfig = {
	oscillatorCount: 32,
	couplingForce: 4,
	naturalFrequencyMeanHz: 1,
	naturalFrequencySpreadHz: 0.2,
	stepDt: 0.01,
	noiseLevel: 0
};

describe('orderParameter', () => {
	it('= 1 when every oscillator is phase-aligned', () => {
		const phases = new Float64Array(10).fill(0.5);
		expect(orderParameter(phases)).toBeCloseTo(1, 6);
	});

	it('= 0 when phases are evenly spread around the circle', () => {
		const n = 64;
		const phases = new Float64Array(n);
		for (let i = 0; i < n; i++) phases[i] = (2 * Math.PI * i) / n;
		expect(orderParameter(phases)).toBeLessThan(1e-10);
	});

	it('in [0, 1] for random configurations', () => {
		const phases = new Float64Array([0.1, 1.2, 3.3, 4.5, 5.8, 6.1]);
		const r = orderParameter(phases);
		expect(r).toBeGreaterThanOrEqual(0);
		expect(r).toBeLessThanOrEqual(1);
	});

	it('empty input returns 0', () => {
		expect(orderParameter(new Float64Array(0))).toBe(0);
	});
});

describe('meanPhase', () => {
	it('reports the common phase when all aligned', () => {
		const phases = new Float64Array(5).fill(1.2);
		expect(meanPhase(phases)).toBeCloseTo(1.2, 5);
	});

	it('empty input returns 0', () => {
		expect(meanPhase(new Float64Array(0))).toBe(0);
	});
});

describe('initKuramoto', () => {
	it('creates the requested number of oscillators', () => {
		const s = initKuramoto(baseConfig, 42n);
		expect(s.phases).toHaveLength(32);
		expect(s.frequenciesRad).toHaveLength(32);
	});

	it('places phases in [0, 2π)', () => {
		const s = initKuramoto(baseConfig, 42n);
		for (const p of s.phases) {
			expect(p).toBeGreaterThanOrEqual(0);
			expect(p).toBeLessThan(2 * Math.PI);
		}
	});

	it('is reproducible for the same seed', () => {
		const a = initKuramoto(baseConfig, 42n);
		const b = initKuramoto(baseConfig, 42n);
		expect(Array.from(a.phases)).toEqual(Array.from(b.phases));
		expect(Array.from(a.frequenciesRad)).toEqual(Array.from(b.frequenciesRad));
	});

	it('differs for different seeds', () => {
		const a = initKuramoto(baseConfig, 1n);
		const b = initKuramoto(baseConfig, 2n);
		expect(Array.from(a.phases)).not.toEqual(Array.from(b.phases));
	});

	it('clamps oscillatorCount to at least 1', () => {
		const s = initKuramoto({ ...baseConfig, oscillatorCount: 0 }, 1n);
		expect(s.phases).toHaveLength(1);
	});
});

describe('step — convergence under strong coupling', () => {
	it('increases the order parameter under K ≫ spread', () => {
		const config: KuramotoConfig = { ...baseConfig, couplingForce: 12, noiseLevel: 0 };
		let state = initKuramoto(config, 99n);
		const initialR = state.orderParameter;
		for (let i = 0; i < 500; i++) state = step(state, config);
		expect(state.orderParameter).toBeGreaterThan(initialR);
		expect(state.orderParameter).toBeGreaterThan(0.5);
	});

	it('increments stepCount and elapsedSec', () => {
		let state = initKuramoto(baseConfig, 1n);
		state = step(state, baseConfig);
		expect(state.stepCount).toBe(1);
		expect(state.elapsedSec).toBeCloseTo(baseConfig.stepDt, 5);
	});

	it('does not mutate the input state', () => {
		const state0 = initKuramoto(baseConfig, 1n);
		const snapshot = Array.from(state0.phases);
		step(state0, baseConfig);
		expect(Array.from(state0.phases)).toEqual(snapshot);
		expect(state0.stepCount).toBe(0);
	});

	it('keeps phases in [0, 2π)', () => {
		let state = initKuramoto(baseConfig, 1n);
		for (let i = 0; i < 100; i++) state = step(state, baseConfig);
		for (const p of state.phases) {
			expect(p).toBeGreaterThanOrEqual(0);
			expect(p).toBeLessThan(2 * Math.PI);
		}
	});
});

describe('step — edge cases', () => {
	it('empty oscillator array passes through unchanged', () => {
		const s = { phases: new Float64Array(0), frequenciesRad: new Float64Array(0), stepCount: 0, elapsedSec: 0, orderParameter: 0, meanPhaseRad: 0 };
		expect(step(s, baseConfig)).toBe(s);
	});

	it('stepDt floor prevents zero-dt integration', () => {
		let state = initKuramoto(baseConfig, 1n);
		state = step(state, { ...baseConfig, stepDt: 0 });
		expect(state.elapsedSec).toBeGreaterThan(0);
	});
});

describe('TARGET_PRESETS + getTargetPreset + listTargetIds', () => {
	it('exposes six built-in targets', () => {
		expect(Object.keys(TARGET_PRESETS)).toHaveLength(6);
		expect(listTargetIds()).toHaveLength(6);
	});

	it('every preset has non-negative config parameters', () => {
		for (const preset of Object.values(TARGET_PRESETS)) {
			expect(preset.config.oscillatorCount).toBeGreaterThan(0);
			expect(preset.config.couplingForce).toBeGreaterThan(0);
			expect(preset.config.naturalFrequencyMeanHz).toBeGreaterThan(0);
			expect(preset.config.naturalFrequencySpreadHz).toBeGreaterThanOrEqual(0);
		}
	});

	it('getTargetPreset returns null for unknown id', () => {
		expect(getTargetPreset('no-such-target')).toBeNull();
	});

	it('getTargetPreset returns the record for known ids', () => {
		expect(getTargetPreset('focus')?.id).toBe('focus');
	});
});
