// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Shared Coherence Field Tests

import { describe, expect, it } from 'vitest';
import { calculateSharedField, emptySharedField } from '../shared-field';
import type { CoherenceFrame } from '../types';

describe('emptySharedField', () => {
	it('returns 16-layer zero distribution with zero counts', () => {
		const f = emptySharedField();
		expect(f.coherence).toBe(0);
		expect(f.dominantFrequency).toBe(0);
		expect(f.layerDistribution).toHaveLength(16);
		expect(f.layerDistribution.every((n) => n === 0)).toBe(true);
		expect(f.groupResonance).toBe(0);
		expect(f.participantCount).toBe(0);
	});
});

describe('calculateSharedField', () => {
	it('returns empty field for empty input', () => {
		expect(calculateSharedField([])).toEqual(emptySharedField());
	});

	it('averages coherence across participants', () => {
		const frames: CoherenceFrame[] = [
			{ coherence: 50, layer: 7, frequency: 7.83 },
			{ coherence: 70, layer: 7, frequency: 7.83 },
			{ coherence: 60, layer: 7, frequency: 7.83 }
		];
		const f = calculateSharedField(frames);
		expect(f.coherence).toBe(60.0);
		expect(f.participantCount).toBe(3);
	});

	it('selects the mode frequency as dominant', () => {
		const frames: CoherenceFrame[] = [
			{ coherence: 50, layer: 7, frequency: 7.83 },
			{ coherence: 50, layer: 7, frequency: 7.83 },
			{ coherence: 50, layer: 7, frequency: 10.0 }
		];
		expect(calculateSharedField(frames).dominantFrequency).toBe(7.83);
	});

	it('ignores zero / missing frequencies when picking the mode', () => {
		const frames: CoherenceFrame[] = [
			{ coherence: 50, layer: 1, frequency: 0 },
			{ coherence: 50, layer: 1, frequency: 0 },
			{ coherence: 50, layer: 1, frequency: 5.0 }
		];
		expect(calculateSharedField(frames).dominantFrequency).toBe(5.0);
	});

	it('builds a 16-slot layer histogram', () => {
		const frames: CoherenceFrame[] = [
			{ coherence: 50, layer: 1, frequency: 5 },
			{ coherence: 50, layer: 7, frequency: 5 },
			{ coherence: 50, layer: 7, frequency: 5 },
			{ coherence: 50, layer: 16, frequency: 5 }
		];
		const f = calculateSharedField(frames);
		expect(f.layerDistribution).toHaveLength(16);
		expect(f.layerDistribution[0]).toBe(1);
		expect(f.layerDistribution[6]).toBe(2);
		expect(f.layerDistribution[15]).toBe(1);
	});

	it('skips out-of-range or non-integer layers', () => {
		const frames: CoherenceFrame[] = [
			{ coherence: 50, layer: 0, frequency: 5 },
			{ coherence: 50, layer: 17, frequency: 5 },
			{ coherence: 50, layer: 1.5, frequency: 5 },
			{ coherence: 50, layer: 7, frequency: 5 }
		];
		const f = calculateSharedField(frames);
		expect(f.layerDistribution.reduce((sum, n) => sum + n, 0)).toBe(1);
		expect(f.layerDistribution[6]).toBe(1);
	});

	it('group resonance is 100 when all coherence values are equal', () => {
		const frames: CoherenceFrame[] = Array.from({ length: 5 }, () => ({
			coherence: 75,
			layer: 7,
			frequency: 7.83
		}));
		expect(calculateSharedField(frames).groupResonance).toBe(100);
	});

	it('group resonance drops with coherence spread', () => {
		const tight = calculateSharedField([
			{ coherence: 50, layer: 1, frequency: 1 },
			{ coherence: 52, layer: 1, frequency: 1 }
		]);
		const wide = calculateSharedField([
			{ coherence: 0, layer: 1, frequency: 1 },
			{ coherence: 100, layer: 1, frequency: 1 }
		]);
		expect(tight.groupResonance).toBeGreaterThan(wide.groupResonance);
	});

	it('rounds coherence and groupResonance to one decimal', () => {
		const f = calculateSharedField([
			{ coherence: 33.333, layer: 1, frequency: 1 },
			{ coherence: 66.666, layer: 1, frequency: 1 }
		]);
		expect(f.coherence).toBe(50);
		expect(Number.isFinite(f.groupResonance)).toBe(true);
		// one-decimal rounding
		expect(Math.round(f.groupResonance * 10) / 10).toBe(f.groupResonance);
	});

	it('never emits a negative group resonance', () => {
		// Max coherence std-dev would be 50 for [0, 100]; result 50 > 0 OK.
		const f = calculateSharedField([
			{ coherence: 0, layer: 1, frequency: 1 },
			{ coherence: 100, layer: 1, frequency: 1 }
		]);
		expect(f.groupResonance).toBeGreaterThanOrEqual(0);
	});
});
