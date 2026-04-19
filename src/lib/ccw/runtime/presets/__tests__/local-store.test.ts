// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Preset Local Store Tests

import { beforeEach, describe, expect, it } from 'vitest';
import {
	BUILT_IN_PRESETS,
	allPresets,
	findPreset,
	loadUserPresets,
	saveUserPresets
} from '../local-store';
import type { SessionPreset } from '../types';

const sample: SessionPreset = {
	id: 'user-test',
	name: 'Test',
	description: '',
	kind: 'binaural',
	carrierHz: 200,
	beatHz: 10,
	amplitude: 0.7,
	durationSec: 600,
	noiseColor: 'pink',
	tags: [],
	createdAt: 123,
	source: 'user'
};

describe('BUILT_IN_PRESETS', () => {
	it('ships with at least six presets covering every kind', () => {
		expect(BUILT_IN_PRESETS.length).toBeGreaterThanOrEqual(6);
		const kinds = new Set(BUILT_IN_PRESETS.map((p) => p.kind));
		expect(kinds.has('binaural')).toBe(true);
		expect(kinds.has('solfeggio')).toBe(true);
		expect(kinds.has('noise')).toBe(true);
	});

	it('every built-in has source = "builtin" and unique id', () => {
		const ids = new Set<string>();
		for (const p of BUILT_IN_PRESETS) {
			expect(p.source).toBe('builtin');
			ids.add(p.id);
		}
		expect(ids.size).toBe(BUILT_IN_PRESETS.length);
	});

	it('every built-in has a plausible duration ≥ 60 s', () => {
		for (const p of BUILT_IN_PRESETS) {
			expect(p.durationSec).toBeGreaterThanOrEqual(60);
		}
	});
});

describe('loadUserPresets + saveUserPresets', () => {
	beforeEach(() => {
		localStorage.clear();
	});

	it('returns an empty array when storage is empty', () => {
		expect(loadUserPresets()).toEqual([]);
	});

	it('round-trips a saved preset', () => {
		saveUserPresets([sample]);
		expect(loadUserPresets()).toEqual([sample]);
	});

	it('strips builtin entries on save', () => {
		saveUserPresets([
			sample,
			{ ...BUILT_IN_PRESETS[0] } // builtin → should be dropped
		]);
		const loaded = loadUserPresets();
		expect(loaded.map((p) => p.id)).toEqual(['user-test']);
	});

	it('falls back to empty on corrupted JSON', () => {
		localStorage.setItem('fluctara:session-presets', 'not json');
		expect(loadUserPresets()).toEqual([]);
	});

	it('drops entries missing required fields', () => {
		localStorage.setItem(
			'fluctara:session-presets',
			JSON.stringify([{ id: 'bad', name: 'bad' }])
		);
		expect(loadUserPresets()).toEqual([]);
	});
});

describe('allPresets + findPreset', () => {
	beforeEach(() => {
		localStorage.clear();
	});

	it('allPresets combines builtins and users', () => {
		saveUserPresets([sample]);
		const all = allPresets();
		expect(all.length).toBe(BUILT_IN_PRESETS.length + 1);
		expect(all.some((p) => p.id === 'user-test')).toBe(true);
	});

	it('findPreset returns a known builtin', () => {
		expect(findPreset('builtin-alpha-focus')?.name).toBe('Alpha focus');
	});

	it('findPreset returns a user preset when present', () => {
		saveUserPresets([sample]);
		expect(findPreset('user-test')?.name).toBe('Test');
	});

	it('findPreset returns null for unknown ids', () => {
		expect(findPreset('no-such-preset')).toBeNull();
	});
});
