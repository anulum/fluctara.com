// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Phase Sync Tests

import { describe, expect, it } from 'vitest';
import { computePhaseCorrection } from '../phase-sync';
import { MAX_PHASE_CORRECTION_MS, type PhaseFrame, type PlanPosition } from '../types';

function mkPos(planId: string, elapsedMs: number): PlanPosition {
	return {
		planId,
		sceneIndex: 0,
		sceneStartMs: 0,
		sceneElapsedMs: elapsedMs,
		totalElapsedMs: elapsedMs,
		isInTransition: false,
		transitionProgress: 1
	};
}

function mkFrame(
	planId: string,
	elapsedMs: number,
	reportedAt: number,
	id = 'peer'
): PhaseFrame {
	return { participantId: id, planId, sceneIndex: 0, elapsedMs, reportedAt };
}

describe('computePhaseCorrection — no peers', () => {
	it('returns zero drift + zero correction when peer list is empty', () => {
		const pos = mkPos('p', 10_000);
		const r = computePhaseCorrection(pos, []);
		expect(r.driftMs).toBe(0);
		expect(r.correctionMs).toBe(0);
		expect(r.withinTolerance).toBe(true);
	});
});

describe('computePhaseCorrection — single peer', () => {
	it('reports positive drift when peer is ahead', () => {
		const pos = mkPos('p', 10_000);
		const r = computePhaseCorrection(pos, [mkFrame('p', 11_000, Date.now())], {
			now: Date.now(),
			tolerance: 250
		});
		expect(r.driftMs).toBeGreaterThan(500);
		expect(r.withinTolerance).toBe(false);
	});

	it('reports negative drift when peer is behind', () => {
		const now = Date.now();
		const r = computePhaseCorrection(mkPos('p', 12_000), [mkFrame('p', 11_000, now)], {
			now
		});
		expect(r.driftMs).toBeLessThan(0);
	});

	it('within tolerance produces zero correction', () => {
		const now = Date.now();
		const r = computePhaseCorrection(mkPos('p', 10_000), [mkFrame('p', 10_100, now)], {
			now,
			tolerance: 250
		});
		expect(r.withinTolerance).toBe(true);
		expect(r.correctionMs).toBe(0);
	});
});

describe('computePhaseCorrection — median of multiple peers', () => {
	it('uses the median so one outlier does not skew correction', () => {
		const now = Date.now();
		const frames: PhaseFrame[] = [
			mkFrame('p', 9_950, now, 'a'),
			mkFrame('p', 10_100, now, 'b'),
			mkFrame('p', 99_999, now, 'c') // outlier
		];
		const r = computePhaseCorrection(mkPos('p', 10_000), frames, { now, tolerance: 50 });
		// median of [9950, 10100, 99999] = 10100; drift ≈ +100
		expect(r.medianPeerElapsedMs).toBeCloseTo(10_100, -1);
	});

	it('projects peer frames forward by their age', () => {
		const now = 100_000;
		const r = computePhaseCorrection(
			mkPos('p', 10_000),
			[mkFrame('p', 10_000, now - 1_000)],
			{ now }
		);
		// peer reported elapsed=10000 one second ago → projected=11000 → drift ≈ +1000
		expect(r.medianPeerElapsedMs).toBeCloseTo(11_000, -1);
		expect(r.driftMs).toBeCloseTo(1_000, -1);
	});
});

describe('computePhaseCorrection — correction clamp', () => {
	it('clamps a very large positive drift at MAX_PHASE_CORRECTION_MS', () => {
		const now = Date.now();
		const r = computePhaseCorrection(
			mkPos('p', 10_000),
			[mkFrame('p', 10_000 + 999_999, now)],
			{ now, tolerance: 100 }
		);
		expect(r.correctionMs).toBe(MAX_PHASE_CORRECTION_MS);
	});

	it('clamps a very large negative drift at -MAX_PHASE_CORRECTION_MS', () => {
		const now = Date.now();
		const r = computePhaseCorrection(
			mkPos('p', 999_999),
			[mkFrame('p', 1_000, now)],
			{ now, tolerance: 100 }
		);
		expect(r.correctionMs).toBe(-MAX_PHASE_CORRECTION_MS);
	});
});

describe('computePhaseCorrection — frame filtering', () => {
	it('ignores frames from a different planId', () => {
		const now = Date.now();
		const r = computePhaseCorrection(mkPos('my-plan', 10_000), [
			mkFrame('other-plan', 99_999, now)
		]);
		expect(r.driftMs).toBe(0);
		expect(r.correctionMs).toBe(0);
	});

	it('ignores frames older than maxFrameAgeMs', () => {
		const now = 100_000;
		const r = computePhaseCorrection(mkPos('p', 10_000), [mkFrame('p', 99_999, now - 30_000)], {
			now,
			maxFrameAgeMs: 10_000
		});
		expect(r.driftMs).toBe(0);
	});
});
