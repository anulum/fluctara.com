// SPDX-License-Identifier: AGPL-3.0-or-later | Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Auth Store
import type { User, AuthTokens } from '$lib/types/api';

const TOKEN_KEY = 'fluctara:token';
const USER_KEY = 'fluctara:user';

function loadToken(): string | null {
	if (typeof localStorage === 'undefined') return null;
	return localStorage.getItem(TOKEN_KEY);
}

function loadUser(): User | null {
	if (typeof localStorage === 'undefined') return null;
	try {
		const raw = localStorage.getItem(USER_KEY);
		return raw ? JSON.parse(raw) : null;
	} catch { return null; }
}

let token = $state<string | null>(loadToken());
let user = $state<User | null>(loadUser());

export const auth = {
	get token() { return token; },
	get user() { return user; },
	get isAuthenticated() { return !!token; },

	setSession(data: AuthTokens) {
		token = data.token;
		user = data.user;
		localStorage.setItem(TOKEN_KEY, data.token);
		localStorage.setItem(USER_KEY, JSON.stringify(data.user));
	},

	logout() {
		token = null;
		user = null;
		localStorage.removeItem(TOKEN_KEY);
		localStorage.removeItem(USER_KEY);
	},

	init() {
		token = loadToken();
		user = loadUser();
	}
};
