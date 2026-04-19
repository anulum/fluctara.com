// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Realtime Local Participant Profile

import { generateId } from './id';
import { PROFILE_STORAGE_KEY, type Participant } from './types';

const AVATARS = ['🧘', '🌟', '🌙', '☀️', '🌊', '🔮', '💫', '✨', '🌈', '🦋'];
const COLORS = ['#6366f1', '#8b5cf6', '#ec4899', '#10b981', '#f59e0b', '#06b6d4'];

function pick<T>(list: readonly T[]): T {
	return list[Math.floor(Math.random() * list.length)];
}

export function getRandomAvatar(): string {
	return pick(AVATARS);
}

export function getRandomColor(): string {
	return pick(COLORS);
}

export function createDefaultProfile(): Participant {
	return {
		id: generateId(),
		name: `User_${Math.random().toString(36).slice(2, 6)}`,
		avatar: getRandomAvatar(),
		color: getRandomColor(),
		level: 1,
		joinedAt: null,
		isHost: false,
		muted: false,
		videoEnabled: false
	};
}

/**
 * Load a saved profile or construct a fresh default. Corruption in the
 * saved blob falls back to a default profile rather than throwing — this
 * path runs on page load and must never block the runtime.
 */
export function loadProfile(storageKey: string = PROFILE_STORAGE_KEY): Participant {
	if (typeof localStorage === 'undefined') return createDefaultProfile();
	try {
		const raw = localStorage.getItem(storageKey);
		if (!raw) return createDefaultProfile();
		const parsed = JSON.parse(raw) as { profile?: Participant };
		if (parsed?.profile?.id && parsed.profile.name) {
			return { ...createDefaultProfile(), ...parsed.profile };
		}
	} catch {
		/* fall through */
	}
	return createDefaultProfile();
}

export function saveProfile(
	profile: Participant,
	storageKey: string = PROFILE_STORAGE_KEY
): void {
	if (typeof localStorage === 'undefined') return;
	try {
		localStorage.setItem(storageKey, JSON.stringify({ profile }));
	} catch {
		/* storage full / disabled — silent */
	}
}
