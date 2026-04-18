// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Library Filter Tests

import { describe, expect, it } from 'vitest';
import { categoryCounts, filterItems, scoreQuery, searchItems } from '../filter';
import type { LibraryItem } from '../types';

const LIB: LibraryItem[] = [
	{ id: '1', name: 'Alpha Focus', description: 'Attention booster', category: 'focus', durationSeconds: 600, createdAt: '2026-04-01T00:00:00Z' },
	{ id: '2', name: 'Delta Sleep', description: 'Slow-wave entrainment', category: 'sleep', tags: ['delta', 'n3'], durationSeconds: 1800, createdAt: '2026-04-10T00:00:00Z' },
	{ id: '3', name: 'Theta Meditation', description: 'Deep relaxation', category: 'relax', durationSeconds: 1200, createdAt: '2026-04-05T00:00:00Z' },
	{ id: '4', name: 'Beta Drive', description: 'Alert focus state', category: 'focus', durationSeconds: 450, createdAt: '2026-04-15T00:00:00Z' },
	{ id: '5', name: 'Gamma Flash', description: 'Cognitive peak', durationSeconds: 300, createdAt: '2026-04-18T00:00:00Z' }
];

describe('scoreQuery', () => {
	it('returns 0 for an empty query', () => {
		expect(scoreQuery('', 'anything')).toBe(0);
	});

	it('returns 0 for an empty haystack', () => {
		expect(scoreQuery('alpha', '')).toBe(0);
	});

	it('exact prefix match scores 1', () => {
		expect(scoreQuery('alpha', 'alpha focus')).toBe(1);
	});

	it('substring match mid-string scores 0.85', () => {
		expect(scoreQuery('focus', 'alpha focus state')).toBeCloseTo(0.85, 5);
	});

	it('token coverage without substring scores below 0.7', () => {
		// neither the full phrase "focus alpha" nor the two together appear
		// verbatim; both tokens match individually
		expect(scoreQuery('focus alpha', 'alpha focus state')).toBeLessThanOrEqual(0.7);
	});

	it('unknown token → 0', () => {
		expect(scoreQuery('xyzzy', 'alpha focus')).toBe(0);
	});
});

describe('searchItems', () => {
	it('empty query returns every item with score 0', () => {
		const out = searchItems(LIB, '');
		expect(out).toHaveLength(LIB.length);
		expect(out.every((s) => s.score === 0)).toBe(true);
	});

	it('ranks exact matches above partial matches', () => {
		const out = searchItems(LIB, 'alpha focus');
		expect(out[0].item.id).toBe('1');
		expect(out[0].score).toBe(1);
	});

	it('drops zero-score items', () => {
		const out = searchItems(LIB, 'theta');
		expect(out.every((s) => s.score > 0)).toBe(true);
		expect(out.map((s) => s.item.id)).toContain('3');
	});

	it('ties break on item name ascending', () => {
		// "focus" matches "Alpha Focus" and "Beta Drive" → alpha first
		const out = searchItems(LIB, 'focus');
		expect(out[0].item.name).toBe('Alpha Focus');
	});
});

describe('filterItems', () => {
	it('passes through unchanged when no filter is given', () => {
		expect(filterItems(LIB)).toHaveLength(LIB.length);
	});

	it('category allowlist keeps only matching categories', () => {
		const out = filterItems(LIB, { categories: ['focus'] });
		expect(out.every((i) => i.category === 'focus')).toBe(true);
		expect(out).toHaveLength(2);
	});

	it('min duration bound excludes shorter items', () => {
		const out = filterItems(LIB, { minDurationSeconds: 1000 });
		expect(out.every((i) => (i.durationSeconds ?? 0) >= 1000)).toBe(true);
	});

	it('max duration bound excludes longer items', () => {
		const out = filterItems(LIB, { maxDurationSeconds: 600 });
		expect(out.every((i) => (i.durationSeconds ?? 0) <= 600)).toBe(true);
	});

	it('query filters by scoreQuery > 0', () => {
		const out = filterItems(LIB, { query: 'sleep' });
		expect(out.map((i) => i.id)).toEqual(['2']);
	});

	it('sort by name asc / desc', () => {
		const asc = filterItems(LIB, { sortBy: 'name', sortDirection: 'asc' });
		const desc = filterItems(LIB, { sortBy: 'name', sortDirection: 'desc' });
		expect(asc[0].name).toBe('Alpha Focus');
		expect(desc[0].name).toBe('Theta Meditation');
	});

	it('sort by duration', () => {
		const asc = filterItems(LIB, { sortBy: 'duration', sortDirection: 'asc' });
		expect(asc[0].id).toBe('5'); // 300s is shortest
	});

	it('sort by category', () => {
		const asc = filterItems(LIB, { sortBy: 'category', sortDirection: 'asc' });
		expect((asc[0].category ?? '')).toBe(''); // gamma flash has no category → empty string sorts first
	});

	it('sort by createdAt respects ISO order', () => {
		const out = filterItems(LIB, { sortBy: 'createdAt', sortDirection: 'desc' });
		expect(out[0].id).toBe('5'); // 2026-04-18 is most recent
	});

	it('combines filters AND-wise', () => {
		const out = filterItems(LIB, {
			categories: ['focus'],
			minDurationSeconds: 500,
			sortBy: 'duration',
			sortDirection: 'asc'
		});
		expect(out).toHaveLength(1);
		expect(out[0].id).toBe('1');
	});

	it('a query that matches nothing yields an empty list', () => {
		expect(filterItems(LIB, { query: 'xyzzy' })).toEqual([]);
	});

	it('default sort direction is asc', () => {
		const out = filterItems(LIB, { sortBy: 'name' });
		expect(out[0].name).toBe('Alpha Focus');
	});

	it('sort by createdAt treats unparseable dates as 0', () => {
		const items: LibraryItem[] = [
			{ id: '1', name: 'a', createdAt: 'bad' },
			{ id: '2', name: 'b', createdAt: '2026-04-18T00:00:00Z' }
		];
		const out = filterItems(items, { sortBy: 'createdAt', sortDirection: 'asc' });
		expect(out[0].id).toBe('1');
	});
});

