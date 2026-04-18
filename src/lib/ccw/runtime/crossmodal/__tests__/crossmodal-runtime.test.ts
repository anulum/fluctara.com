// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Cross-Modal Runtime Facade Tests

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

async function loadFacade() {
	const mod = await import('../crossmodal-runtime.svelte');
	return mod.crossmodal;
}

describe('crossmodal facade — idle defaults', () => {
	beforeEach(async () => {
		(await import('vitest')).vi.resetModules();
	});

	it(
		'reports idle quality and no modalities before start',
		async () => {
			const crossmodal = await loadFacade();
			expect(crossmodal.running).toBe(false);
			expect(crossmodal.master).toBeNull();
			expect(crossmodal.modalities).toEqual([]);
			expect(crossmodal.quality).toBe('idle');
		},
		20_000
	);

	it('register throws when runtime is not started', async () => {
		const crossmodal = await loadFacade();
		expect(() =>
			crossmodal.register({ id: 'a1', kind: 'audio', frequencyHz: 10 })
		).toThrow(/not started/);
	});
});

describe('crossmodal facade — start + register + stop', () => {
	beforeEach(async () => {
		(await import('vitest')).vi.resetModules();
	});

	afterEach(async () => {
		const crossmodal = await loadFacade();
		crossmodal.stop();
	});

	it('start creates a master with the requested frequency', async () => {
		const crossmodal = await loadFacade();
		crossmodal.start(7.83);
		expect(crossmodal.running).toBe(true);
		expect(crossmodal.master?.frequencyHz).toBeCloseTo(7.83, 3);
	});

	it('clamps zero / negative master frequency to 0.01', async () => {
		const crossmodal = await loadFacade();
		crossmodal.start(0);
		expect(crossmodal.master?.frequencyHz).toBeCloseTo(0.01, 5);
	});

	it('register adds a modality to the registry', async () => {
		const crossmodal = await loadFacade();
		crossmodal.start();
		const modality = crossmodal.register({ id: 'audio', kind: 'audio', frequencyHz: 10 });
		expect(modality.id).toBe('audio');
		expect(crossmodal.modalities).toHaveLength(1);
	});

	it('registering the same id replaces the previous entry', async () => {
		const crossmodal = await loadFacade();
		crossmodal.start();
		crossmodal.register({ id: 'audio', kind: 'audio', frequencyHz: 10 });
		crossmodal.register({ id: 'audio', kind: 'audio', frequencyHz: 20 });
		expect(crossmodal.modalities).toHaveLength(1);
		expect(crossmodal.modalities[0].frequencyHz).toBe(20);
	});

	it('unregister removes by id', async () => {
		const crossmodal = await loadFacade();
		crossmodal.start();
		crossmodal.register({ id: 'haptic', kind: 'haptic', frequencyHz: 1 });
		crossmodal.unregister('haptic');
		expect(crossmodal.modalities).toEqual([]);
	});

	it('stop clears registry + master + quality', async () => {
		const crossmodal = await loadFacade();
		crossmodal.start();
		crossmodal.register({ id: 'audio', kind: 'audio', frequencyHz: 10 });
		crossmodal.stop();
		expect(crossmodal.master).toBeNull();
		expect(crossmodal.modalities).toEqual([]);
		expect(crossmodal.quality).toBe('idle');
	});
});

