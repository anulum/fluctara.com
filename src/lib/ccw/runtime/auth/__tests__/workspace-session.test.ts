// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996-2026 Miroslav Sotek. All rights reserved.
// © Code 2020-2026 Miroslav Sotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara - Workspace Session Tests
import { describe, expect, it, vi } from 'vitest';

import { ensureWorkspaceSession } from '../workspace-session';
import type { User } from '$lib/types/api';

function user(overrides: Partial<User> = {}): User {
	return {
		id: 'user-1',
		email: 'user@example.test',
		display_name: 'User',
		created_at: '2026-01-01T00:00:00Z',
		preferences: {},
		...overrides
	};
}

function authDouble(token: string | null, currentUser: User | null = null) {
	return {
		token,
		user: currentUser,
		init: vi.fn(),
		setSession: vi.fn(),
		logout: vi.fn()
	};
}

describe('ensureWorkspaceSession', () => {
	it('redirects without booting when no token is stored', async () => {
		const auth = authDouble(null);
		const redirectToLogin = vi.fn();

		const ok = await ensureWorkspaceSession({
			auth,
			validateSession: vi.fn(),
			redirectToLogin
		});

		expect(ok).toBe(false);
		expect(auth.logout).toHaveBeenCalled();
		expect(redirectToLogin).toHaveBeenCalledWith('/auth?tab=login');
	});

	it('clears a stale token when server validation fails', async () => {
		const auth = authDouble('stale-token', user());
		const redirectToLogin = vi.fn();

		const ok = await ensureWorkspaceSession({
			auth,
			validateSession: vi.fn().mockRejectedValue(new Error('Invalid or expired token')),
			redirectToLogin
		});

		expect(ok).toBe(false);
		expect(auth.logout).toHaveBeenCalled();
		expect(redirectToLogin).toHaveBeenCalledWith('/auth?tab=login');
	});

	it('keeps the token and refreshes the user when validation succeeds', async () => {
		const auth = authDouble('valid-token', user({ display_name: 'Old User' }));
		const freshUser = user({ display_name: 'Fresh User' });

		const ok = await ensureWorkspaceSession({
			auth,
			validateSession: vi.fn().mockResolvedValue(freshUser),
			redirectToLogin: vi.fn()
		});

		expect(ok).toBe(true);
		expect(auth.setSession).toHaveBeenCalledWith({
			token: 'valid-token',
			user: freshUser
		});
		expect(auth.logout).not.toHaveBeenCalled();
	});
});
