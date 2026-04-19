// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Crossfade Curve Tests

import { describe, expect, it } from 'vitest';
import {
	complementaryFadeGain,
	fadeGain,
	holdFade,
	linearFade,
	logarithmicFade,
	raisedCosineFade
} from '../crossfade';

describe('linearFade', () => {
	it('returns the input for valid range', () => {
		expect(linearFade(0)).toBe(0);
		expect(linearFade(0.5)).toBe(0.5);
		expect(linearFade(1)).toBe(1);
	});

	it('clamps out-of-range input', () => {
		expect(linearFade(-0.5)).toBe(0);
		expect(linearFade(2)).toBe(1);
		expect(linearFade(NaN)).toBe(1);
	});
});

describe('logarithmicFade', () => {
	it('returns 0 at p=0', () => {
		expect(logarithmicFade(0)).toBe(0);
	});

	it('returns 1 at p=1', () => {
		expect(logarithmicFade(1)).toBe(1);
	});

	it('clips below -40 dB floor', () => {
		// p = 0.005 → 20*log10(0.005) ≈ -46 dB → below -40 floor → 0
		expect(logarithmicFade(0.005)).toBe(0);
	});

	it('is monotonically non-decreasing', () => {
		let prev = 0;
		for (let i = 0; i <= 100; i++) {
			const v = logarithmicFade(i / 100);
			expect(v).toBeGreaterThanOrEqual(prev);
			prev = v;
		}
	});
});

describe('raisedCosineFade', () => {
	it('0 at p=0', () => {
		expect(raisedCosineFade(0)).toBe(0);
	});

	it('1 at p=1', () => {
		expect(raisedCosineFade(1)).toBeCloseTo(1, 5);
	});

	it('sin(pi/4) at p=0.5', () => {
		expect(raisedCosineFade(0.5)).toBeCloseTo(Math.SQRT1_2, 5);
	});

	it('constant-power property: f(p)^2 + f(1-p)^2 ≈ 1', () => {
		for (const p of [0.1, 0.3, 0.5, 0.7, 0.9]) {
			const sumSq = raisedCosineFade(p) ** 2 + raisedCosineFade(1 - p) ** 2;
			expect(sumSq).toBeCloseTo(1, 5);
		}
	});
});

describe('holdFade', () => {
	it('is 0 until p=1, then 1', () => {
		expect(holdFade(0)).toBe(0);
		expect(holdFade(0.5)).toBe(0);
		expect(holdFade(0.999)).toBe(0);
		expect(holdFade(1)).toBe(1);
	});
});

describe('fadeGain dispatcher', () => {
	it('routes to the correct curve', () => {
		expect(fadeGain('linear', 0.5)).toBe(0.5);
		expect(fadeGain('logarithmic', 1)).toBe(1);
		expect(fadeGain('raised-cosine', 0.5)).toBeCloseTo(Math.SQRT1_2, 5);
		expect(fadeGain('hold', 0.99)).toBe(0);
	});
});

describe('complementaryFadeGain', () => {
	it('linear: 1 - p', () => {
		expect(complementaryFadeGain('linear', 0.3)).toBeCloseTo(0.7, 5);
	});

	it('raised-cosine: cos(pi*p/2)', () => {
		expect(complementaryFadeGain('raised-cosine', 0.5)).toBeCloseTo(Math.SQRT1_2, 5);
	});

	it('hold: 1 while p<1, 0 at p=1', () => {
		expect(complementaryFadeGain('hold', 0)).toBe(1);
		expect(complementaryFadeGain('hold', 0.5)).toBe(1);
		expect(complementaryFadeGain('hold', 1)).toBe(0);
	});

	it('constant-power with raised-cosine: in^2 + out^2 ≈ 1', () => {
		for (const p of [0.2, 0.5, 0.8]) {
			const inG = fadeGain('raised-cosine', p);
			const outG = complementaryFadeGain('raised-cosine', p);
			expect(inG ** 2 + outG ** 2).toBeCloseTo(1, 5);
		}
	});
});
