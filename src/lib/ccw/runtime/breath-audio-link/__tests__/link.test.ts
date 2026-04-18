// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Breath ↔ Audio Link Tests

import { describe, expect, it } from 'vitest';
import type { BreathPattern, BreathPosition } from '$lib/ccw/runtime/breath/types';
import { breathToAudio, cycleMeanAmplitude } from '../link';

const COHERENT_BREATH: BreathPattern = {
	id: 'coherent-6',
	name: 'Coherent Breathing (6 bpm)',
	description: '5 s inhale, 5 s exhale; no holds.',
	inhale: 5,
	holdIn: 0,
	exhale: 5,
	holdOut: 0,
	benefits: [],
	targetUse: []
};

const BOX_BREATH: BreathPattern = {
	id: 'box-4',
	name: 'Box Breathing (4-4-4-4)',
	description: '',
	inhale: 4,
	holdIn: 4,
	exhale: 4,
	holdOut: 4,
	benefits: [],
	targetUse: []
};

const RAPID_BREATH: BreathPattern = {
	id: 'rapid-15',
	name: 'Rapid (15 bpm)',
	description: '',
	inhale: 2,
	holdIn: 0,
	exhale: 2,
	holdOut: 0,
	benefits: [],
	targetUse: []
};

function pos(
	phase: BreathPosition['phase'],
	phaseProgress: number,
	cycleDurationSec: number
): BreathPosition {
	return {
		phase,
		phaseIndex: 0,
		phaseElapsedSec: 0,
		phaseDurationSec: cycleDurationSec / 2,
		phaseProgress,
		cycleIndex: 0,
		cycleElapsedSec: 0,
		cycleDurationSec,
		totalElapsedSec: 0,
		remainingSec: 60
	};
}

describe('breathToAudio — amplitude envelope', () => {
	it('inhale start reads the floor amplitude', () => {
		const out = breathToAudio(pos('inhale', 0, 10), COHERENT_BREATH);
		expect(out.amplitudeScale).toBeCloseTo(0.5, 5);
	});

	it('inhale midpoint reads the geometric midpoint', () => {
		const out = breathToAudio(pos('inhale', 0.5, 10), COHERENT_BREATH);
		// raised-cosine midpoint = (low + high) / 2
		expect(out.amplitudeScale).toBeCloseTo(0.75, 5);
	});

	it('inhale end reads the ceiling amplitude', () => {
		const out = breathToAudio(pos('inhale', 1, 10), COHERENT_BREATH);
		expect(out.amplitudeScale).toBeCloseTo(1.0, 5);
	});

	it('hold_in holds at the ceiling', () => {
		const out = breathToAudio(pos('hold_in', 0.5, 16), BOX_BREATH);
		expect(out.amplitudeScale).toBeCloseTo(1.0, 5);
	});

	it('exhale start reads the ceiling', () => {
		const out = breathToAudio(pos('exhale', 0, 10), COHERENT_BREATH);
		expect(out.amplitudeScale).toBeCloseTo(1.0, 5);
	});

	it('exhale end reads the floor', () => {
		const out = breathToAudio(pos('exhale', 1, 10), COHERENT_BREATH);
		expect(out.amplitudeScale).toBeCloseTo(0.5, 5);
	});

	it('hold_out holds at the floor', () => {
		const out = breathToAudio(pos('hold_out', 0.5, 16), BOX_BREATH);
		expect(out.amplitudeScale).toBeCloseTo(0.5, 5);
	});

	it('custom min / max propagate to the envelope', () => {
		const out = breathToAudio(pos('inhale', 1, 10), COHERENT_BREATH, {
			minAmplitude: 0.3,
			maxAmplitude: 0.9
		});
		expect(out.amplitudeScale).toBeCloseTo(0.9, 5);
	});

	it('maxAmplitude below minAmplitude is clamped up to min', () => {
		const out = breathToAudio(pos('inhale', 1, 10), COHERENT_BREATH, {
			minAmplitude: 0.7,
			maxAmplitude: 0.2
		});
		expect(out.amplitudeScale).toBeCloseTo(0.7, 5);
	});

	it('minAmplitude below 0 clamps to 0', () => {
		const out = breathToAudio(pos('hold_out', 0.5, 10), COHERENT_BREATH, {
			minAmplitude: -1
		});
		expect(out.amplitudeScale).toBe(0);
	});

	it('phaseProgress outside [0, 1] is clamped inside the envelope', () => {
		const lo = breathToAudio(pos('inhale', -5, 10), COHERENT_BREATH);
		const hi = breathToAudio(pos('inhale', 5, 10), COHERENT_BREATH);
		expect(lo.amplitudeScale).toBeCloseTo(0.5, 5);
		expect(hi.amplitudeScale).toBeCloseTo(1.0, 5);
	});
});

