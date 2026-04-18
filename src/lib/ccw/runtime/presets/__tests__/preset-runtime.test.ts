// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Preset Runtime Facade Tests

import { beforeEach, describe, expect, it } from 'vitest';

async function loadFacade() {
	const mod = await import('../preset-runtime.svelte');
	return mod.presets;
}

describe('preset facade — baseline', () => {
	beforeEach(async () => {
		localStorage.clear();
		(await import('vitest')).vi.resetModules();
	});

	it(
		'exposes built-in presets and no user presets by default',
		async () => {
			const presets = await loadFacade();
			expect(presets.builtins.length).toBeGreaterThanOrEqual(6);
			expect(presets.user).toEqual([]);
		},
		20_000
	);

	it('all combines builtins + user', async () => {
		const presets = await loadFacade();
		const count = presets.all.length;
		presets.save({
			name: 'custom',
			description: '',
			kind: 'binaural',
			carrierHz: 200,
			beatHz: 10,
			amplitude: 0.7,
			durationSec: 600,
			noiseColor: 'pink',
			tags: []
		});
		expect(presets.all.length).toBe(count + 1);
	});
});

describe('preset facade — save / remove / getById', () => {
	beforeEach(async () => {
		localStorage.clear();
		(await import('vitest')).vi.resetModules();
	});

	it('save assigns a user-prefixed id', async () => {
		const presets = await loadFacade();
		const saved = presets.save({
			name: 'custom',
			description: '',
			kind: 'binaural',
			carrierHz: 200,
			beatHz: 10,
			amplitude: 0.7,
			durationSec: 600,
			noiseColor: 'pink',
			tags: []
		});
		expect(saved.id.startsWith('user-')).toBe(true);
		expect(saved.source).toBe('user');
	});

	it('save with explicit id keeps it when it already starts with "user-"', async () => {
		const presets = await loadFacade();
		const saved = presets.save({
			id: 'user-fixed',
			name: 'fixed',
			description: '',
			kind: 'binaural',
			carrierHz: 200,
			beatHz: 10,
			amplitude: 0.7,
			durationSec: 600,
			noiseColor: 'pink',
			tags: []
		});
		expect(saved.id).toBe('user-fixed');
	});

	it('save with existing id replaces the record', async () => {
		const presets = await loadFacade();
		presets.save({
			id: 'user-replace',
			name: 'v1',
			description: '',
			kind: 'binaural',
			carrierHz: 200,
			beatHz: 10,
			amplitude: 0.7,
			durationSec: 600,
			noiseColor: 'pink',
			tags: []
		});
		presets.save({
			id: 'user-replace',
			name: 'v2',
			description: '',
			kind: 'binaural',
			carrierHz: 200,
			beatHz: 10,
			amplitude: 0.7,
			durationSec: 600,
			noiseColor: 'pink',
			tags: []
		});
		expect(presets.user.filter((p) => p.id === 'user-replace')).toHaveLength(1);
		expect(presets.getById('user-replace')?.name).toBe('v2');
	});

	it('remove deletes by id', async () => {
		const presets = await loadFacade();
		const saved = presets.save({
			name: 'rm',
			description: '',
			kind: 'noise',
			carrierHz: 0,
			beatHz: 0,
			amplitude: 0.4,
			durationSec: 600,
			noiseColor: 'pink',
			tags: []
		});
		presets.remove(saved.id);
		expect(presets.getById(saved.id)).toBeNull();
	});

	it('getById resolves built-ins', async () => {
		const presets = await loadFacade();
		expect(presets.getById('builtin-alpha-focus')?.name).toBe('Alpha focus');
	});
});

describe('preset facade — search', () => {
	beforeEach(async () => {
		localStorage.clear();
		(await import('vitest')).vi.resetModules();
	});

	it('empty query returns all presets', async () => {
		const presets = await loadFacade();
		expect(presets.search('').length).toBe(presets.all.length);
	});

	it('matches on name', async () => {
		const presets = await loadFacade();
		const hits = presets.search('alpha');
		expect(hits.some((p) => p.id === 'builtin-alpha-focus')).toBe(true);
	});

	it('matches on tag', async () => {
		const presets = await loadFacade();
		const hits = presets.search('sleep');
		expect(hits.some((p) => p.id === 'builtin-delta-sleep')).toBe(true);
	});

	it('returns empty for no match', async () => {
		const presets = await loadFacade();
		expect(presets.search('zzzzzzz-nothing')).toEqual([]);
	});
});

describe('preset facade — play + stop', () => {
	beforeEach(async () => {
		localStorage.clear();
		(await import('vitest')).vi.resetModules();
	});

	it('play sets active preset', async () => {
		const presets = await loadFacade();
		presets.play('builtin-alpha-focus');
		expect(presets.active?.id).toBe('builtin-alpha-focus');
		presets.stop();
	});

	it('play throws on unknown id', async () => {
		const presets = await loadFacade();
		expect(() => presets.play('no-such-preset')).toThrow(/unknown preset/);
	});

	it('stop clears active preset', async () => {
		const presets = await loadFacade();
		presets.play('builtin-theta-meditation');
		presets.stop();
		expect(presets.active).toBeNull();
	});
});

describe('preset facade — kinds', () => {
	beforeEach(async () => {
		(await import('vitest')).vi.resetModules();
	});

	it('exposes all four preset kinds', async () => {
		const presets = await loadFacade();
		expect(presets.kinds()).toEqual(['binaural', 'isochronic', 'solfeggio', 'noise']);
	});
});
