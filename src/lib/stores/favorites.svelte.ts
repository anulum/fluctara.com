// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Favorites Store

const STORAGE_KEY = 'fluctara:favorites';

function loadFavorites(): string[] {
	if (typeof localStorage === 'undefined') return [];
	try {
		const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]');
		return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : [];
	} catch {
		return [];
	}
}

function saveFavorites(ids: string[]) {
	if (typeof localStorage === 'undefined') return;
	localStorage.setItem(STORAGE_KEY, JSON.stringify(ids));
}

let ids = $state<string[]>(loadFavorites());

export const favorites = {
	get ids() {
		return ids;
	},

	isFavorite(id: string) {
		return ids.includes(id);
	},

	toggle(id: string) {
		ids = ids.includes(id) ? ids.filter((item) => item !== id) : [...ids, id];
		saveFavorites(ids);
	},

	remove(id: string) {
		ids = ids.filter((item) => item !== id);
		saveFavorites(ids);
	},

	reset() {
		ids = [];
		saveFavorites(ids);
	}
};

