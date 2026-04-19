// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Master Clock Tests

import { describe, expect, it } from 'vitest';
import {
	crossedZero,
	cyclesElapsed,
	phaseAt,
	phaseDelta,
	qualityFor,
	wrapPhase
} from '../master-clock';
import { PHASE_LOCK_TOLERANCE_RAD, TWO_PI } from '../types';

describe('wrapPhase', () => {
	it('maps values in [0, 2π) unchanged', () => {
		expect(wrapPhase(0)).toBe(0);
		expect(wrapPhase(Math.PI)).toBeCloseTo(Math.PI, 5);
	});

	it('wraps values above 2π', () => {
		expect(wrapPhase(TWO_PI + 0.1)).toBeCloseTo(0.1, 5);
		expect(wrapPhase(3 * TWO_PI + 1)).toBeCloseTo(1, 5);
	});

	it('wraps negative values into positive', () => {
		expect(wrapPhase(-0.5)).toBeCloseTo(TWO_PI - 0.5, 5);
	});

	it('returns 0 for NaN', () => {
		expect(wrapPhase(NaN)).toBe(0);
	});
});

describe('phaseDelta', () => {
	it('zero when both phases match', () => {
		expect(phaseDelta(1, 1)).toBeCloseTo(0, 5);
	});

	it('positive when a leads b by < π', () => {
		expect(phaseDelta(1, 0.5)).toBeCloseTo(0.5, 5);
	});

	it('negative when a lags b', () => {
		expect(phaseDelta(0.5, 1)).toBeCloseTo(-0.5, 5);
	});

	it('chooses the short way around the circle', () => {
		// a=0.1, b=2π - 0.1 → short path is +0.2, not the long -6.08
		expect(phaseDelta(0.1, TWO_PI - 0.1)).toBeCloseTo(0.2, 5);
	});

	it('is bounded in (-π, π]', () => {
		for (const [a, b] of [
			[0, 0],
			[Math.PI, 0],
			[0, Math.PI],
			[3 * TWO_PI, TWO_PI],
			[-1, 1]
		]) {
			const d = phaseDelta(a, b);
			expect(d).toBeGreaterThan(-Math.PI - 1e-9);
			expect(d).toBeLessThanOrEqual(Math.PI + 1e-9);
		}
	});
});

describe('phaseAt', () => {
	it('starts at offset at t = startedAt', () => {
		expect(phaseAt(10, 0, 0, 1.23)).toBeCloseTo(1.23, 5);
	});

	it('completes one full cycle in 1/frequency seconds', () => {
		// 10 Hz → period 0.1 s = 100 ms → phase wraps back to 0
		expect(phaseAt(10, 0, 100)).toBeCloseTo(0, 5);
	});

	it('half-cycle at t = 0.5 × period', () => {
		expect(phaseAt(10, 0, 50)).toBeCloseTo(Math.PI, 4);
	});

	it('clamps negative elapsed to zero', () => {
		expect(phaseAt(10, 100, 50)).toBeCloseTo(0, 5);
	});

	it('zero frequency returns the offset only', () => {
		expect(phaseAt(0, 0, 500, 0.7)).toBeCloseTo(0.7, 5);
	});
});

describe('crossedZero', () => {
	it('detects wrap from high to low', () => {
		expect(crossedZero(TWO_PI - 0.1, 0.1)).toBe(true);
	});

	it('does not flag monotonically increasing phase', () => {
		expect(crossedZero(0.1, 0.2)).toBe(false);
	});
});

describe('qualityFor', () => {
	it('locked when below tolerance', () => {
		expect(qualityFor(PHASE_LOCK_TOLERANCE_RAD * 0.5)).toBe('locked');
	});

	it('searching when up to 4× tolerance', () => {
		expect(qualityFor(PHASE_LOCK_TOLERANCE_RAD * 2)).toBe('searching');
	});

	it('drift when above 4× tolerance', () => {
		expect(qualityFor(PHASE_LOCK_TOLERANCE_RAD * 10)).toBe('drift');
	});

	it('idle on NaN', () => {
		expect(qualityFor(NaN)).toBe('idle');
	});
});

describe('cyclesElapsed', () => {
	it('counts full cycles', () => {
		// 10 Hz over 250 ms = 2.5 cycles → floor = 2
		expect(cyclesElapsed(10, 0, 250)).toBe(2);
	});

	it('zero frequency → zero cycles', () => {
		expect(cyclesElapsed(0, 0, 1000)).toBe(0);
	});

	it('pre-start time → zero cycles', () => {
		expect(cyclesElapsed(10, 1_000, 500)).toBe(0);
	});
});
