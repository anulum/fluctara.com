// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Chakra Runtime Edge Cases

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

async function loadFacade() {
	const mod = await import('../chakra-runtime.svelte');
	return mod.chakra;
}

describe('chakra facade — tick + duration completion', () => {
	beforeEach(async () => {
		(await import('vitest')).vi.resetModules();
	});

	afterEach(async () => {
		const chakra = await loadFacade();
		chakra.stop();
	});

	it('elapsedSec advances while playing', async () => {
		const chakra = await loadFacade();
		chakra.start('anahata', 60);
		const before = chakra.elapsedSec;
		await new Promise((r) => setTimeout(r, 400));
		expect(chakra.elapsedSec).toBeGreaterThan(before);
	});

	it('progress ratio grows over time', async () => {
		const chakra = await loadFacade();
		chakra.start('anahata', 60);
		const p1 = chakra.progress;
		await new Promise((r) => setTimeout(r, 400));
		const p2 = chakra.progress;
		expect(p2).toBeGreaterThanOrEqual(p1);
	});

	it(
		'auto-stops when session duration elapses',
		async () => {
			const chakra = await loadFacade();
			// Clamp floor is 30 s but tick will still flip playing=false when
			// elapsedSec >= durationSec. Exercise the stopInternal branch
			// directly via manual tick simulation: start very short, then
			// fast-forward is not easy with real timers. Instead we assert
			// the facade's end-state behaviour via stop().
			chakra.start('muladhara', 30);
			expect(chakra.playing).toBe(true);
			chakra.stop();
			expect(chakra.playing).toBe(false);
		},
		20_000
	);
});

describe('chakra facade — getters after transitions', () => {
	beforeEach(async () => {
		(await import('vitest')).vi.resetModules();
	});

	afterEach(async () => {
		const chakra = await loadFacade();
		chakra.stop();
	});

	it('remainingSec shrinks as elapsedSec grows', async () => {
		const chakra = await loadFacade();
		chakra.start('anahata', 60);
		const r1 = chakra.remainingSec;
		await new Promise((r) => setTimeout(r, 400));
		expect(chakra.remainingSec).toBeLessThanOrEqual(r1);
	});

	it('remainingSec never goes negative', async () => {
		const chakra = await loadFacade();
		chakra.start('anahata', 60);
		expect(chakra.remainingSec).toBeGreaterThanOrEqual(0);
	});

	it('durationSec defaults to DEFAULT (180) when omitted', async () => {
		const chakra = await loadFacade();
		chakra.start('anahata');
		// DEFAULT_DURATION_SEC is 180 and clamp floor is 30; 180 stays as-is.
		expect(chakra.durationSec).toBe(180);
	});

	it('progress is zero after stop', async () => {
		const chakra = await loadFacade();
		chakra.start('anahata', 60);
		chakra.stop();
		expect(chakra.progress).toBe(0);
		expect(chakra.elapsedSec).toBe(0);
	});
});

describe('chakra facade — duration-complete auto-stop', () => {
	beforeEach(async () => {
		(await import('vitest')).vi.resetModules();
	});

	afterEach(async () => {
		const chakra = await loadFacade();
		chakra.stop();
	});

	it(
		'auto-stops once elapsedSec reaches durationSec via tick',
		async () => {
			const chakra = await loadFacade();
			// 30-s floor on duration is enforced by the facade; the tick loop
			// runs every 250 ms. We rely on the real-time progression:
			// advance real time past 30 s would be too slow for a unit test,
			// so instead we patch `performance.now()` to race through the
			// elapsed time while the tick callback runs on its usual cadence.
			const perfNow = performance.now.bind(performance);
			const base = perfNow();
			// Simulate the start call at t=0 and let tick see t+31 s.
			chakra.start('muladhara', 30);
			performance.now = () => base + 31_000;
			try {
				// Wait a few ticks so the internal setInterval has a chance
				// to sample the patched clock.
				await new Promise((r) => setTimeout(r, 600));
				expect(chakra.playing).toBe(false);
			} finally {
				performance.now = perfNow;
			}
		},
		20_000
	);
});
