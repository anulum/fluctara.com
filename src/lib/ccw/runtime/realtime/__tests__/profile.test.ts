// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Realtime Profile Tests

import { beforeEach, describe, expect, it } from 'vitest';
import {
	createDefaultProfile,
	getRandomAvatar,
	getRandomColor,
	loadProfile,
	saveProfile
} from '../profile';

const KEY = 'fluctara_realtime_profile';

describe('createDefaultProfile', () => {
	it('fills every required Participant field', () => {
		const p = createDefaultProfile();
		expect(p.id).toMatch(/^\d+-[a-z0-9]{1,9}$/);
		expect(p.name).toMatch(/^User_[a-z0-9]{1,6}$/);
		expect(typeof p.avatar).toBe('string');
		expect(p.color).toMatch(/^#[0-9a-f]{6}$/);
		expect(p.level).toBe(1);
		expect(p.joinedAt).toBeNull();
		expect(p.isHost).toBe(false);
		expect(p.muted).toBe(false);
		expect(p.videoEnabled).toBe(false);
	});

	it('produces unique IDs', () => {
		const ids = new Set<string>();
		for (let i = 0; i < 500; i++) ids.add(createDefaultProfile().id);
		expect(ids.size).toBe(500);
	});
});

describe('getRandomAvatar / getRandomColor', () => {
	it('returns a value from the fixed avatar set', () => {
		const avatars = new Set<string>();
		for (let i = 0; i < 200; i++) avatars.add(getRandomAvatar());
		// All 10 avatars should appear in 200 samples with probability ≈ 1
		expect(avatars.size).toBeGreaterThanOrEqual(5);
	});

	it('returns a six-colour palette member', () => {
		const colors = new Set<string>();
		for (let i = 0; i < 200; i++) colors.add(getRandomColor());
		expect(colors.size).toBeLessThanOrEqual(6);
		for (const c of colors) expect(c).toMatch(/^#[0-9a-f]{6}$/);
	});
});

describe('loadProfile + saveProfile', () => {
	beforeEach(() => {
		localStorage.clear();
	});

	it('returns a fresh default when nothing is saved', () => {
		const p = loadProfile();
		expect(p.joinedAt).toBeNull();
	});

	it('round-trips a saved profile', () => {
		const saved = { ...createDefaultProfile(), name: 'Specific' };
		saveProfile(saved);
		const loaded = loadProfile();
		expect(loaded.name).toBe('Specific');
		expect(loaded.id).toBe(saved.id);
	});

	it('falls back to default on corrupted storage payload', () => {
		localStorage.setItem(KEY, '{not json');
		const p = loadProfile();
		expect(p.name).toMatch(/^User_/);
	});

	it('falls back to default when saved payload is missing required fields', () => {
		localStorage.setItem(KEY, JSON.stringify({ profile: { name: 'no id' } }));
		const p = loadProfile();
		expect(p.id).toMatch(/^\d+-/);
	});

	it('supports a custom storage key', () => {
		const saved = { ...createDefaultProfile(), name: 'Custom' };
		saveProfile(saved, 'custom_key');
		expect(loadProfile('custom_key').name).toBe('Custom');
		expect(loadProfile('default_missing_key').name).not.toBe('Custom');
	});
});
