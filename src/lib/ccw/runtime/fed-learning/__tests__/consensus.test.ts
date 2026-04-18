// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Federated Learning Consensus Tests

import { describe, expect, it } from 'vitest';
import {
	contributionFraction,
	convergenceMetric,
	fedAvg,
	privacyBudget
} from '../consensus';
import type { ClientUpdate } from '../types';

describe('fedAvg', () => {
	it('equal-weight updates reduce to arithmetic mean', () => {
		const updates: ClientUpdate[] = [
			{ protocol_id: 'a', parameters: { duration_s: 100, evs_avg: 0.4 }, weight: 1 },
			{ protocol_id: 'a', parameters: { duration_s: 200, evs_avg: 0.6 }, weight: 1 }
		];
		const out = fedAvg(updates);
		expect(out.parameters.duration_s).toBeCloseTo(150, 5);
		expect(out.parameters.evs_avg).toBeCloseTo(0.5, 5);
		expect(out.totalWeight).toBe(2);
		expect(out.participants).toBe(2);
	});

	it('weighted updates bias toward higher-weight clients', () => {
		const updates: ClientUpdate[] = [
			{ protocol_id: 'a', parameters: { x: 0 }, weight: 1 },
			{ protocol_id: 'a', parameters: { x: 10 }, weight: 9 }
		];
		const out = fedAvg(updates);
		expect(out.parameters.x).toBeCloseTo(9, 5);
	});

	it('zero-weight clients are skipped', () => {
		const out = fedAvg([
			{ protocol_id: 'a', parameters: { x: 1 }, weight: 0 },
			{ protocol_id: 'a', parameters: { x: 5 }, weight: 1 }
		]);
		expect(out.parameters.x).toBe(5);
		expect(out.participants).toBe(1);
	});

	it('negative / NaN weights are treated as zero', () => {
		const out = fedAvg([
			{ protocol_id: 'a', parameters: { x: 1 }, weight: -2 },
			{ protocol_id: 'a', parameters: { x: 5 }, weight: Number.NaN },
			{ protocol_id: 'a', parameters: { x: 7 }, weight: 1 }
		]);
		expect(out.parameters.x).toBe(7);
		expect(out.participants).toBe(1);
	});

	it('missing parameter keys do not corrupt the weighted mean', () => {
		const out = fedAvg([
			{ protocol_id: 'a', parameters: { x: 1, y: 2 }, weight: 1 },
			{ protocol_id: 'a', parameters: { x: 3 }, weight: 1 }
		]);
		// x present in both → mean of 1 and 3 = 2
		// y only in first → mean within its support = 2
		expect(out.parameters.x).toBeCloseTo(2, 5);
		expect(out.parameters.y).toBeCloseTo(2, 5);
	});

	it('non-finite parameter values are dropped for that key', () => {
		const out = fedAvg([
			{ protocol_id: 'a', parameters: { x: Number.NaN, y: 10 }, weight: 1 },
			{ protocol_id: 'a', parameters: { x: 5, y: 20 }, weight: 1 }
		]);
		expect(out.parameters.x).toBe(5);
		expect(out.parameters.y).toBeCloseTo(15, 5);
	});

	it('empty input returns an empty consensus with protocol_id = "global"', () => {
		const out = fedAvg([]);
		expect(out.parameters).toEqual({});
		expect(out.totalWeight).toBe(0);
		expect(out.participants).toBe(0);
		expect(out.protocol_id).toBe('global');
	});

	it('defaults weight to 1 when field is undefined', () => {
		const out = fedAvg([{ protocol_id: 'a', parameters: { x: 4 } }]);
		expect(out.totalWeight).toBe(1);
	});
});

