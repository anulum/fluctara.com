// SPDX-License-Identifier: AGPL-3.0-or-later | Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Auth Store Tests
import { describe, it, expect, beforeEach } from 'vitest';

// Auth store uses module-level $state, so we re-import fresh each test via dynamic import
// For vitest with jsdom we can test the exported object directly since setup.ts clears localStorage

describe('auth store', () => {
	let auth: typeof import('../auth.svelte')['auth'];

	beforeEach(async () => {
		localStorage.clear();
		// Reset module to get fresh $state
		const mod = await import('../auth.svelte');
		auth = mod.auth;
		auth.logout(); // ensure clean state
	});

	it('starts unauthenticated', () => {
		expect(auth.token).toBeNull();
		expect(auth.user).toBeNull();
		expect(auth.isAuthenticated).toBe(false);
	});

	it('setSession persists token and user', () => {
		const data = {
			token: 'test-jwt',
			user: { id: '1', email: 'a@b.com', display_name: 'A', created_at: '2025-01-01', preferences: {} }
		};
		auth.setSession(data);

		expect(auth.token).toBe('test-jwt');
		expect(auth.user?.email).toBe('a@b.com');
		expect(auth.isAuthenticated).toBe(true);
		expect(localStorage.getItem('fluctara:token')).toBe('test-jwt');
		expect(JSON.parse(localStorage.getItem('fluctara:user')!).email).toBe('a@b.com');
	});

	it('logout clears token and user', () => {
		auth.setSession({
			token: 'jwt',
			user: { id: '1', email: 'a@b.com', display_name: 'A', created_at: '2025-01-01', preferences: {} }
		});
		auth.logout();

		expect(auth.token).toBeNull();
		expect(auth.user).toBeNull();
		expect(auth.isAuthenticated).toBe(false);
		expect(localStorage.getItem('fluctara:token')).toBeNull();
		expect(localStorage.getItem('fluctara:user')).toBeNull();
	});

	it('init rehydrates from localStorage', () => {
		localStorage.setItem('fluctara:token', 'stored-jwt');
		localStorage.setItem('fluctara:user', JSON.stringify({ id: '2', email: 'b@c.com', display_name: 'B', created_at: '2025-01-01', preferences: {} }));
		auth.init();

		expect(auth.token).toBe('stored-jwt');
		expect(auth.user?.id).toBe('2');
	});

	it('handles corrupt JSON in localStorage gracefully', () => {
		localStorage.setItem('fluctara:user', '{broken');
		auth.init();
		expect(auth.user).toBeNull();
	});
});
