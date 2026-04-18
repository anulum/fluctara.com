// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Personalisation Runtime Tests

import { describe, expect, it } from 'vitest';
import { rankRecommendations, summariseContraindications } from '../personalize';

describe('summariseContraindications — flag classification', () => {
	it('verdict "blocked" when any critical flag is true', () => {
		const out = summariseContraindications({ seizure_history: true, migraine: true });
		expect(out.verdict).toBe('blocked');
		expect(out.criticalFlags.map((f) => f.key)).toContain('seizure_history');
	});

	it('verdict "caution" when only non-critical flags fire', () => {
		const out = summariseContraindications({ migraine: true, tinnitus: true });
		expect(out.verdict).toBe('caution');
		expect(out.cautionFlags).toHaveLength(2);
	});

	it('verdict "safe" when every flag is clear', () => {
		const out = summariseContraindications({
			seizure_history: false,
			migraine: false,
			tinnitus: false
		});
		expect(out.verdict).toBe('safe');
		expect(out.flaggedCount).toBe(0);
	});

	it('null / undefined input returns a safe empty summary', () => {
		expect(summariseContraindications(null).verdict).toBe('safe');
		expect(summariseContraindications(undefined).total).toBe(0);
	});

	it('skips the user_id key and internal "_" keys', () => {
		const out = summariseContraindications({ user_id: 'x', _meta: true, migraine: true });
		expect(out.total).toBe(1);
	});

	it('string flag values coerce correctly ("true" / "flagged" / "yes")', () => {
		const out = summariseContraindications({
			migraine: 'true',
			tinnitus: 'FLAGGED',
			hypertension: 'yes'
		});
		expect(out.flaggedCount).toBe(3);
	});

	it('unrecognised strings are not flagged', () => {
		const out = summariseContraindications({ migraine: 'maybe' });
		expect(out.flaggedCount).toBe(0);
	});

	it('positive numeric values count as flagged', () => {
		const out = summariseContraindications({ migraine: 1 });
		expect(out.flaggedCount).toBe(1);
	});

	it('zero / negative / NaN numeric values do NOT flag', () => {
		const out = summariseContraindications({
			migraine: 0,
			tinnitus: -1,
			hypertension: Number.NaN
		});
		expect(out.flaggedCount).toBe(0);
	});

	it('unknown keys are classified as info severity', () => {
		const out = summariseContraindications({ curious_custom_flag: true });
		expect(out.infoFlags.map((f) => f.key)).toContain('curious_custom_flag');
		expect(out.verdict).toBe('safe'); // info only → still safe
	});

	it('flagged entries have advice attached; cleared entries do not', () => {
		const out = summariseContraindications({ migraine: true, tinnitus: false });
		const migraine = out.flags.find((f) => f.key === 'migraine');
		const tinnitus = out.flags.find((f) => f.key === 'tinnitus');
		expect(migraine?.advice).toBeDefined();
		expect(tinnitus?.advice).toBeUndefined();
	});

	it('unknown flagged key gets the generic advice fallback', () => {
		const out = summariseContraindications({ mystery_thing: true });
		const m = out.flags.find((f) => f.key === 'mystery_thing');
		expect(m?.advice).toContain('clinician');
	});
});

describe('rankRecommendations', () => {
	it('orders by confidence desc', () => {
		const out = rankRecommendations([
			{ id: 'low', confidence: 0.2 },
			{ id: 'high', confidence: 0.9 },
			{ id: 'mid', confidence: 0.5 }
		]);
		expect(out.map((r) => r.id)).toEqual(['high', 'mid', 'low']);
	});

	it('confidencePct scales a [0,1] fraction to [0,100], clamped', () => {
		const out = rankRecommendations([
			{ id: 'mid', confidence: 0.5 },
			{ id: 'overflow', confidence: 1.5 },
			{ id: 'under', confidence: -0.2 }
		]);
		const byId = Object.fromEntries(out.map((r) => [r.id, r.confidencePct]));
		expect(byId.mid).toBeCloseTo(50, 5);
		expect(byId.overflow).toBe(100);
		expect(byId.under).toBe(0);
	});

	it('missing confidence sinks to the bottom and is 0 pct', () => {
		const out = rankRecommendations([
			{ id: 'silent' },
			{ id: 'loud', confidence: 0.8 }
		]);
		expect(out[0].id).toBe('loud');
		expect(out[1].confidencePct).toBe(0);
	});

	it('ties break on name, falling back to id', () => {
		// Uses same-case names to avoid locale-specific case-folding
		// shuffling the asc ordering across JS engines.
		const out = rankRecommendations([
			{ id: 'zz', name: 'zeta', confidence: 0.5 },
			{ id: 'aa', name: 'alpha', confidence: 0.5 },
			{ id: 'bb', confidence: 0.5 }
		]);
		// 'alpha' < 'bb' (a < b) < 'zeta' (z > b)
		expect(out.map((r) => r.id)).toEqual(['aa', 'bb', 'zz']);
	});

	it('accepts id, recommendation_id, protocol_id', () => {
		const out = rankRecommendations([
			{ recommendation_id: 'rec', confidence: 0.5 },
			{ protocol_id: 'proto', confidence: 0.6 }
		]);
		expect(out.map((r) => r.id)).toEqual(['proto', 'rec']);
	});

	it('skips entries with no id-equivalent field', () => {
		const out = rankRecommendations([{ name: 'orphan', confidence: 0.9 }]);
		expect(out).toEqual([]);
	});

	it('non-finite confidence becomes 0', () => {
		const out = rankRecommendations([{ id: 'nan', confidence: Number.NaN }]);
		expect(out[0].confidencePct).toBe(0);
	});

	it('empty input → empty output', () => {
		expect(rankRecommendations([])).toEqual([]);
	});

	it('maps reason from description fallback', () => {
		const out = rankRecommendations([{ id: 'a', description: 'descr' }]);
		expect(out[0].reason).toBe('descr');
	});
});
