// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Transit Harmony Tests

import { describe, expect, it } from 'vitest';
import { buildHarmonyDigest, classifyTransit, normaliseTransit } from '../harmony';
import type { TransitRecord } from '../types';

describe('classifyTransit', () => {
	it('labels a trine as harmonious', () => {
		const out = classifyTransit({ planet1: 'Venus', planet2: 'Jupiter', aspect: 'trine' }, 0);
		expect(out?.class).toBe('harmonious');
	});

	it('labels a square as tense', () => {
		const out = classifyTransit({ planet1: 'Mars', aspect: 'square' }, 0);
		expect(out?.class).toBe('tense');
	});

	it('labels a conjunction as neutral', () => {
		const out = classifyTransit({ planet1: 'Sun', aspect: 'conjunction' }, 0);
		expect(out?.class).toBe('neutral');
	});

	it('unknown aspect defaults to neutral', () => {
		const out = classifyTransit({ planet1: 'Moon', aspect: 'decaquintile' }, 0);
		expect(out?.class).toBe('neutral');
	});

	it('returns null when no planet1 is available', () => {
		expect(classifyTransit({ aspect: 'trine' }, 0)).toBeNull();
	});

	it('falls back to planet1 ← planet alias', () => {
		const out = classifyTransit({ planet: 'Saturn', aspect: 'opposition' }, 0);
		expect(out?.planet1).toBe('Saturn');
	});

	it('synthesises a stable id when none is provided', () => {
		const out = classifyTransit({ planet1: 'Sun' }, 7);
		expect(out?.id).toBe('transit-7');
	});

	it('strength inversely tracks orb with 8° cap', () => {
		expect(classifyTransit({ planet1: 'x', orb: 0 }, 0)?.strength).toBe(1);
		expect(classifyTransit({ planet1: 'x', orb: 4 }, 0)?.strength).toBeCloseTo(0.5, 5);
		expect(classifyTransit({ planet1: 'x', orb: 9 }, 0)?.strength).toBe(0);
	});

	it('explicit strength overrides orb', () => {
		expect(classifyTransit({ planet1: 'x', orb: 7, strength: 0.9 }, 0)?.strength).toBeCloseTo(0.9, 6);
	});

	it('strength defaults to 0.5 when neither orb nor strength is given', () => {
		expect(classifyTransit({ planet1: 'x' }, 0)?.strength).toBe(0.5);
	});
});

describe('buildHarmonyDigest', () => {
	const base: TransitRecord[] = [
		{ planet1: 'Venus', planet2: 'Jupiter', aspect: 'trine', orb: 1 },
		{ planet1: 'Mars', planet2: 'Saturn', aspect: 'square', orb: 2 },
		{ planet1: 'Sun', planet2: 'Mercury', aspect: 'conjunction', orb: 0.5 },
		{ planet1: 'Moon', planet2: 'Pluto', aspect: 'opposition', orb: 3 }
	];

	it('histograms by class', () => {
		const digest = buildHarmonyDigest(base);
		expect(digest.total).toBe(4);
		expect(digest.harmoniousCount).toBe(1);
		expect(digest.tenseCount).toBe(2);
		expect(digest.neutralCount).toBe(1);
	});

	it('harmonyScore stays between 0 and 100 with weighted blend', () => {
		const digest = buildHarmonyDigest(base);
		expect(digest.harmonyScore).toBeGreaterThan(0);
		expect(digest.harmonyScore).toBeLessThan(100);
	});

	it('all-harmonious input yields a 100 score and alpha band', () => {
		const digest = buildHarmonyDigest([
			{ planet1: 'Venus', aspect: 'trine', orb: 0 },
			{ planet1: 'Jupiter', aspect: 'sextile', orb: 1 }
		]);
		expect(digest.harmonyScore).toBeCloseTo(100, 5);
		expect(digest.suggestedBand.label).toBe('alpha');
	});

	it('all-tense input yields a 0 score and beta/focus band', () => {
		const digest = buildHarmonyDigest([
			{ planet1: 'Mars', aspect: 'square', orb: 0 },
			{ planet1: 'Saturn', aspect: 'opposition', orb: 1 }
		]);
		expect(digest.harmonyScore).toBe(0);
		expect(digest.suggestedBand.label).toBe('beta / focus');
	});

	it('mid-band harmony lands in theta', () => {
		const digest = buildHarmonyDigest([
			{ planet1: 'Venus', aspect: 'trine', orb: 1 },
			{ planet1: 'Mars', aspect: 'square', orb: 1 }
		]);
		// 50/50 harmony + tense with equal weights → score = 50 → theta
		expect(digest.harmonyScore).toBeCloseTo(50, 5);
		expect(digest.suggestedBand.label).toBe('theta');
	});

	it('planet counts aggregate across planet1 and planet2', () => {
		const digest = buildHarmonyDigest(base);
		const venus = digest.byPlanet.find((p) => p.planet === 'Venus');
		expect(venus?.occurrences).toBe(1);
		expect(venus?.harmoniousCount).toBe(1);
	});

	it('strongest is the transit with the smallest orb', () => {
		const digest = buildHarmonyDigest(base);
		expect(digest.strongest?.planet1).toBe('Sun'); // orb=0.5
	});

	it('empty input returns a zero digest and beta band', () => {
		const digest = buildHarmonyDigest([]);
		expect(digest.total).toBe(0);
		expect(digest.harmonyScore).toBe(0);
		expect(digest.suggestedBand.label).toBe('beta / focus');
		expect(digest.byPlanet).toEqual([]);
		expect(digest.strongest).toBeUndefined();
	});

	it('drops transits with no planet and no classifiable id', () => {
		const digest = buildHarmonyDigest([
			{ aspect: 'trine' },
			{ planet1: 'Venus', aspect: 'trine' }
		]);
		expect(digest.total).toBe(1);
	});

	it('planet list sorted by occurrences desc, name asc tie-break', () => {
		const digest = buildHarmonyDigest([
			{ planet1: 'Mars', aspect: 'square' },
			{ planet1: 'Mars', aspect: 'trine' },
			{ planet1: 'Venus', aspect: 'trine' }
		]);
		expect(digest.byPlanet.map((p) => p.planet)).toEqual(['Mars', 'Venus']);
	});
});

