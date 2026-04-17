// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Timeline Tests

import { describe, expect, it } from 'vitest';
import { scene } from '../scene';
import {
	msUntilNextScene,
	nextScene,
	positionAt,
	sceneAt,
	sceneOffsets,
	totalPlanDurationMs
} from '../timeline';
import type { Scene, SessionPlan } from '../types';

function mkScene(id: string, durationMs: number, transitionInMs = 0): Scene {
	return scene(id, id, { type: 'silence' }, { durationMs, transitionInMs });
}

function mkPlan(scenes: Scene[], loop = false): SessionPlan {
	return {
		id: 'test-plan',
		name: 'Test',
		description: '',
		targetLayer: 7,
		scenes,
		loop,
		masterVolume: 0.8
	};
}

describe('sceneOffsets + totalPlanDurationMs', () => {
	it('cumulative offsets start at 0 and end at total', () => {
		const plan = mkPlan([mkScene('a', 1_000), mkScene('b', 2_000), mkScene('c', 500)]);
		expect(sceneOffsets(plan)).toEqual([0, 1_000, 3_000, 3_500]);
		expect(totalPlanDurationMs(plan)).toBe(3_500);
	});

	it('empty plan has total=0', () => {
		expect(totalPlanDurationMs(mkPlan([]))).toBe(0);
	});
});

describe('positionAt — non-looping plan', () => {
	const plan = mkPlan([mkScene('a', 5_000), mkScene('b', 3_000), mkScene('c', 2_000)]);

	it('returns null for empty plan', () => {
		expect(positionAt(mkPlan([]), 1_000)).toBeNull();
	});

	it('locates scene 0 at t=0', () => {
		const pos = positionAt(plan, 0)!;
		expect(pos.sceneIndex).toBe(0);
		expect(pos.sceneElapsedMs).toBe(0);
	});

	it('locates scene 1 at t=5s', () => {
		const pos = positionAt(plan, 5_000)!;
		expect(pos.sceneIndex).toBe(1);
		expect(pos.sceneElapsedMs).toBe(0);
	});

	it('reports mid-scene progress', () => {
		const pos = positionAt(plan, 6_000)!;
		expect(pos.sceneIndex).toBe(1);
		expect(pos.sceneElapsedMs).toBe(1_000);
	});

	it('clamps to last scene after total duration', () => {
		const pos = positionAt(plan, 999_999)!;
		expect(pos.sceneIndex).toBe(2);
		expect(pos.sceneElapsedMs).toBe(2_000);
	});
});

describe('positionAt — looping plan wraps modulo total', () => {
	const plan = mkPlan([mkScene('a', 1_000), mkScene('b', 2_000)], true);

	it('wraps at total duration', () => {
		expect(positionAt(plan, 3_000)?.totalElapsedMs).toBe(0);
		expect(positionAt(plan, 3_500)?.sceneIndex).toBe(0);
	});

	it('handles negative elapsed (pre-start) via mod', () => {
		const pos = positionAt(plan, -500)!;
		expect(pos.totalElapsedMs).toBe(2_500);
		expect(pos.sceneIndex).toBe(1);
	});
});

describe('positionAt — transition detection', () => {
	const plan = mkPlan([mkScene('a', 10_000, 0), mkScene('b', 10_000, 2_000)]);

	it('flags isInTransition within scene B fade-in window', () => {
		const pos = positionAt(plan, 11_000)!;
		expect(pos.sceneIndex).toBe(1);
		expect(pos.isInTransition).toBe(true);
		expect(pos.transitionProgress).toBeCloseTo(0.5, 2);
	});

	it('clears isInTransition after fade-in completes', () => {
		const pos = positionAt(plan, 15_000)!;
		expect(pos.isInTransition).toBe(false);
		expect(pos.transitionProgress).toBe(1);
	});

	it('scene with 0 transitionInMs never reports isInTransition', () => {
		const p = mkPlan([mkScene('x', 1_000, 0)]);
		expect(positionAt(p, 0)?.isInTransition).toBe(false);
		expect(positionAt(p, 500)?.isInTransition).toBe(false);
	});
});

describe('sceneAt / nextScene / msUntilNextScene', () => {
	const plan = mkPlan([mkScene('a', 1_000), mkScene('b', 2_000), mkScene('c', 500)]);

	it('sceneAt returns the active scene', () => {
		expect(sceneAt(plan, positionAt(plan, 1_500)!).id).toBe('b');
	});

	it('nextScene returns the following scene', () => {
		expect(nextScene(plan, positionAt(plan, 0)!)?.id).toBe('b');
	});

	it('nextScene returns null at the end of non-looping plan', () => {
		expect(nextScene(plan, positionAt(plan, 999_999)!)).toBeNull();
	});

	it('nextScene wraps to scene[0] on looping plan', () => {
		const looped = mkPlan(plan.scenes, true);
		const lastPos = positionAt(looped, 3_400)!;
		expect(nextScene(looped, lastPos)?.id).toBe('a');
	});

	it('msUntilNextScene clamps at zero', () => {
		// After scene duration, the msUntilNextScene for the clamped
		// last scene (non-loop) should be 0.
		const pos = positionAt(plan, 999_999)!;
		expect(msUntilNextScene(plan, pos)).toBe(0);
	});

	it('msUntilNextScene mid-scene', () => {
		const pos = positionAt(plan, 1_500)!;
		expect(msUntilNextScene(plan, pos)).toBe(1_500);
	});
});
