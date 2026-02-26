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