describe('normaliseTransit', () => {
	it('maps snake_case fields', () => {
		const out = normaliseTransit({
			id: 'a',
			planet1: 'Mars',
			transit_type: 'square',
			recommended_protocol: 'focus',
			orb: 2
		});
		expect(out.transitType).toBe('square');
		expect(out.recommendedProtocol).toBe('focus');
		expect(out.orb).toBe(2);
	});

	it('prefers explicit camelCase over snake_case', () => {
		const out = normaliseTransit({
			planet1: 'Sun',
			transitType: 'trine',
			transit_type: 'square',
			recommendedProtocol: 'alpha',
			recommended_protocol: 'beta'
		});
		expect(out.transitType).toBe('trine');
		expect(out.recommendedProtocol).toBe('alpha');
	});

	it('ignores non-string / non-number fields', () => {
		const out = normaliseTransit({ planet1: 42, orb: 'wrong' });
		expect(out.planet1).toBeUndefined();
		expect(out.orb).toBeUndefined();
	});

	it('passes through harmony and tension scalars', () => {
		const out = normaliseTransit({ harmony: 0.7, tension: 0.3 });
		expect(out.harmony).toBe(0.7);
		expect(out.tension).toBe(0.3);
	});

	it('drops wrong-typed id / planet2 / planet / aspect silently', () => {
		const out = normaliseTransit({
			id: 42,
			planet1: 'Sun',
			planet2: null,
			planet: {},
			aspect: [],
			harmony: 'invalid',
			tension: null
		});
		expect(out.id).toBeUndefined();
		expect(out.planet2).toBeUndefined();
		expect(out.planet).toBeUndefined();
		expect(out.aspect).toBeUndefined();
		expect(out.harmony).toBeUndefined();
		expect(out.tension).toBeUndefined();
	});
});

describe('classifyTransit — empty-aspect path', () => {
	it('an empty-string aspect falls back to neutral', () => {
		// classifyAspect's !aspect guard fires when the transit's
		// `raw.aspect ?? raw.transitType ?? 'conjunction'` resolves to ''.
		const out = buildHarmonyDigest([{ planet1: 'Sun', aspect: '' }]);
		expect(out.total).toBe(1);
		expect(out.neutralCount).toBe(1);
	});
});

describe('normaliseTransit — every ternary false branch hit explicitly', () => {
	it('wrong-typed strength returns undefined', () => {
		const out = normaliseTransit({ planet1: 'Sun', strength: 'strong' });
		expect(out.strength).toBeUndefined();
	});

	it('explicitly wrong-typed planet2 returns undefined', () => {
		const out = normaliseTransit({ planet1: 'Sun', planet2: 99 });
		expect(out.planet2).toBeUndefined();
	});

	it('transitType fallback: both keys wrong type → undefined', () => {
		const out = normaliseTransit({ transitType: 42, transit_type: [] });
		expect(out.transitType).toBeUndefined();
	});

	it('recommendedProtocol fallback: both keys wrong type → undefined', () => {
		const out = normaliseTransit({ recommendedProtocol: 42, recommended_protocol: {} });
		expect(out.recommendedProtocol).toBeUndefined();
	});
});