describe('crossmodal facade — phase reports + quality', () => {
	beforeEach(async () => {
		(await import('vitest')).vi.resetModules();
	});

	afterEach(async () => {
		const crossmodal = await loadFacade();
		crossmodal.stop();
	});

	it('reports are produced for registered modalities after a tick', async () => {
		const crossmodal = await loadFacade();
		crossmodal.start(10);
		crossmodal.register({ id: 'audio', kind: 'audio', frequencyHz: 10 });
		await new Promise((r) => setTimeout(r, 120));
		const report = crossmodal.reports.find((r) => r.modalityId === 'audio');
		expect(report).toBeTruthy();
		// Same frequency + offset 0 → phase-delta should be ~ 0 (locked).
		expect(Math.abs(report!.phaseDeltaRad)).toBeLessThan(0.5);
	});

	it(
		'locked quality when audio modality shares master frequency',
		async () => {
			const crossmodal = await loadFacade();
			crossmodal.start(10);
			crossmodal.register({ id: 'audio', kind: 'audio', frequencyHz: 10 });
			await new Promise((r) => setTimeout(r, 150));
			expect(['locked', 'searching']).toContain(crossmodal.quality);
		},
		20_000
	);

	it('drift quality when modality frequency differs substantially', async () => {
		const crossmodal = await loadFacade();
		crossmodal.start(10);
		crossmodal.register({ id: 'visual', kind: 'visual', frequencyHz: 7 });
		await new Promise((r) => setTimeout(r, 400));
		// 7 vs 10 Hz drifts into drift territory quickly
		expect(['drift', 'searching']).toContain(crossmodal.quality);
	});
});

describe('crossmodal facade — pulse subscription', () => {
	beforeEach(async () => {
		(await import('vitest')).vi.resetModules();
	});

	afterEach(async () => {
		const crossmodal = await loadFacade();
		crossmodal.stop();
	});

	it('onPulse fires at least once during a sub-second run', async () => {
		const crossmodal = await loadFacade();
		crossmodal.start(10);
		crossmodal.register({ id: 'audio', kind: 'audio', frequencyHz: 10 });
		const listener = vi.fn();
		const unsubscribe = crossmodal.onPulse(listener);
		await new Promise((r) => setTimeout(r, 500));
		expect(listener).toHaveBeenCalled();
		unsubscribe();
	});

	it('unsubscribe stops further callbacks', async () => {
		const crossmodal = await loadFacade();
		crossmodal.start(10);
		crossmodal.register({ id: 'audio', kind: 'audio', frequencyHz: 10 });
		const listener = vi.fn();
		const unsubscribe = crossmodal.onPulse(listener);
		unsubscribe();
		await new Promise((r) => setTimeout(r, 300));
		expect(listener).not.toHaveBeenCalled();
	});
});

describe('crossmodal facade — setMasterFrequency', () => {
	beforeEach(async () => {
		(await import('vitest')).vi.resetModules();
	});

	afterEach(async () => {
		const crossmodal = await loadFacade();
		crossmodal.stop();
	});

	it('updates the master frequency when running', async () => {
		const crossmodal = await loadFacade();
		crossmodal.start(10);
		crossmodal.setMasterFrequency(20);
		expect(crossmodal.master?.frequencyHz).toBeCloseTo(20, 5);
	});

	it('clamps zero / negative frequency to 0.01', async () => {
		const crossmodal = await loadFacade();
		crossmodal.start(10);
		crossmodal.setMasterFrequency(0);
		expect(crossmodal.master?.frequencyHz).toBeCloseTo(0.01, 5);
		crossmodal.setMasterFrequency(-5);
		expect(crossmodal.master?.frequencyHz).toBeCloseTo(0.01, 5);
	});

	it('is a no-op when the master clock is not running', async () => {
		const crossmodal = await loadFacade();
		expect(() => crossmodal.setMasterFrequency(15)).not.toThrow();
		expect(crossmodal.master).toBeNull();
	});
});

describe('crossmodal facade — getters', () => {
	beforeEach(async () => {
		(await import('vitest')).vi.resetModules();
	});

	afterEach(async () => {
		const crossmodal = await loadFacade();
		crossmodal.stop();
	});

	it('masterPhase is readable before and after start', async () => {
		const crossmodal = await loadFacade();
		expect(crossmodal.masterPhase).toBe(0);
		crossmodal.start(10);
		expect(typeof crossmodal.masterPhase).toBe('number');
	});

	it('reports is an empty array before start', async () => {
		const crossmodal = await loadFacade();
		expect(crossmodal.reports).toEqual([]);
	});
});
