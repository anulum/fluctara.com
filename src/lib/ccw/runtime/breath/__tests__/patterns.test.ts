// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Built-in Breath Patterns Tests

import { describe, expect, it } from 'vitest';
import {
	BUILT_IN_BREATH_PATTERNS,
	boxBreathing,
	breathsPerMinute,
	coherenceBreathing,
	getBuiltInPattern,
	resonanceFrequencyHz
} from '../patterns';

describe('BUILT_IN_BREATH_PATTERNS', () => {
	it('exposes six canonical patterns', () => {
		expect(Object.keys(BUILT_IN_BREATH_PATTERNS).sort()).toEqual(
			['4-7-8', 'box', 'coherence', 'physiological-sigh', 'resonant', 'triangle'].sort()
		);
	});

	it('every pattern has a non-empty id, name, and description', () => {
		for (const p of Object.values(BUILT_IN_BREATH_PATTERNS)) {
			expect(p.id.length).toBeGreaterThan(0);
			expect(p.name.length).toBeGreaterThan(0);
			expect(p.description.length).toBeGreaterThan(0);
		}
	});

	it('every pattern has finite non-negative phase durations', () => {
		for (const p of Object.values(BUILT_IN_BREATH_PATTERNS)) {
			for (const d of [p.inhale, p.holdIn, p.exhale, p.holdOut]) {
				expect(Number.isFinite(d)).toBe(true);
				expect(d).toBeGreaterThanOrEqual(0);
			}
		}
	});

	it('coherence pattern lands on ~5.5 breaths/min', () => {
		expect(breathsPerMinute(coherenceBreathing)).toBeCloseTo(5.71, 1);
	});

	it('box pattern has equal 4-second phases', () => {
		expect(boxBreathing.inhale).toBe(4);
		expect(boxBreathing.holdIn).toBe(4);
		expect(boxBreathing.exhale).toBe(4);
		expect(boxBreathing.holdOut).toBe(4);
	});

	it('4-7-8 has no hold_out', () => {
		const p = BUILT_IN_BREATH_PATTERNS['4-7-8'];
		expect(p.holdOut).toBe(0);
	});
});

describe('getBuiltInPattern', () => {
	it('returns the pattern for a known id', () => {
		expect(getBuiltInPattern('coherence')?.id).toBe('coherence');
	});

	it('returns null for an unknown id', () => {
		expect(getBuiltInPattern('no-such-pattern')).toBeNull();
	});
});

describe('breathsPerMinute + resonanceFrequencyHz', () => {
	it('box breathing: 60 / 16 s = 3.75 bpm', () => {
		expect(breathsPerMinute(boxBreathing)).toBeCloseTo(3.75, 2);
	});

	it('resonance frequency is 1 / cycle duration', () => {
		expect(resonanceFrequencyHz(boxBreathing)).toBeCloseTo(1 / 16, 4);
		expect(resonanceFrequencyHz(coherenceBreathing)).toBeCloseTo(1 / 10.5, 4);
	});

	it('pattern with zero cycle returns zero', () => {
		const empty = { ...coherenceBreathing, inhale: 0, exhale: 0, holdIn: 0, holdOut: 0 };
		expect(breathsPerMinute(empty)).toBe(0);
		expect(resonanceFrequencyHz(empty)).toBe(0);
	});
});
