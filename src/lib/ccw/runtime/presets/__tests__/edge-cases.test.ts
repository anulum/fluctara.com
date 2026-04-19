// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Preset Edge Cases

import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
	loadUserPresets,
	saveUserPresets
} from '../local-store';

describe('loadUserPresets — schema guard branches', () => {
	beforeEach(() => {
		localStorage.clear();
	});

	it('returns [] when the stored value is not an array (object)', () => {
		localStorage.setItem('fluctara:session-presets', JSON.stringify({ not: 'an array' }));
		expect(loadUserPresets()).toEqual([]);
	});

	it('returns [] when the stored value is null', () => {
		localStorage.setItem('fluctara:session-presets', 'null');
		expect(loadUserPresets()).toEqual([]);
	});

	it('drops entries that are null or non-objects', () => {
		localStorage.setItem(
			'fluctara:session-presets',
			JSON.stringify([null, 'string-not-object', 42, true])
		);
		expect(loadUserPresets()).toEqual([]);
	});

	it('drops entries missing each required field', () => {
		const missing = [
			// missing id
			{
				name: 'no id',
				kind: 'binaural',
				carrierHz: 200,
				beatHz: 10,
				amplitude: 0.5,
				durationSec: 60
			},
			// missing kind
			{
				id: 'user-x',
				name: 'no kind',
				carrierHz: 200,
				beatHz: 10,
				amplitude: 0.5,
				durationSec: 60
			},
			// non-number carrierHz
			{
				id: 'user-y',
				name: 'bad hz',
				kind: 'binaural',
				carrierHz: 'two hundred',
				beatHz: 10,
				amplitude: 0.5,
				durationSec: 60
			}
		];
		localStorage.setItem('fluctara:session-presets', JSON.stringify(missing));
		expect(loadUserPresets()).toEqual([]);
	});

	it('accepts a fully-formed user preset and keeps it', () => {
		const good = [
			{
				id: 'user-valid',
				name: 'valid',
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
			}
		];
		localStorage.setItem('fluctara:session-presets', JSON.stringify(good));
		expect(loadUserPresets()).toHaveLength(1);
	});
});

describe('saveUserPresets — silent fallbacks', () => {
	beforeEach(() => {
		localStorage.clear();
	});

	it('is a silent no-op when localStorage setItem throws (quota full)', () => {
		const original = localStorage.setItem.bind(localStorage);
		localStorage.setItem = () => {
			throw new Error('quota exceeded');
		};
		expect(() =>
			saveUserPresets([
				{
					id: 'user-quota',
					name: 'q',
					description: '',
					kind: 'binaural',
					carrierHz: 200,
					beatHz: 10,
					amplitude: 0.5,
					durationSec: 60,
					noiseColor: 'pink',
					tags: [],
					createdAt: 0,
					source: 'user'
				}
			])
		).not.toThrow();
		localStorage.setItem = original;
	});
});

describe('preset-runtime — active-preset removal side-effect', () => {
	beforeEach(async () => {
		localStorage.clear();
		(await import('vitest')).vi.resetModules();
	});

	it('remove(active.id) clears activePreset (line 124 branch)', async () => {
		const { presets } = await import('../preset-runtime.svelte');
		const saved = presets.save({
			name: 'remove-me',
			description: '',
			kind: 'binaural',
			carrierHz: 200,
			beatHz: 10,
			amplitude: 0.7,
			durationSec: 600,
			noiseColor: 'pink',
			tags: []
		});
		presets.play(saved.id);
		expect(presets.active?.id).toBe(saved.id);
		presets.remove(saved.id);
		expect(presets.active).toBeNull();
	});
});

describe('preset-runtime — every preset kind dispatches in sceneBodyFor', () => {
	beforeEach(async () => {
		localStorage.clear();
		(await import('vitest')).vi.resetModules();
	});

	it('isochronic preset plays and sets active', async () => {
		const { presets } = await import('../preset-runtime.svelte');
		const iso = presets.save({
			name: 'iso',
			description: '',
			kind: 'isochronic',
			carrierHz: 300,
			beatHz: 5,
			amplitude: 0.6,
			durationSec: 120,
			noiseColor: 'pink',
			tags: []
		});
		presets.play(iso.id);
		expect(presets.active?.kind).toBe('isochronic');
		presets.stop();
	});

	it('solfeggio preset dispatches', async () => {
		const { presets } = await import('../preset-runtime.svelte');
		presets.play('builtin-solfeggio-528');
		expect(presets.active?.kind).toBe('solfeggio');
		presets.stop();
	});

	it('noise preset dispatches', async () => {
		const { presets } = await import('../preset-runtime.svelte');
		presets.play('builtin-pink-rest');
		expect(presets.active?.kind).toBe('noise');
		presets.stop();
	});
});

describe('local-store — localStorage-undefined fallbacks', () => {
	let originalDescriptor: PropertyDescriptor | undefined;

	beforeEach(async () => {
		(await import('vitest')).vi.resetModules();
		originalDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
		Object.defineProperty(globalThis, 'localStorage', {
			value: undefined,
			configurable: true,
			writable: true
		});
	});

	afterEach(() => {
		if (originalDescriptor) {
			Object.defineProperty(globalThis, 'localStorage', originalDescriptor);
		}
	});

	it('loadUserPresets returns [] when localStorage is undefined', async () => {
		const { loadUserPresets } = await import('../local-store');
		expect(loadUserPresets()).toEqual([]);
	});

	it('saveUserPresets is a silent no-op when localStorage is undefined', async () => {
		const { saveUserPresets } = await import('../local-store');
		expect(() =>
			saveUserPresets([
				{
					id: 'user-nolocal',
					name: 'n',
					description: '',
					kind: 'binaural',
					carrierHz: 200,
					beatHz: 10,
					amplitude: 0.5,
					durationSec: 60,
					noiseColor: 'pink',
					tags: [],
					createdAt: 0,
					source: 'user'
				}
			])
		).not.toThrow();
	});
});
