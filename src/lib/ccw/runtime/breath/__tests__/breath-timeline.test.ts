// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Breath Pacer Timeline Tests

import { describe, expect, it } from 'vitest';
import {
	breathAmplitude,
	breathPositionAt,
	cycleDurationSec,
	phaseSchedule
} from '../breath-timeline';
import { boxBreathing, coherenceBreathing } from '../patterns';
import type { BreathPattern, BreathPosition } from '../types';

const empty: BreathPattern = {
	id: 'empty',
	name: '',
	description: '',
	inhale: 0,
	holdIn: 0,
	exhale: 0,
	holdOut: 0,
	benefits: [],
	targetUse: []
};

function pos(p: BreathPattern, elapsedMs: number, total = 300): BreathPosition {
	const out = breathPositionAt(p, elapsedMs, total);
	if (!out) throw new Error('expected a position');
	return out;
}

describe('phaseSchedule', () => {
	it('drops zero-duration phases', () => {
		expect(phaseSchedule(coherenceBreathing).map((p) => p.id)).toEqual(['inhale', 'exhale']);
	});

	it('keeps all four phases for box breathing', () => {
		expect(phaseSchedule(boxBreathing).map((p) => p.id)).toEqual([
			'inhale',
			'hold_in',
			'exhale',
			'hold_out'
		]);
	});
});

describe('cycleDurationSec', () => {
	it('box breathing = 16 s', () => {
		expect(cycleDurationSec(boxBreathing)).toBe(16);
	});

	it('coherence breathing = 10.5 s', () => {
		expect(cycleDurationSec(coherenceBreathing)).toBe(10.5);
	});
});

describe('breathPositionAt — coherence pattern', () => {
	it('starts in inhale at t=0', () => {
		const p = pos(coherenceBreathing, 0);
		expect(p.phase).toBe('inhale');
		expect(p.phaseProgress).toBe(0);
		expect(p.phaseIndex).toBe(0);
	});

	it('transitions to exhale at t=5s (end of 5s inhale)', () => {
		const p = pos(coherenceBreathing, 5_000);
		// At exactly the boundary, the 5-second inhale has a phase-progress of 1.
		// Stepping 1 ms into the exhale moves phaseIndex to the exhale.
		expect(p.phase === 'inhale' || p.phase === 'exhale').toBe(true);
		const just = pos(coherenceBreathing, 5_100);
		expect(just.phase).toBe('exhale');
	});

	it('cycles back to inhale after 10.5s', () => {
		const p = pos(coherenceBreathing, 10_500);
		expect(p.phase).toBe('inhale');
		expect(p.cycleIndex).toBe(1);
	});

	it('reports total elapsed and remaining correctly', () => {
		const p = pos(coherenceBreathing, 60_000, 300);
		expect(p.totalElapsedSec).toBeCloseTo(60, 1);
		expect(p.remainingSec).toBeCloseTo(240, 1);
	});

	it('clamps total elapsed at session duration', () => {
		const p = pos(coherenceBreathing, 999_999, 300);
		expect(p.totalElapsedSec).toBe(300);
		expect(p.remainingSec).toBe(0);
	});
});

describe('breathPositionAt — box breathing four phases', () => {
	it('inhale at t=0', () => {
		expect(pos(boxBreathing, 0).phase).toBe('inhale');
	});

	it('hold_in at t=4.5s', () => {
		expect(pos(boxBreathing, 4_500).phase).toBe('hold_in');
	});

	it('exhale at t=8.5s', () => {
		expect(pos(boxBreathing, 8_500).phase).toBe('exhale');
	});

	it('hold_out at t=12.5s', () => {
		expect(pos(boxBreathing, 12_500).phase).toBe('hold_out');
	});

	it('phase progress in [0, 1]', () => {
		for (const t of [0, 1_000, 5_500, 10_000, 15_000]) {
			const p = pos(boxBreathing, t);
			expect(p.phaseProgress).toBeGreaterThanOrEqual(0);
			expect(p.phaseProgress).toBeLessThanOrEqual(1);
		}
	});
});

describe('breathPositionAt — degenerate patterns', () => {
	it('returns null for an all-zero pattern', () => {
		expect(breathPositionAt(empty, 0, 60)).toBeNull();
	});

	it('handles negative elapsed by clamping to zero', () => {
		const p = pos(coherenceBreathing, -1_000);
		expect(p.totalElapsedSec).toBe(0);
		expect(p.phase).toBe('inhale');
	});
});

describe('breathAmplitude', () => {
	it('inhale ramps 0 → 1 with ease', () => {
		expect(breathAmplitude(pos(boxBreathing, 0))).toBe(0);
		expect(breathAmplitude(pos(boxBreathing, 2_000))).toBeCloseTo(0.5, 1);
		expect(breathAmplitude(pos(boxBreathing, 4_000))).toBeCloseTo(1, 1);
	});

	it('hold_in stays at 1', () => {
		expect(breathAmplitude(pos(boxBreathing, 5_000))).toBe(1);
		expect(breathAmplitude(pos(boxBreathing, 7_000))).toBe(1);
	});

	it('exhale ramps 1 → 0 with ease', () => {
		expect(breathAmplitude(pos(boxBreathing, 8_000))).toBeCloseTo(1, 1);
		expect(breathAmplitude(pos(boxBreathing, 10_000))).toBeCloseTo(0.5, 1);
		expect(breathAmplitude(pos(boxBreathing, 12_000))).toBeCloseTo(0, 1);
	});

	it('hold_out stays at 0', () => {
		expect(breathAmplitude(pos(boxBreathing, 13_000))).toBe(0);
		expect(breathAmplitude(pos(boxBreathing, 15_000))).toBe(0);
	});

	it('is always in [0, 1]', () => {
		for (let t = 0; t < 64_000; t += 200) {
			const amp = breathAmplitude(pos(boxBreathing, t));
			expect(amp).toBeGreaterThanOrEqual(0);
			expect(amp).toBeLessThanOrEqual(1);
		}
	});
});
