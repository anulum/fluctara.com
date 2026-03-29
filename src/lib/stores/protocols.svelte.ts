// SPDX-License-Identifier: AGPL-3.0-or-later | Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Protocols Store
import type { Protocol } from '$lib/types/api';
import { entrainmentApi } from '$lib/api/endpoints';

let items = $state<Protocol[]>([]);
let loading = $state(false);
let loaded = $state(false);

export const protocols = {
	get items() { return items; },
	get loading() { return loading; },

	async fetch() {
		if (loaded) return;
		loading = true;
		try {
			items = await entrainmentApi.protocols();
			loaded = true;
		} catch {
			items = [];
		} finally {
			loading = false;
		}
	},

	invalidate() {
		loaded = false;
		items = [];
	}
};
