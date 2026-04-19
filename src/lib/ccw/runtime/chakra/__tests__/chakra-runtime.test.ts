// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Chakra Runtime Facade Tests

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

async function loadFacade() {
	const mod = await import('../chakra-runtime.svelte');
	return mod.chakra;
}

describe('chakra facade', () => {
	beforeEach(async () => {
		(await import('vitest')).vi.resetModules();
	});

	afterEach(async () => {
		const chakra = await loadFacade();
		chakra.stop();
	});

	it(
		'exposes all seven chakras and is idle by default',
		async () => {
			const chakra = await loadFacade();
			expect(chakra.chakras).toHaveLength(7);
			expect(chakra.active).toBeNull();
			expect(chakra.playing).toBe(false);
		},
		20_000
	);

	it('start sets active chakra and flips playing=true', async () => {
		const chakra = await loadFacade();
		const out = chakra.start('anahata', 60);
		expect(out.id).toBe('anahata');
		expect(chakra.active?.id).toBe('anahata');
		expect(chakra.playing).toBe(true);
		expect(chakra.durationSec).toBe(60);
	});

	it('start throws on an unknown chakra id', async () => {
		const chakra = await loadFacade();
		expect(() => chakra.start('no-such-chakra')).toThrow(/unknown chakra/);
	});

	it('clamps durationSec to a 30-second minimum', async () => {
		const chakra = await loadFacade();
		chakra.start('muladhara', 5);
		expect(chakra.durationSec).toBe(30);
	});

	it('stop clears active + playing', async () => {
		const chakra = await loadFacade();
		chakra.start('anahata', 60);
		chakra.stop();
		expect(chakra.active).toBeNull();
		expect(chakra.playing).toBe(false);
	});

	it('remainingSec equals durationSec immediately after start', async () => {
		const chakra = await loadFacade();
		chakra.start('anahata', 60);
		expect(chakra.remainingSec).toBeCloseTo(60, 0);
	});

	it('starting a new meditation stops the previous one', async () => {
		const chakra = await loadFacade();
		chakra.start('muladhara', 60);
		chakra.start('sahasrara', 90);
		expect(chakra.active?.id).toBe('sahasrara');
		expect(chakra.durationSec).toBe(90);
	});

	it('progress is 0 right after start', async () => {
		const chakra = await loadFacade();
		chakra.start('anahata', 60);
		expect(chakra.progress).toBeCloseTo(0, 2);
	});
});
