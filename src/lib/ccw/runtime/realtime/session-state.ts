// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Session Lifecycle State Transitions

import { generateSessionId, hashPassword } from './id';
import {
	DEFAULT_MAX_PARTICIPANTS,
	DEFAULT_SESSION_SETTINGS,
	type CreateSessionOptions,
	type Session,
	type SessionControlAction,
	type SessionSettings
} from './types';

/**
 * Build a fresh `Session` object from create-options. `hostId` comes from
 * the local participant's id. The session starts in `waiting` status; a
 * host `session_control {action: 'start'}` moves it to `active`.
 */
export function createSessionState(
	hostId: string,
	options: CreateSessionOptions = {}
): Session {
	const password = options.password ?? null;
	return {
		id: generateSessionId(),
		name: options.name ?? 'Fluctara Group Session',
		description: options.description ?? '',
		maxParticipants: options.maxParticipants ?? DEFAULT_MAX_PARTICIPANTS,
		isPrivate: options.isPrivate ?? false,
		hasPassword: password !== null && password !== '',
		password: password ? hashPassword(password) : null,
		hostId,
		createdAt: Date.now(),
		startedAt: null,
		status: 'waiting',
		settings: { ...DEFAULT_SESSION_SETTINGS, ...(options.settings ?? {}) }
	};
}

/**
 * Apply a host control action to a session and return the updated copy.
 * Unknown actions leave the session untouched. Caller is responsible for
 * emitting any downstream events (`onSessionStart`, `onSessionEnd`).
 */
export function applySessionControl(
	session: Session,
	action: SessionControlAction,
	params?: Partial<SessionSettings>
): Session {
	switch (action) {
		case 'start':
			return { ...session, status: 'active', startedAt: session.startedAt ?? Date.now() };
		case 'pause':
			return { ...session, status: 'paused' };
		case 'resume':
			return { ...session, status: 'active' };
		case 'end':
			return { ...session, status: 'ended' };
		case 'update_settings':
			return { ...session, settings: { ...session.settings, ...(params ?? {}) } };
		default:
			return session;
	}
}

export function verifySessionPassword(
	session: Session,
	supplied: string | null | undefined
): boolean {
	if (!session.hasPassword) return true;
	return session.password !== null && session.password === hashPassword(supplied ?? null);
}
