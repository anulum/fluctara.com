// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Kuramoto Facade Tests

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

async function loadFacade() {
	const mod = await import('../kuramoto-runtime.svelte');
	return mod.kuramoto;
}

describe('kuramoto facade', () => {
	beforeEach(async () => {
		(await import('vitest')).vi.resetModules();
	});

	afterEach(async () => {
		const k = await loadFacade();
		k.stop();
	});

	it(
		'exposes six targets and is idle by default',
		async () => {
			const k = await loadFacade();
			expect(k.targets).toHaveLength(6);
			expect(k.active).toBeNull();
			expect(k.playing).toBe(false);
			expect(k.state).toBeNull();
		},
		20_000
	);

	it('start initialises state + flips playing=true', async () => {
		const k = await loadFacade();
		const preset = k.start('focus');
		expect(preset.id).toBe('focus');
		expect(k.active?.id).toBe('focus');
		expect(k.playing).toBe(true);
		expect(k.state?.phases.length).toBe(preset.config.oscillatorCount);
	});

	it('throws on an unknown target id', async () => {
		const k = await loadFacade();
		expect(() => k.start('no-such-target')).toThrow(/unknown kuramoto target/);
	});

	it('stop clears active + state + playing', async () => {
		const k = await loadFacade();
		k.start('focus');
		k.stop();
		expect(k.active).toBeNull();
		expect(k.state).toBeNull();
		expect(k.playing).toBe(false);
	});

	it('adjustCoupling shifts the active config', async () => {
		const k = await loadFacade();
		k.start('focus');
		const before = k.active!.config.couplingForce;
		k.adjustCoupling(1.5);
		expect(k.active!.config.couplingForce).toBe(before + 1.5);
	});

	it('adjustCoupling clamps non-negative', async () => {
		const k = await loadFacade();
		k.start('focus');
		k.adjustCoupling(-1000);
		expect(k.active!.config.couplingForce).toBe(0);
	});

	it('starting a new target stops the previous one', async () => {
		const k = await loadFacade();
		k.start('focus');
		const firstOscCount = k.state!.phases.length;
		k.start('gamma_burst');
		expect(k.active?.id).toBe('gamma_burst');
		expect(k.state!.phases.length).toBeGreaterThanOrEqual(firstOscCount);
	});

	it('deterministic start with fixed seed reproduces phases', async () => {
		const k = await loadFacade();
		k.start('focus', 42n);
		const snapshot = Array.from(k.state!.phases);
		k.stop();
		k.start('focus', 42n);
		expect(Array.from(k.state!.phases)).toEqual(snapshot);
	});
});

describe('kuramoto facade — tick progression', () => {
	beforeEach(async () => {
		(await import('vitest')).vi.resetModules();
	});

	it(
		'stepCount advances while playing',
		async () => {
			const k = await loadFacade();
			k.start('focus', 1n);
			await new Promise((r) => setTimeout(r, 150));
			expect(k.stepCount).toBeGreaterThan(0);
			k.stop();
		},
		20_000
	);
});

describe('kuramoto facade — getter branches', () => {
	beforeEach(async () => {
		(await import('vitest')).vi.resetModules();
	});

	afterEach(async () => {
		const k = await loadFacade();
		k.stop();
	});

	it('idle getters return zero defaults', async () => {
		const k = await loadFacade();
		expect(k.orderParameter).toBe(0);
		expect(k.meanPhaseRad).toBe(0);
		expect(k.stepCount).toBe(0);
		expect(k.elapsedSec).toBe(0);
		expect(k.oscillatorCount).toBe(0);
	});

	it('active getters return current state values', async () => {
		const k = await loadFacade();
		k.start('focus', 5n);
		expect(k.orderParameter).toBeGreaterThanOrEqual(0);
		expect(k.orderParameter).toBeLessThanOrEqual(1);
		expect(k.meanPhaseRad).toBeGreaterThanOrEqual(-Math.PI);
		expect(k.meanPhaseRad).toBeLessThanOrEqual(Math.PI);
		expect(k.stepCount).toBe(0);
		expect(k.elapsedSec).toBe(0);
		expect(k.oscillatorCount).toBe(32);
	});

	it('adjustCoupling is a no-op when no session is active', async () => {
		const k = await loadFacade();
		expect(() => k.adjustCoupling(1)).not.toThrow();
		expect(k.active).toBeNull();
	});

	it('tick guard short-circuits after stop', async () => {
		const k = await loadFacade();
		k.start('focus', 7n);
		k.stop();
		await new Promise((r) => setTimeout(r, 80));
		// stop cleared state + active; further ticks would throw on state
		// access, but the guard prevents any mutation.
		expect(k.state).toBeNull();
		expect(k.active).toBeNull();
	});

	it('stopTimer branch is exercised by back-to-back start + stop', async () => {
		const k = await loadFacade();
		k.start('focus', 1n);
		k.stop();
		k.start('meditation', 2n);
		expect(k.active?.id).toBe('meditation');
		k.stop();
	});
});