describe('filterItems — sort direction coverage', () => {
	it('category desc sorts reverse', () => {
		const out = filterItems(
			[
				{ id: '1', category: 'aa' },
				{ id: '2', category: 'zz' }
			],
			{ sortBy: 'category', sortDirection: 'desc' }
		);
		expect(out[0].category).toBe('zz');
	});

	it('duration desc sorts longest first', () => {
		const out = filterItems(LIB, { sortBy: 'duration', sortDirection: 'desc' });
		expect(out[0].id).toBe('2'); // 1800s is longest
	});

	it('createdAt asc sorts oldest first', () => {
		const out = filterItems(LIB, { sortBy: 'createdAt', sortDirection: 'asc' });
		expect(out[0].id).toBe('1');
	});

	it('items without optional fields sort with "" / 0 fallbacks', () => {
		const items: LibraryItem[] = [
			{ id: '1' },
			{ id: '2', name: 'Beta' }
		];
		const byName = filterItems(items, { sortBy: 'name', sortDirection: 'asc' });
		expect(byName[0].id).toBe('1'); // '' < 'Beta'
		const byDur = filterItems(items, { sortBy: 'duration', sortDirection: 'asc' });
		expect(byDur[0].id).toBe('1'); // both 0, stable
	});

	it('category sort falls back to "" when category missing', () => {
		const items: LibraryItem[] = [
			{ id: '1', category: 'zz' },
			{ id: '2' } // no category → ''
		];
		const asc = filterItems(items, { sortBy: 'category', sortDirection: 'asc' });
		expect(asc[0].id).toBe('2');
	});

	it('createdAt sort tolerates items with no / unparseable date', () => {
		const items: LibraryItem[] = [
			{ id: 'no_date' },
			{ id: 'bad_date', createdAt: 'nonsense' },
			{ id: 'good_date', createdAt: '2026-04-18T00:00:00Z' }
		];
		const asc = filterItems(items, { sortBy: 'createdAt', sortDirection: 'asc' });
		// the two zero-epoch items tie; good_date is newest and ends last
		expect(asc[asc.length - 1].id).toBe('good_date');
	});

	it('min/max duration bounds fall back to 0 for items with no duration', () => {
		const items: LibraryItem[] = [
			{ id: '1', durationSeconds: 500 },
			{ id: '2' } // no duration → treated as 0
		];
		expect(filterItems(items, { minDurationSeconds: 100 })).toHaveLength(1);
		expect(filterItems(items, { maxDurationSeconds: 100 })).toHaveLength(1);
		expect(filterItems(items, { maxDurationSeconds: 100 })[0].id).toBe('2');
	});

	it('whitespace-only query is treated as absent', () => {
		const out = filterItems(LIB, { query: '   ' });
		expect(out).toHaveLength(LIB.length);
	});
});

describe('searchItems — tiebreak on missing names', () => {
	it('items without names fall back to empty-string localeCompare', () => {
		const items: LibraryItem[] = [
			{ id: '1', description: 'alpha track' },
			{ id: '2', description: 'alpha track' }
		];
		const out = searchItems(items, 'alpha');
		expect(out).toHaveLength(2);
		expect(out.map((s) => s.item.id).sort()).toEqual(['1', '2']);
	});
});

describe('categoryCounts', () => {
	it('counts per category and buckets uncategorised separately', () => {
		const counts = categoryCounts(LIB);
		const focus = counts.find((c) => c.category === 'focus');
		expect(focus?.count).toBe(2);
		const uncategorised = counts.find((c) => c.category === 'uncategorised');
		expect(uncategorised?.count).toBe(1);
	});

	it('sorts by count desc, name asc', () => {
		const counts = categoryCounts([
			{ id: '1', category: 'zz' },
			{ id: '2', category: 'zz' },
			{ id: '3', category: 'aa' },
			{ id: '4', category: 'aa' }
		]);
		expect(counts.map((c) => c.category)).toEqual(['aa', 'zz']);
	});

	it('empty input → empty list', () => {
		expect(categoryCounts([])).toEqual([]);
	});
});
