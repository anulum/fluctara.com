// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Library Filter (pure)
//
// Search / filter / sort / group-by-category helpers over a flat
// LibraryItem array. Used by /app/favorites (and soon
// /app/marketplace-browse, /app/protocols) so the catalogue surface
// filters locally without a server round-trip.

import type {
	CategoryCount,
	LibraryFilter,
	LibraryItem,
	ScoredItem,
	SortDirection,
	SortField
} from './types';

function haystack(item: LibraryItem): string {
	return [
		item.name,
		item.description,
		item.category,
		(item.tags ?? []).join(' ')
	]
		.filter((x): x is string => typeof x === 'string' && x.length > 0)
		.join(' ')
		.toLowerCase();
}

/**
 * Compute a 0–1 match score between a query and a haystack. Exact
 * substring match is weighted higher than per-token coverage so
 * "alpha focus" lands near the top when it appears verbatim.
 */
export function scoreQuery(query: string, text: string): number {
	const q = query.toLowerCase().trim();
	if (q.length === 0) return 0;
	if (text.length === 0) return 0;

	if (text.includes(q)) {
		// Boost when the match is at the start of the haystack.
		return text.startsWith(q) ? 1 : 0.85;
	}

	// `q` is already trimmed and non-empty here, so the split always
	// yields at least one non-empty token.
	const tokens = q.split(/\s+/).filter((t) => t.length > 0);
	const hits = tokens.filter((t) => text.includes(t)).length;
	return (hits / tokens.length) * 0.7; // cap sub-substring matches below the literal-phrase tier
}

/**
 * Score every item against a query. Score 0 items are dropped; the
 * rest are returned in score-desc / name-asc order.
 */
export function searchItems(
	items: ReadonlyArray<LibraryItem>,
	query: string
): ScoredItem[] {
	const q = query.trim();
	if (q.length === 0) return items.map((item) => ({ item, score: 0 }));
	const scored: ScoredItem[] = [];
	for (const item of items) {
		const score = scoreQuery(q, haystack(item));
		if (score > 0) scored.push({ item, score });
	}
	scored.sort((a, b) => b.score - a.score || (a.item.name ?? '').localeCompare(b.item.name ?? ''));
	return scored;
}

function comparator(field: SortField, direction: SortDirection) {
	const sign = direction === 'desc' ? -1 : 1;
	return (a: LibraryItem, b: LibraryItem): number => {
		let cmp = 0;
		switch (field) {
			case 'name':
				cmp = (a.name ?? '').localeCompare(b.name ?? '');
				break;
			case 'category':
				cmp = (a.category ?? '').localeCompare(b.category ?? '');
				break;
			case 'duration':
				cmp = (a.durationSeconds ?? 0) - (b.durationSeconds ?? 0);
				break;
			case 'createdAt': {
				const ta = a.createdAt ? Date.parse(a.createdAt) : 0;
				const tb = b.createdAt ? Date.parse(b.createdAt) : 0;
				cmp = (Number.isFinite(ta) ? ta : 0) - (Number.isFinite(tb) ? tb : 0);
				break;
			}
		}
		return sign * cmp;
	};
}

/**
 * Apply a LibraryFilter: text query (substring → token-coverage
 * fallback), category allowlist, duration bounds, and sort. Sorting
 * happens AFTER filtering so the output is already user-ready.
 */
export function filterItems(
	items: ReadonlyArray<LibraryItem>,
	filter: LibraryFilter = {}
): LibraryItem[] {
	let out: LibraryItem[] = Array.from(items);

	if (filter.categories && filter.categories.length > 0) {
		const allow = new Set(filter.categories);
		out = out.filter((i) => i.category !== undefined && allow.has(i.category));
	}

	if (typeof filter.minDurationSeconds === 'number') {
		const lo = filter.minDurationSeconds;
		out = out.filter((i) => (i.durationSeconds ?? 0) >= lo);
	}
	if (typeof filter.maxDurationSeconds === 'number') {
		const hi = filter.maxDurationSeconds;
		out = out.filter((i) => (i.durationSeconds ?? 0) <= hi);
	}

	if (filter.query && filter.query.trim().length > 0) {
		const q = filter.query.trim();
		out = out.filter((i) => scoreQuery(q, haystack(i)) > 0);
	}

	if (filter.sortBy) {
		out.sort(comparator(filter.sortBy, filter.sortDirection ?? 'asc'));
	}

	return out;
}

/**
 * Count items per category, sorted by count desc, name asc. Items
 * without a category are bucketed as `'uncategorised'`.
 */
export function categoryCounts(items: ReadonlyArray<LibraryItem>): CategoryCount[] {
	const map = new Map<string, number>();
	for (const item of items) {
		const key = item.category ?? 'uncategorised';
		map.set(key, (map.get(key) ?? 0) + 1);
	}
	return Array.from(map.entries())
		.map(([category, count]) => ({ category, count }))
		.sort((a, b) => b.count - a.count || a.category.localeCompare(b.category));
}
