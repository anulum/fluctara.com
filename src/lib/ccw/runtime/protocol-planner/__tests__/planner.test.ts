// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Protocol Planner Tests

import { describe, expect, it } from 'vitest';
import {
	mergeRecommendations,
	normaliseBlueprint,
	rankTemplatesByGoal,
	summariseBlueprint
} from '../planner';
import type { ProtocolBlueprint, ProtocolStep, ProtocolTemplate } from '../types';

describe('rankTemplatesByGoal', () => {
	const templates: ProtocolTemplate[] = [
		{ id: 't1', name: 'Focus Booster', goal: 'focus attention', description: 'Sharpen concentration', tags: ['focus', 'beta'] },
		{ id: 't2', name: 'Deep Sleep', goal: 'sleep onset', description: 'Delta lulling', tags: ['sleep', 'delta'] },
		{ id: 't3', name: 'Relax', goal: 'relaxation', description: 'Alpha ease', tags: ['relax'] }
	];

	it('ranks the focus template highest for a focus goal', () => {
		const ranked = rankTemplatesByGoal(templates, 'focus_attention');
		expect(ranked[0].template.id).toBe('t1');
		expect(ranked[0].score).toBe(100);
		expect(ranked[0].matchedTokens).toEqual(expect.arrayContaining(['focus', 'attention']));
	});

	it('returns all templates in deterministic order with ties broken by name', () => {
		const ranked = rankTemplatesByGoal(templates, 'nothing_matches_here');
		expect(ranked).toHaveLength(3);
		expect(ranked.every((r) => r.score === 0)).toBe(true);
		// tie-break by name asc: Deep Sleep < Focus Booster < Relax
		expect(ranked.map((r) => r.template.name)).toEqual(['Deep Sleep', 'Focus Booster', 'Relax']);
	});

	it('returns all-zero scoring when goal is empty', () => {
		const ranked = rankTemplatesByGoal(templates, '');
		expect(ranked.every((r) => r.score === 0 && r.matchedTokens.length === 0)).toBe(true);
	});

	it('empty templates in, empty list out', () => {
		expect(rankTemplatesByGoal([], 'focus')).toEqual([]);
	});

	it('short tokens (< 3 chars) are discarded when tokenising', () => {
		const [hit] = rankTemplatesByGoal(
			[{ id: 'x', goal: 'ai', description: 'ai-driven' }],
			'ai'
		);
		expect(hit.score).toBe(0); // "ai" dropped for length
	});
});

describe('summariseBlueprint', () => {
	it('aggregates duration + frequency range + stages', () => {
		const bp: ProtocolBlueprint = {
			id: 'bp1',
			steps: [
				{ stage: 'warmup', durationMinutes: 5, frequencyHz: 10 },
				{ stage: 'peak', durationMinutes: 20, frequencyHz: 40 },
				{ stage: 'cooldown', durationMinutes: 5, frequencyHz: 8 }
			]
		};
		const s = summariseBlueprint(bp);
		expect(s.totalMinutes).toBe(30);
		expect(s.stepCount).toBe(3);
		expect(s.frequencyHzMin).toBe(8);
		expect(s.frequencyHzMax).toBe(40);
		expect(s.stages).toEqual(['warmup', 'peak', 'cooldown']);
		expect(s.warnings).toEqual([]);
	});

	it('flags a zero-step blueprint', () => {
		const s = summariseBlueprint({ id: 'empty' });
		expect(s.warnings).toContain('blueprint has no steps');
		expect(s.totalMinutes).toBe(0);
	});

	it('flags below-floor + above-ceiling durations', () => {
		const bp: ProtocolBlueprint = {
			id: 'x',
			steps: [
				{ durationMinutes: 0.1 },
				{ durationMinutes: 500 }
			]
		};
		const s = summariseBlueprint(bp);
		expect(s.warnings.some((w) => w.includes('below'))).toBe(true);
		expect(s.warnings.some((w) => w.includes('above'))).toBe(true);
	});

	it('flags out-of-band frequencies', () => {
		const bp: ProtocolBlueprint = {
			id: 'x',
			steps: [
				{ durationMinutes: 10, frequencyHz: 200 },
				{ durationMinutes: 10, frequencyHz: 0.01 }
			]
		};
		const s = summariseBlueprint(bp);
		expect(s.warnings.some((w) => w.includes('200'))).toBe(true);
		expect(s.warnings.some((w) => w.includes('0.01'))).toBe(true);
	});

	it('averages a range for frequency when no scalar is given', () => {
		const bp: ProtocolBlueprint = {
			id: 'x',
			steps: [{ durationMinutes: 10, frequencyRange: [8, 12] }]
		};
		const s = summariseBlueprint(bp);
		expect(s.frequencyHzMin).toBe(10);
		expect(s.frequencyHzMax).toBe(10);
	});

	it('ignores non-finite / negative durations', () => {
		const bp: ProtocolBlueprint = {
			id: 'x',
			steps: [
				{ durationMinutes: Number.NaN },
				{ durationMinutes: -2 },
				{ durationMinutes: 5 }
			] as ProtocolStep[]
		};
		const s = summariseBlueprint(bp);
		expect(s.totalMinutes).toBe(5);
	});

	it('preserves stage order and de-duplicates repeats', () => {
		const bp: ProtocolBlueprint = {
			id: 'x',
			steps: [
				{ stage: 'a', durationMinutes: 5 },
				{ stage: 'b', durationMinutes: 5 },
				{ stage: 'a', durationMinutes: 5 }
			]
		};
		expect(summariseBlueprint(bp).stages).toEqual(['a', 'b']);
	});
});

