// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tier Store
import { api } from '$lib/api/client';
import { auth } from '$lib/stores/auth.svelte';

const TIER_KEY = 'fluctara:tier';
const GATES_KEY = 'fluctara:gates';

export const TIER_ORDER: Record<string, number> = {
	free: 0,
	premium: 1,
	pro: 2,
	enterprise: 3
};

function loadTier(): string {
	if (typeof localStorage === 'undefined') return 'free';
	return localStorage.getItem(TIER_KEY) ?? 'free';
}

function loadGates(): Record<string, string> {
	if (typeof localStorage === 'undefined') return {};
	try {
		const raw = localStorage.getItem(GATES_KEY);
		return raw ? JSON.parse(raw) : {};
	} catch {
		return {};
	}
}

let currentTier = $state(loadTier());
let gates = $state<Record<string, string>>(loadGates());
let loading = $state(false);

export const tier = {
	get current() {
		return currentTier;
	},
	get level() {
		return TIER_ORDER[currentTier] ?? 0;
	},
	get gates() {
		return gates;
	},
	get loading() {
		return loading;
	},

	canAccess(required: string): boolean {
		const requiredLevel = TIER_ORDER[required] ?? 0;
		const userLevel = TIER_ORDER[currentTier] ?? 0;
		return userLevel >= requiredLevel;
	},

	checkFeature(featureId: string): boolean {
		const required = gates[featureId];
		if (!required) return true;
		return tier.canAccess(required);
	},

	async fetch() {
		if (!auth.user) return;
		loading = true;
		try {
			const [tierRes, gatesRes] = await Promise.all([
				api.get<{ tier: string }>(`/api/v1/billing/tier/${auth.user.id}`),
				api.get<{ gates: Record<string, string> }>('/api/v1/membership/gates')
			]);
			currentTier = tierRes.tier?.toLowerCase() ?? 'free';
			gates = gatesRes.gates ?? {};
			localStorage.setItem(TIER_KEY, currentTier);
			localStorage.setItem(GATES_KEY, JSON.stringify(gates));
		} catch {
			currentTier = loadTier();
			gates = loadGates();
		}
		loading = false;
	},

	clear() {
		currentTier = 'free';
		gates = {};
		localStorage.removeItem(TIER_KEY);
		localStorage.removeItem(GATES_KEY);
	}
};
