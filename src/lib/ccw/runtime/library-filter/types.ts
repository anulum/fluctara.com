// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Library Filter Types

export interface LibraryItem {
	id: string;
	name?: string;
	description?: string;
	category?: string;
	tags?: ReadonlyArray<string>;
	durationSeconds?: number;
	createdAt?: string;
}

export type SortField = 'name' | 'category' | 'duration' | 'createdAt';
export type SortDirection = 'asc' | 'desc';

export interface LibraryFilter {
	query?: string;
	categories?: ReadonlyArray<string>;
	minDurationSeconds?: number;
	maxDurationSeconds?: number;
	sortBy?: SortField;
	sortDirection?: SortDirection;
}

export interface CategoryCount {
	category: string;
	count: number;
}

export interface ScoredItem {
	item: LibraryItem;
	score: number; // 0 when no query, else 0–1 match score
}