describe('breathToAudio — beat hint (coherent coupling)', () => {
	it('beatHintHz = 1 / cycleDurationSec when coherent is on', () => {
		const out = breathToAudio(pos('inhale', 0.5, 10), COHERENT_BREATH);
		expect(out.beatHintHz).toBeCloseTo(0.1, 5);
	});

	it('beatHintHz undefined when coherent is off', () => {
		const out = breathToAudio(pos('inhale', 0.5, 10), COHERENT_BREATH, {
			coherentCoupling: false
		});
		expect(out.beatHintHz).toBeUndefined();
	});

	it('beatHintHz undefined when cycle duration is zero', () => {
		const out = breathToAudio(pos('inhale', 0, 0), COHERENT_BREATH);
		expect(out.beatHintHz).toBeUndefined();
	});
});

describe('breathToAudio — depth recommendation', () => {
	it('deep when breath rate ≤ 8 bpm (cycle ≥ 7.5 s)', () => {
		const out = breathToAudio(pos('inhale', 0, 10), COHERENT_BREATH);
		expect(out.recommendedDepth).toBe('deep');
	});

	it('medium when breath rate is between 8 and 14 bpm', () => {
		// 16 s cycle → 3.75 bpm — wait, box is 16 s total → 3.75 bpm → deep
		// Use a 5 s cycle → 12 bpm → medium
		const out = breathToAudio(pos('inhale', 0, 5), COHERENT_BREATH);
		expect(out.recommendedDepth).toBe('medium');
	});

	it('light when breath rate ≥ 14 bpm', () => {
		const out = breathToAudio(pos('inhale', 0, 4), RAPID_BREATH);
		expect(out.recommendedDepth).toBe('light');
	});

	it('medium when cycle duration is zero', () => {
		const out = breathToAudio(pos('inhale', 0, 0), COHERENT_BREATH);
		expect(out.recommendedDepth).toBe('medium');
	});
});

describe('breathToAudio — phase passthrough', () => {
	it('returns the input phase so visuals can key off it', () => {
		const phases: BreathPosition['phase'][] = ['inhale', 'hold_in', 'exhale', 'hold_out'];
		for (const p of phases) {
			expect(breathToAudio(pos(p, 0.5, 10), COHERENT_BREATH).phase).toBe(p);
		}
	});
});

describe('cycleMeanAmplitude', () => {
	it('coherent breathing (no holds) = (low+high)/2', () => {
		expect(cycleMeanAmplitude(COHERENT_BREATH)).toBeCloseTo(0.75, 5);
	});

	it('box breathing shifts toward (low+high)/2 proportionally to hold ratio', () => {
		// inhale=4, hold_in=4 (at high=1), exhale=4, hold_out=4 (at low=0.5)
		// total=16; weighted = 4*0.75 + 4*1 + 4*0.75 + 4*0.5 = 3 + 4 + 3 + 2 = 12
		// mean = 12 / 16 = 0.75
		expect(cycleMeanAmplitude(BOX_BREATH)).toBeCloseTo(0.75, 5);
	});

	it('zero-duration pattern returns the midpoint', () => {
		const zero: BreathPattern = {
			...COHERENT_BREATH,
			inhale: 0,
			holdIn: 0,
			exhale: 0,
			holdOut: 0
		};
		expect(cycleMeanAmplitude(zero)).toBeCloseTo(0.75, 5);
	});

	it('negative durations clamp to 0 before averaging', () => {
		const bad: BreathPattern = { ...COHERENT_BREATH, inhale: -5, exhale: 5 };
		expect(cycleMeanAmplitude(bad)).toBeCloseTo(0.75, 5);
	});

	it('custom amplitude bounds flow through', () => {
		expect(
			cycleMeanAmplitude(COHERENT_BREATH, {
				minAmplitude: 0.2,
				maxAmplitude: 0.8
			})
		).toBeCloseTo(0.5, 5);
	});
});
