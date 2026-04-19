// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Breath Runtime Edge Cases

import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { coherenceBreathing } from '../patterns';

async function loadFacade() {
	const mod = await import('../breath-runtime.svelte');
	return mod.breath;
}

describe('breath facade — duration completion', () => {
	beforeEach(async () => {
		(await import('vitest')).vi.resetModules();
	});

	afterEach(async () => {
		const breath = await loadFacade();
		breath.stop();
	});

	it(
		'auto-stops when session duration elapses',
		async () => {
			const breath = await loadFacade();
			// 1-second session with 50 ms tick ⇒ <2 s to observe completion.
			breath.start({
				pattern: coherenceBreathing,
				durationSec: 1,
				audioCuesEnabled: false,
				hapticCuesEnabled: false
			});
			await new Promise((r) => setTimeout(r, 1_500));
			expect(breath.playing).toBe(false);
		},
		20_000
	);

	it(
		'cycleCount advances when a new inhale phase starts',
		async () => {
			const breath = await loadFacade();
			breath.start({
				pattern: coherenceBreathing,
				durationSec: 60,
				audioCuesEnabled: false,
				hapticCuesEnabled: false
			});
			// coherence cycle is 10.5 s — too slow for a unit test. Short-circuit
			// by starting a tight pattern.
			breath.stop();
			breath.start({
				pattern: {
					...coherenceBreathing,
					id: 'tight',
					inhale: 0.1,
					exhale: 0.1
				},
				durationSec: 5,
				audioCuesEnabled: false,
				hapticCuesEnabled: false
			});
			await new Promise((r) => setTimeout(r, 600));
			expect(breath.cycleCount).toBeGreaterThanOrEqual(1);
		},
		20_000
	);

	it('getters hold sensible values after start', async () => {
		const breath = await loadFacade();
		breath.start({
			pattern: coherenceBreathing,
			durationSec: 60,
			audioCuesEnabled: false,
			hapticCuesEnabled: false
		});
		expect(breath.sessionDurationSec).toBe(60);
		expect(breath.cycleCount).toBe(0);
		expect(typeof breath.amplitude).toBe('number');
		expect(breath.amplitude).toBeGreaterThanOrEqual(0);
		expect(breath.amplitude).toBeLessThanOrEqual(1);
	});

	it('cue toggle getters reflect the most recent set', async () => {
		const breath = await loadFacade();
		breath.setAudioCuesEnabled(false);
		breath.setHapticCuesEnabled(true);
		expect(breath.audioCuesEnabled).toBe(false);
		expect(breath.hapticCuesEnabled).toBe(true);
	});
});

describe('breath facade — input clamps', () => {
	beforeEach(async () => {
		(await import('vitest')).vi.resetModules();
	});

	it('startByPatternId forwards option overrides', async () => {
		const breath = await loadFacade();
		breath.startByPatternId('box', {
			durationSec: 45,
			audioCuesEnabled: true,
			hapticCuesEnabled: true
		});
		expect(breath.sessionDurationSec).toBe(45);
		expect(breath.audioCuesEnabled).toBe(true);
		expect(breath.hapticCuesEnabled).toBe(true);
		breath.stop();
	});

	it('start clamps durationSec < 1 to 1', async () => {
		const breath = await loadFacade();
		breath.start({
			pattern: coherenceBreathing,
			durationSec: 0,
			audioCuesEnabled: false,
			hapticCuesEnabled: false
		});
		expect(breath.sessionDurationSec).toBe(1);
		breath.stop();
	});
});

describe('breath facade — degenerate pattern guard', () => {
	beforeEach(async () => {
		(await import('vitest')).vi.resetModules();
	});

	afterEach(async () => {
		const breath = await loadFacade();
		breath.stop();
	});

	it('startByPatternId uses option defaults when omitted', async () => {
		const breath = await loadFacade();
		breath.startByPatternId('coherence');
		expect(breath.sessionDurationSec).toBe(360);
		expect(breath.audioCuesEnabled).toBe(true);
		expect(breath.hapticCuesEnabled).toBe(false);
		breath.stop();
	});

	it('tick short-circuits when breathPositionAt returns null (zero-duration pattern)', async () => {
		const breath = await loadFacade();
		breath.start({
			pattern: {
				id: 'null-pattern',
				name: 'null',
				description: '',
				inhale: 0,
				holdIn: 0,
				exhale: 0,
				holdOut: 0,
				benefits: [],
				targetUse: []
			},
			durationSec: 30,
			audioCuesEnabled: false,
			hapticCuesEnabled: false
		});
		await new Promise((r) => setTimeout(r, 120));
		expect(breath.position).toBeNull();
	});
});
