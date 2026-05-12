// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996-2026 Miroslav Sotek. All rights reserved.
// © Code 2020-2026 Miroslav Sotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara - Workspace Session Guard
import type { AuthTokens, User } from '$lib/types/api';

interface WorkspaceAuth {
	token: string | null;
	user: User | null;
	setSession(data: AuthTokens): void;
	logout(): void;
}

interface EnsureWorkspaceSessionOptions {
	auth: WorkspaceAuth;
	validateSession: () => Promise<User>;
	redirectToLogin: (path: string) => void | Promise<void>;
	loginPath?: string;
}

export async function ensureWorkspaceSession({
	auth,
	validateSession,
	redirectToLogin,
	loginPath = '/auth?tab=login'
}: EnsureWorkspaceSessionOptions): Promise<boolean> {
	const token = auth.token;
	if (!token) {
		auth.logout();
		await redirectToLogin(loginPath);
		return false;
	}

	try {
		const freshUser = await validateSession();
		auth.setSession({ token, user: freshUser });
		return true;
	} catch {
		auth.logout();
		await redirectToLogin(loginPath);
		return false;
	}
}