describe('mergeRecommendations', () => {
	const blueprints: ProtocolBlueprint[] = [
		{ id: 'bp-1', name: 'Alpha', steps: [{ durationMinutes: 10 }] },
		{ id: 'bp-2', name: 'Bravo', steps: [{ durationMinutes: 15 }] },
		{ id: 'bp-3', name: 'Charlie', steps: [{ durationMinutes: 20 }] }
	];

	it('attaches a reason when a recommendation names the blueprint', () => {
		const out = mergeRecommendations(blueprints, [
			{ id: 'bp-2', reason: 'fits HRV trend' }
		]);
		const bravo = out.find((b) => b.id === 'bp-2');
		expect(bravo?.recommendationReason).toBe('fits HRV trend');
	});

	it('floats recommended blueprints to the top', () => {
		const out = mergeRecommendations(blueprints, [
			{ id: 'bp-3', reason: 'match' }
		]);
		expect(out[0].id).toBe('bp-3');
	});

	it('always fills in a BlueprintSummary', () => {
		const out = mergeRecommendations(blueprints, []);
		expect(out.every((b) => b.summary !== undefined && b.summary.stepCount === 1)).toBe(true);
	});

	it('falls back to targetBlueprintId when id does not match', () => {
		const out = mergeRecommendations(blueprints, [
			{ id: 'r-1', targetBlueprintId: 'bp-1', reason: 'legacy' }
		]);
		expect(out[0].id).toBe('bp-1');
		expect(out[0].recommendationReason).toBe('legacy');
	});

	it('empty inputs yield empty output', () => {
		expect(mergeRecommendations([], [])).toEqual([]);
	});

	it('skips recommendations with no identifier', () => {
		const out = mergeRecommendations(blueprints, [
			{ id: '', reason: 'orphan' }
		]);
		expect(out.every((b) => b.recommendationReason === undefined)).toBe(true);
	});
});

