// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Realtime ID + Join-Code Helpers
//
// Pure helpers for participant / session IDs, shareable join codes, and
// the password hash used when the BroadcastChannel demo transport is
// active. The hash is intentionally unkeyed: it is a client-side gate
// for the local signalling path, not a credential check — the
// WebSocket transport enforces real auth at the server.

const JOIN_PREFIX = 'FL-';

export function generateId(): string {
	const rand = Math.random().toString(36).slice(2, 11);
	return `${Date.now()}-${rand}`;
}

export function generateSessionId(): string {
	const rand = Math.random().toString(36).slice(2, 8);
	return `session_${Date.now()}_${rand}`;
}

function toBase64(input: string): string {
	if (typeof btoa === 'function') return btoa(input);
	const nodeBuffer = (globalThis as unknown as { Buffer?: { from(s: string, e: string): { toString(enc: string): string } } }).Buffer;
	if (nodeBuffer) return nodeBuffer.from(input, 'utf-8').toString('base64');
	throw new Error('base64 encoder unavailable');
}

function fromBase64(input: string): string {
	if (typeof atob === 'function') return atob(input);
	const nodeBuffer = (globalThis as unknown as { Buffer?: { from(s: string, e: string): { toString(enc: string): string } } }).Buffer;
	if (nodeBuffer) return nodeBuffer.from(input, 'base64').toString('utf-8');
	throw new Error('base64 decoder unavailable');
}

/**
 * Produce a short human-friendly code from a session ID. Round-trips via
 * `parseJoinCode` — the code is a URL-safe base64 of the session ID with
 * a `FL-` prefix so Fluctara codes can be distinguished from legacy
 * `CCW-…` codes if both are in circulation during the cutover.
 */
export function generateJoinCode(sessionId: string): string {
	const safe = toBase64(sessionId).replace(/[+/=]/g, '');
	return `${JOIN_PREFIX}${safe.slice(0, 12).toUpperCase()}`;
}

export function parseJoinCode(code: string): string | null {
	if (!code) return null;
	const trimmed = code.trim().toUpperCase();
	const stripped = trimmed.startsWith(JOIN_PREFIX)
		? trimmed.slice(JOIN_PREFIX.length)
		: trimmed.startsWith('CCW-')
			? trimmed.slice(4)
			: trimmed;
	// The generator truncates to 12 chars, so a successful decode is only
	// possible when the code wasn't truncated. Callers that need to
	// round-trip arbitrarily long IDs must pass the raw id alongside.
	try {
		const padded = stripped + '='.repeat((4 - (stripped.length % 4)) % 4);
		const decoded = fromBase64(padded);
		if (decoded.length > 0) return decoded;
	} catch {
		// fall through
	}
	return stripped.length > 0 ? stripped : null;
}

export function generateShareUrl(sessionId: string, origin?: string): string {
	const joinCode = generateJoinCode(sessionId);
	const base = origin ?? (typeof window !== 'undefined' ? window.location.origin : '');
	return `${base}/?join=${joinCode}`;
}

/**
 * Compute a non-cryptographic fingerprint of a session password. This is
 * the client-side check only; production server enforces real auth.
 */
export function hashPassword(password: string | null | undefined): string | null {
	if (!password) return null;
	let hash = 0;
	for (let i = 0; i < password.length; i++) {
		hash = (hash << 5) - hash + password.charCodeAt(i);
		hash &= hash;
	}
	return (hash >>> 0).toString(16);
}
