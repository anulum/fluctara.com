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
});

describe('WASM routing — setComputeBackend forwards to injected helpers', () => {
	it('fade_linear call routes through WASM when backend = wasm', () => {
		const fade_linear = vi.fn().mockReturnValue(0.42);
		const fade_raised_cosine = vi.fn().mockReturnValue(0);
		const fade_logarithmic = vi.fn().mockReturnValue(0);
		const fade_hold = vi.fn().mockReturnValue(0);
		const phase_wrap = vi.fn().mockReturnValue(0);
		const phase_delta = vi.fn().mockReturnValue(0);
		const median_f64 = vi.fn().mockReturnValue(0);
		setComputeBackend('wasm', {
			fade_linear,
			fade_raised_cosine,
			fade_logarithmic,
			fade_hold,
			phase_wrap,
			phase_delta,
			median_f64
		});
		expect(getComputeBackend()).toBe('wasm');
		expect(fadeLinear(0.5)).toBe(0.42);
		expect(fade_linear).toHaveBeenCalledWith(0.5);
	});

	it('each helper dispatches to its WASM counterpart', () => {
		const wasm = {
			fade_linear: vi.fn((x: number) => x * 2),
			fade_raised_cosine: vi.fn(() => 0.5),
			fade_logarithmic: vi.fn(() => 0.25),
			fade_hold: vi.fn(() => 1),
			phase_wrap: vi.fn(() => 1.5),
			phase_delta: vi.fn(() => -0.3),
			median_f64: vi.fn(() => 7)
		};
		setComputeBackend('wasm', wasm);
		expect(fadeLinear(0.1)).toBe(0.2);
		expect(fadeRaisedCosine(0.1)).toBe(0.5);
		expect(fadeLogarithmic(0.1)).toBe(0.25);
		expect(fadeHold(0.5)).toBe(1);
		expect(phaseWrap(0.1)).toBe(1.5);
		expect(phaseDelta(0.1, 0.2)).toBe(-0.3);
		expect(median([1, 2, 3])).toBe(7);
		expect(wasm.median_f64).toHaveBeenCalled();
	});

	it('setting backend back to "ts" routes to the pure-TS path', () => {
		const wasm = {
			fade_linear: vi.fn(() => 999),
			fade_raised_cosine: vi.fn(() => 999),
			fade_logarithmic: vi.fn(() => 999),
			fade_hold: vi.fn(() => 999),
			phase_wrap: vi.fn(() => 999),
			phase_delta: vi.fn(() => 999),
			median_f64: vi.fn(() => 999)
		};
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
