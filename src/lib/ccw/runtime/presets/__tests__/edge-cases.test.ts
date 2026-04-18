// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Preset Edge Cases

import { beforeEach, describe, expect, it } from 'vitest';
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