describe('convergenceMetric', () => {
	it('zero distance for identical weights', () => {
		const cw = {
			protocol_id: 'a',
			parameters: { x: 1, y: 2 },
			totalWeight: 1,
			participants: 1
		};
		const m = convergenceMetric(cw, cw);
		expect(m.l2Distance).toBe(0);
		expect(m.maxDelta).toBe(0);
	});

	it('computes L2 + max delta + per-parameter', () => {
		const a = { protocol_id: 'a', parameters: { x: 1, y: 2 }, totalWeight: 1, participants: 1 };
		const b = { protocol_id: 'a', parameters: { x: 2, y: 5 }, totalWeight: 1, participants: 1 };
		const m = convergenceMetric(a, b);
		expect(m.perParameter.x).toBeCloseTo(1, 5);
		expect(m.perParameter.y).toBeCloseTo(3, 5);
		expect(m.l2Distance).toBeCloseTo(Math.sqrt(1 + 9), 5);
		expect(m.maxDelta).toBeCloseTo(3, 5);
	});

	it('treats missing keys as zero on either side', () => {
		const a = { protocol_id: 'a', parameters: { x: 1 }, totalWeight: 1, participants: 1 };
		const b = { protocol_id: 'a', parameters: { y: 4 }, totalWeight: 1, participants: 1 };
		const m = convergenceMetric(a, b);
		expect(m.perParameter.x).toBe(-1);
		expect(m.perParameter.y).toBe(4);
	});
});

describe('privacyBudget', () => {
	it('b = sensitivity / ε for Laplace mechanism', () => {
		const pb = privacyBudget(1.0, 2.0, 1);
		expect(pb.noiseScale).toBeCloseTo(2, 5);
		expect(pb.expectedNoiseMagnitude).toBeCloseTo(2, 5);
	});

	it('per-round budget divides epsilon by rounds', () => {
		const pb = privacyBudget(1.0, 1.0, 10);
		expect(pb.perRoundBudget).toBeCloseTo(0.1, 5);
	});

	it('ε ≤ 0 yields infinite budget (no privacy)', () => {
		const pb = privacyBudget(0, 1.0, 1);
		expect(pb.epsilon).toBe(Infinity);
		expect(pb.noiseScale).toBe(0);
	});

	it('negative sensitivity clamps to zero', () => {
		const pb = privacyBudget(1.0, -5, 1);
		expect(pb.sensitivity).toBe(0);
		expect(pb.noiseScale).toBe(0);
	});

	it('rounds ≤ 0 clamps to 1', () => {
		const pb = privacyBudget(1.0, 1.0, 0);
		expect(pb.perRoundBudget).toBeCloseTo(1.0, 5);
	});

	it('default parameters produce sensible values', () => {
		const pb = privacyBudget();
		expect(pb.noiseScale).toBeCloseTo(1, 5);
		expect(pb.perRoundBudget).toBeCloseTo(1, 5);
	});
});

describe('contributionFraction', () => {
	it('fraction = myWeight / totalWeight', () => {
		const updates: ClientUpdate[] = [
			{ protocol_id: 'a', parameters: {}, weight: 3 },
			{ protocol_id: 'a', parameters: {}, weight: 7 }
		];
		expect(contributionFraction(updates[0], updates)).toBeCloseTo(0.3, 5);
		expect(contributionFraction(updates[1], updates)).toBeCloseTo(0.7, 5);
	});

	it('zero-weight update returns 0', () => {
		const me: ClientUpdate = { protocol_id: 'a', parameters: {}, weight: 0 };
		expect(contributionFraction(me, [me])).toBe(0);
	});

	it('empty updates returns 0', () => {
		expect(
			contributionFraction(
				{ protocol_id: 'a', parameters: {}, weight: 1 },
				[]
			)
		).toBe(0);
	});

	it('defaults weight to 1 for my update when omitted', () => {
		const me: ClientUpdate = { protocol_id: 'a', parameters: {} };
		const others: ClientUpdate[] = [me, { protocol_id: 'a', parameters: {}, weight: 1 }];
		expect(contributionFraction(me, others)).toBeCloseTo(0.5, 5);
	});
});