describe('normaliseBlueprint', () => {
	it('accepts both id and blueprint_id envelopes', () => {
		expect(normaliseBlueprint({ id: 'a' })?.id).toBe('a');
		expect(normaliseBlueprint({ blueprint_id: 'legacy' })?.id).toBe('legacy');
		expect(normaliseBlueprint({ name: 'no id' })).toBeNull();
	});

	it('maps snake_case step fields to camelCase', () => {
		const out = normaliseBlueprint({
			id: 'bp',
			steps: [
				{ id: 's1', name: 'warm', stage: 'warmup', duration_minutes: 5, frequency_hz: 10 }
			]
		});
		expect(out?.steps?.[0]).toEqual({
			id: 's1',
			name: 'warm',
			stage: 'warmup',
			durationMinutes: 5,
			frequencyHz: 10
		});
	});

	it('prefers camelCase when both keys are present', () => {
		const out = normaliseBlueprint({
			id: 'bp',
			steps: [{ durationMinutes: 99, duration_minutes: 1, frequencyHz: 42, frequency_hz: 1 }]
		});
		expect(out?.steps?.[0].durationMinutes).toBe(99);
		expect(out?.steps?.[0].frequencyHz).toBe(42);
	});

	it('accepts frequency_range + frequencyRange forms', () => {
		const snake = normaliseBlueprint({
			id: 'bp',
			steps: [{ frequency_range: [4, 8] }]
		});
		expect(snake?.steps?.[0].frequencyRange).toEqual([4, 8]);
		const camel = normaliseBlueprint({
			id: 'bp',
			steps: [{ frequencyRange: [10, 12] }]
		});
		expect(camel?.steps?.[0].frequencyRange).toEqual([10, 12]);
	});

	it('drops non-object step entries', () => {
		const out = normaliseBlueprint({ id: 'bp', steps: [null, 42, { durationMinutes: 5 }] });
		expect(out?.steps).toHaveLength(1);
	});

	it('ignores malformed frequency_range', () => {
		const out = normaliseBlueprint({
			id: 'bp',
			steps: [{ frequency_range: [4] }, { frequency_range: ['a', 'b'] }]
		});
		expect(out?.steps?.every((s) => s.frequencyRange === undefined)).toBe(true);
	});

	it('id-only raw yields a blueprint with all optional fields undefined', () => {
		const out = normaliseBlueprint({ id: 'bare' });
		expect(out).toEqual({
			id: 'bare',
			name: undefined,
			goal: undefined,
			description: undefined,
			status: undefined,
			steps: undefined
		});
	});

	it('drops non-numeric entries inside a frequency_range', () => {
		const out = normaliseBlueprint({
			id: 'bp',
			steps: [{ frequency_range: [4, 'bad'] }]
		});
		expect(out?.steps?.[0].frequencyRange).toBeUndefined();
	});
});

describe('rankTemplatesByGoal — edge cases', () => {
	it('handles templates that have no tags', () => {
		const ranked = rankTemplatesByGoal(
			[
				{ id: 't', name: 'NoTags', goal: 'focus' }
			],
			'focus'
		);
		expect(ranked[0].score).toBe(100);
	});

	it('an unbounded frequency range (length ≠ 2) yields no frequency metric', () => {
		const out = summariseBlueprint({
			id: 'x',
			steps: [{ durationMinutes: 5, frequencyRange: [10] as unknown as [number, number] }]
		});
		expect(out.frequencyHzMin).toBeUndefined();
		expect(out.frequencyHzMax).toBeUndefined();
	});
});

describe('mergeRecommendations — nameless blueprints', () => {
	it('sorts nameless blueprints deterministically', () => {
		const blueprints = [
			{ id: 'zz' },
			{ id: 'aa' }
		];
		const out = mergeRecommendations(blueprints, []);
		// tie on recommendationReason (both undefined) → empty-name localeCompare
		expect(out).toHaveLength(2);
	});
});

describe('rankTemplatesByGoal — nameless tiebreak', () => {
	it('two nameless matching templates compare by "" vs ""', () => {
		const ranked = rankTemplatesByGoal(
			[
				{ id: 'a', goal: 'focus' },
				{ id: 'b', goal: 'focus' }
			],
			'focus'
		);
		expect(ranked).toHaveLength(2);
		expect(ranked[0].score).toBe(100);
	});
});

describe('summariseBlueprint — frequencyRange with non-finite entries', () => {
	it('rejects a length-2 range when one endpoint is NaN', () => {
		const out = summariseBlueprint({
			id: 'x',
			steps: [{ durationMinutes: 5, frequencyRange: [10, Number.NaN] }]
		});
		expect(out.frequencyHzMin).toBeUndefined();
	});
});

describe('normaliseBlueprint — wrong typed fields', () => {
	it('drops non-string name / goal / description / status silently', () => {
		const out = normaliseBlueprint({
			id: 'x',
			name: 42,
			goal: { nested: true },
			description: null,
			status: [],
			steps: null
		});
		expect(out?.name).toBeUndefined();
		expect(out?.goal).toBeUndefined();
		expect(out?.description).toBeUndefined();
		expect(out?.status).toBeUndefined();
		expect(out?.steps).toBeUndefined();
	});
});
