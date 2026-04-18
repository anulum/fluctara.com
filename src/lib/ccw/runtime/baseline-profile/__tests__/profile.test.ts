// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Baseline Profile Tests

import { describe, expect, it } from 'vitest';
import { analyseBaseline, normaliseBandPower } from '../profile';

describe('analyseBaseline — structural invariants', () => {
	it('empty input returns zeroed analysis', () => {
		const out = analyseBaseline({});
		expect(out.totalPower).toBe(0);
		expect(out.dominantBand).toBeUndefined();
		expect(out.relative.alpha).toBe(0);
		expect(out.flags).toEqual([]);
		expect(out.spectralEntropy).toBe(0);
	});

	it('relative powers sum to 1 when any band is present', () => {
		const out = analyseBaseline({ delta: 10, theta: 5, alpha: 20, beta: 8, gamma: 2 });
		const sum = out.relative.delta + out.relative.theta + out.relative.alpha + out.relative.beta + out.relative.gamma;
		expect(sum).toBeCloseTo(1, 5);
	});

	it('dominant band is the strongest absolute power', () => {
		const out = analyseBaseline({ delta: 1, theta: 1, alpha: 10, beta: 1, gamma: 1 });
		expect(out.dominantBand).toBe('alpha');
	});

	it('alphaThetaRatio = alpha / theta when theta > 0', () => {
		const out = analyseBaseline({ alpha: 20, theta: 10 });
		expect(out.alphaThetaRatio).toBeCloseTo(2, 5);
	});

	it('alphaThetaRatio undefined when theta = 0', () => {
		expect(analyseBaseline({ alpha: 5 }).alphaThetaRatio).toBeUndefined();
	});

	it('betaAlphaRatio undefined when alpha = 0', () => {
		expect(analyseBaseline({ beta: 5 }).betaAlphaRatio).toBeUndefined();
	});

	it('ignores negative / non-finite values', () => {
		const out = analyseBaseline({
			delta: -5,
			theta: Number.NaN,
			alpha: 10,
			beta: Number.POSITIVE_INFINITY
		} as unknown as Record<string, number>);
		expect(out.totalPower).toBe(10);
		expect(out.dominantBand).toBe('alpha');
	});
});

describe('spectral entropy', () => {
	it('= 1 for a perfectly uniform spectrum', () => {
		const out = analyseBaseline({ delta: 1, theta: 1, alpha: 1, beta: 1, gamma: 1 });
		expect(out.spectralEntropy).toBeCloseTo(1, 5);
	});

	it('= 0 when all power concentrates in one band', () => {
		const out = analyseBaseline({ alpha: 100 });
		expect(out.spectralEntropy).toBeCloseTo(0, 5);
	});

	it('sits between 0 and 1 for a mixed spectrum', () => {
		const out = analyseBaseline({ delta: 20, theta: 10, alpha: 30, beta: 15, gamma: 5 });
		expect(out.spectralEntropy).toBeGreaterThan(0);
		expect(out.spectralEntropy).toBeLessThan(1);
	});
});

describe('analyseBaseline — flags', () => {
	it('flags a band below the healthy range as info', () => {
		const out = analyseBaseline({ delta: 1, alpha: 20, beta: 1, theta: 2, gamma: 0.5 });
		// delta 4.2% vs healthy 15–30% → info flag
		expect(out.flags.some((f) => f.severity === 'info' && f.message.startsWith('delta'))).toBe(true);
	});

	it('flags a band above the healthy range as warn', () => {
		const out = analyseBaseline({ delta: 50, alpha: 10, beta: 10, theta: 10, gamma: 10 });
		// delta 55% vs healthy 15–30% → warn flag
		expect(out.flags.some((f) => f.severity === 'warn' && f.message.startsWith('delta'))).toBe(true);
	});

	it('flags alpha/theta ratio < 0.5 as warn', () => {
		const out = analyseBaseline({ alpha: 2, theta: 10, delta: 20, beta: 10, gamma: 3 });
		expect(out.flags.some((f) => f.severity === 'warn' && f.message.includes('alpha/theta'))).toBe(true);
	});

	it('flags beta/alpha ratio > 2 as warn', () => {
		const out = analyseBaseline({ alpha: 5, beta: 20, delta: 15, theta: 8, gamma: 5 });
		expect(out.flags.some((f) => f.severity === 'warn' && f.message.includes('beta/alpha'))).toBe(true);
	});

	it('a well-balanced spectrum passes without flags', () => {
		// Pick fractions centred in every healthy band (sum to 1.00).
		const out = analyseBaseline({ delta: 22, theta: 12, alpha: 30, beta: 18, gamma: 6 });
		expect(out.flags.some((f) => f.severity === 'warn')).toBe(false);
	});
});

describe('normaliseBandPower', () => {
	it('accepts canonical lowercase keys', () => {
		expect(normaliseBandPower({ alpha: 5, theta: 2 })).toEqual({ alpha: 5, theta: 2 });
	});

	it('accepts PascalCase / UPPERCASE keys', () => {
		expect(normaliseBandPower({ Alpha: 5, BETA: 2 })).toEqual({ alpha: 5, beta: 2 });
	});

	it('accepts suffix / prefix annotations', () => {
		expect(normaliseBandPower({ alpha_abs: 3, power_beta: 2, theta_uvsq: 1 })).toEqual({
			alpha: 3,
			beta: 2,
			theta: 1
		});
	});

	it('ignores unknown keys and non-number values', () => {
		expect(normaliseBandPower({ mystery: 10, alpha: 'not a number' })).toEqual({});
	});

	it('empty input produces empty output', () => {
		expect(normaliseBandPower({})).toEqual({});
	});
});
