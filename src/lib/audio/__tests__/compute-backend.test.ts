// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Compute Backend Selector Tests

import { afterEach, describe, expect, it, vi } from 'vitest';
import {
	fadeHold,
	fadeLinear,
	fadeLogarithmic,
	fadeRaisedCosine,
	getComputeBackend,
	kuramotoMeanPhase,
	kuramotoOrderParameter,
	median,
	phaseDelta,
	phaseWrap,
	setComputeBackend
} from '../compute-backend';

afterEach(() => setComputeBackend('ts'));

describe('compute backend — defaults to TS', () => {
	it('reports "ts" before any setComputeBackend call', () => {
		expect(getComputeBackend()).toBe('ts');
	});
});

describe('TS fallback — fade curves', () => {
	it('linear clamps to [0, 1]', () => {
		expect(fadeLinear(-1)).toBe(0);
		expect(fadeLinear(0.3)).toBeCloseTo(0.3);
		expect(fadeLinear(2)).toBe(1);
	});

	it('raised-cosine has constant-power property', () => {
		for (const p of [0.1, 0.3, 0.5, 0.7, 0.9]) {
			const inG = fadeRaisedCosine(p);
			const outG = fadeRaisedCosine(1 - p);
			expect(inG ** 2 + outG ** 2).toBeCloseTo(1, 5);
		}
	});

	it('logarithmic clips below -40 dB floor', () => {
		expect(fadeLogarithmic(0)).toBe(0);
		expect(fadeLogarithmic(0.005)).toBe(0); // ~ -46 dB
		expect(fadeLogarithmic(1)).toBe(1);
	});

	it('hold steps from 0 to 1 at p=1', () => {
		expect(fadeHold(0)).toBe(0);
		expect(fadeHold(0.999)).toBe(0);
		expect(fadeHold(1)).toBe(1);
	});
});

describe('TS fallback — phase helpers', () => {
	it('phaseWrap wraps into [0, 2π)', () => {
		expect(phaseWrap(0)).toBe(0);
		expect(phaseWrap(-1)).toBeCloseTo(2 * Math.PI - 1, 5);
		expect(phaseWrap(3 * Math.PI)).toBeCloseTo(Math.PI, 5);
		expect(phaseWrap(Number.NaN)).toBe(0);
	});

	it('phaseDelta is shortest signed in (-π, π]', () => {
		expect(phaseDelta(0.1, 2 * Math.PI - 0.1)).toBeCloseTo(0.2, 5);
		expect(phaseDelta(1, 1)).toBeCloseTo(0, 5);
	});

	it('median works for odd + even + empty', () => {
		expect(median([1, 2, 3])).toBe(2);
		expect(median([1, 2, 3, 4])).toBe(2.5);
		expect(median([])).toBe(0);
	});

	it('kuramotoOrderParameter = 1 for aligned population', () => {
		const phases = new Float64Array(10).fill(0.5);
		expect(kuramotoOrderParameter(phases)).toBeCloseTo(1, 6);
	});

	it('kuramotoOrderParameter = 0 for evenly-spread population', () => {
		const n = 64;
		const phases = new Float64Array(n);
		for (let i = 0; i < n; i++) phases[i] = (2 * Math.PI * i) / n;
		expect(kuramotoOrderParameter(phases)).toBeLessThan(1e-10);
	});

	it('kuramotoOrderParameter empty returns 0', () => {
		expect(kuramotoOrderParameter(new Float64Array(0))).toBe(0);
	});

	it('kuramotoMeanPhase reports the common phase when aligned', () => {
		expect(kuramotoMeanPhase(new Float64Array(5).fill(1.2))).toBeCloseTo(1.2, 5);
	});

	it('kuramotoMeanPhase empty returns 0', () => {
		expect(kuramotoMeanPhase(new Float64Array(0))).toBe(0);
	});
});

function makeWasmStubs() {
	return {
		fade_linear: vi.fn().mockReturnValue(0),
		fade_raised_cosine: vi.fn().mockReturnValue(0),
		fade_logarithmic: vi.fn().mockReturnValue(0),
		fade_hold: vi.fn().mockReturnValue(0),
		phase_wrap: vi.fn().mockReturnValue(0),
		phase_delta: vi.fn().mockReturnValue(0),
		median_f64: vi.fn().mockReturnValue(0),
		kuramoto_order_parameter: vi.fn().mockReturnValue(0),
		kuramoto_mean_phase: vi.fn().mockReturnValue(0)
	};
}

describe('WASM routing — setComputeBackend forwards to injected helpers', () => {
	it('fade_linear call routes through WASM when backend = wasm', () => {
		const stubs = makeWasmStubs();
		stubs.fade_linear.mockReturnValue(0.42);
		setComputeBackend('wasm', stubs);
		expect(getComputeBackend()).toBe('wasm');
		expect(fadeLinear(0.5)).toBe(0.42);
		expect(stubs.fade_linear).toHaveBeenCalledWith(0.5);
	});

	it('each helper dispatches to its WASM counterpart', () => {
		const wasm = makeWasmStubs();
		wasm.fade_linear.mockImplementation((x: number) => x * 2);
		wasm.fade_raised_cosine.mockReturnValue(0.5);
		wasm.fade_logarithmic.mockReturnValue(0.25);
		wasm.fade_hold.mockReturnValue(1);
		wasm.phase_wrap.mockReturnValue(1.5);
		wasm.phase_delta.mockReturnValue(-0.3);
		wasm.median_f64.mockReturnValue(7);
		wasm.kuramoto_order_parameter.mockReturnValue(0.8);
		wasm.kuramoto_mean_phase.mockReturnValue(1.1);
		setComputeBackend('wasm', wasm);
		expect(fadeLinear(0.1)).toBe(0.2);
		expect(fadeRaisedCosine(0.1)).toBe(0.5);
		expect(fadeLogarithmic(0.1)).toBe(0.25);
		expect(fadeHold(0.5)).toBe(1);
		expect(phaseWrap(0.1)).toBe(1.5);
		expect(phaseDelta(0.1, 0.2)).toBe(-0.3);
		expect(median([1, 2, 3])).toBe(7);
		expect(kuramotoOrderParameter(new Float64Array([0, 1, 2]))).toBe(0.8);
		expect(kuramotoMeanPhase(new Float64Array([0, 1, 2]))).toBe(1.1);
		expect(wasm.median_f64).toHaveBeenCalled();
		expect(wasm.kuramoto_order_parameter).toHaveBeenCalled();
		expect(wasm.kuramoto_mean_phase).toHaveBeenCalled();
	});

	it('setting backend back to "ts" routes to the pure-TS path', () => {
		const wasm = makeWasmStubs();
		wasm.fade_linear.mockReturnValue(999);
		setComputeBackend('wasm', wasm);
		expect(fadeLinear(0.5)).toBe(999);
		setComputeBackend('ts');
		expect(fadeLinear(0.5)).toBe(0.5);
		expect(wasm.fade_linear).toHaveBeenCalledTimes(1);
	});

	it('wasm request without helpers payload stays on TS', () => {
		setComputeBackend('wasm');
		expect(getComputeBackend()).toBe('ts');
	});
});
