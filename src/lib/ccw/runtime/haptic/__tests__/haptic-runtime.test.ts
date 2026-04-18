// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Haptic Runtime Facade Tests

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { HapticPattern } from '../types';

async function loadFacade() {
	const mod = await import('../haptic-runtime.svelte');
	return mod.haptic;
}

describe('haptic facade — no vibration support', () => {
	beforeEach(async () => {
		(await import('vitest')).vi.resetModules();
		Object.defineProperty(navigator, 'vibrate', {
			value: undefined,
			configurable: true,
			writable: true
		});
	});

	it(
		'reports supported=false when navigator.vibrate is missing',
		async () => {
			const haptic = await loadFacade();
			expect(haptic.supported).toBe(false);
		},
		20_000
	);

	it('start still records the pattern but returns false', async () => {
		const haptic = await loadFacade();
		const pattern: HapticPattern = {
			kind: 'sine',
			frequencyHz: 10,
			intensity: 0.5,
			durationSec: 1
		};
		const ok = haptic.start(pattern);
		expect(ok).toBe(false);
		expect(haptic.active).toEqual(pattern);
		expect(haptic.lastSequence.length).toBeGreaterThan(0);
		expect(haptic.playing).toBe(false);
	});
});

describe('haptic facade — with mocked vibrate', () => {
	let vibrate: ReturnType<typeof vi.fn>;

	beforeEach(async () => {
		(await import('vitest')).vi.resetModules();
		vibrate = vi.fn().mockReturnValue(true);
		Object.defineProperty(navigator, 'vibrate', {
			value: vibrate,
			configurable: true,
			writable: true
		});
	});

	afterEach(async () => {
		const haptic = await loadFacade();
		haptic.stop();
	});

	it('supported=true when navigator.vibrate is present', async () => {
		const haptic = await loadFacade();
		expect(haptic.supported).toBe(true);
	});

	it('start forwards a sequence to navigator.vibrate', async () => {
		const haptic = await loadFacade();
		haptic.start({ kind: 'pulse', frequencyHz: 4, intensity: 0.6, durationSec: 1 });
		expect(vibrate).toHaveBeenCalled();
		expect(haptic.playing).toBe(true);
	});

	it('stop cancels the current vibration via vibrate(0)', async () => {
		const haptic = await loadFacade();
		haptic.start({ kind: 'pulse', frequencyHz: 4, intensity: 0.6, durationSec: 1 });
		vibrate.mockClear();
		haptic.stop();
		expect(vibrate).toHaveBeenCalledWith(0);
		expect(haptic.active).toBeNull();
		expect(haptic.playing).toBe(false);
	});

	it('totalSequenceMs matches the last sequence', async () => {
		const haptic = await loadFacade();
		haptic.start({ kind: 'impulse', frequencyHz: 1, intensity: 0.5, durationSec: 0.2 });
		const total = haptic.lastSequence.reduce((sum, ms) => sum + ms, 0);
		expect(haptic.totalSequenceMs).toBe(total);
	});

	it('vibrate throwing is swallowed and returns false', async () => {
		vibrate.mockImplementation(() => {
			throw new Error('hardware busy');
		});
		const haptic = await loadFacade();
		const ok = haptic.start({ kind: 'impulse', frequencyHz: 1, intensity: 0.5, durationSec: 0.2 });
		expect(ok).toBe(false);
		expect(haptic.playing).toBe(false);
	});

	it('start after start replaces the active pattern', async () => {
		const haptic = await loadFacade();
		haptic.start({ kind: 'sine', frequencyHz: 10, intensity: 0.5, durationSec: 0.5 });
		haptic.start({ kind: 'wave', frequencyHz: 4, intensity: 0.7, durationSec: 0.5 });
		expect(haptic.active?.kind).toBe('wave');
	});
});
