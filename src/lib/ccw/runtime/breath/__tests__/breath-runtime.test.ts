// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Breath Pacer Runtime Facade Tests

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { coherenceBreathing } from '../patterns';

async function loadFacade() {
	const mod = await import('../breath-runtime.svelte');
	return mod.breath;
}

describe('breath facade — start lifecycle', () => {
	beforeEach(async () => {
		(await import('vitest')).vi.resetModules();
	});

	afterEach(async () => {
		const breath = await loadFacade();
		breath.stop();
	});

	it(
		'start initialises reactive state',
		async () => {
			const breath = await loadFacade();
			breath.start({
				pattern: coherenceBreathing,
				durationSec: 60,
				audioCuesEnabled: false,
				hapticCuesEnabled: false
			});
			expect(breath.playing).toBe(true);
			expect(breath.pattern?.id).toBe('coherence');
			expect(breath.position?.phase).toBe('inhale');
		},
		20_000
	);

	it('startByPatternId dispatches to the built-in catalogue', async () => {
		const breath = await loadFacade();
		const p = breath.startByPatternId('box', {
			durationSec: 30,
			audioCuesEnabled: false,
			hapticCuesEnabled: false
		});
		expect(p.id).toBe('box');
		expect(breath.playing).toBe(true);
	});

	it('unknown pattern id throws', async () => {
		const breath = await loadFacade();
		expect(() =>
			breath.startByPatternId('no-such-pattern', { audioCuesEnabled: false })
		).toThrow(/unknown breath pattern/);
	});

	it('cycleDurationSec reflects the active pattern', async () => {
		const breath = await loadFacade();
		breath.start({
			pattern: coherenceBreathing,
			durationSec: 60,
			audioCuesEnabled: false,
			hapticCuesEnabled: false
		});
		expect(breath.cycleDurationSec).toBe(10.5);
	});
});

describe('breath facade — pause / resume / stop', () => {
	beforeEach(async () => {
		(await import('vitest')).vi.resetModules();
	});

	it('pause flips paused=true, resume flips it back', async () => {
		const breath = await loadFacade();
		breath.start({
			pattern: coherenceBreathing,
			durationSec: 60,
			audioCuesEnabled: false,
			hapticCuesEnabled: false
		});
		expect(breath.paused).toBe(false);
		breath.pause();
		expect(breath.paused).toBe(true);
		breath.resume();
		expect(breath.paused).toBe(false);
		breath.stop();
	});

	it('stop clears pattern + position', async () => {
		const breath = await loadFacade();
		breath.start({
			pattern: coherenceBreathing,
			durationSec: 60,
			audioCuesEnabled: false,
			hapticCuesEnabled: false
		});
		breath.stop();
		expect(breath.pattern).toBeNull();
		expect(breath.position).toBeNull();
		expect(breath.playing).toBe(false);
	});

	it('pause is a no-op when not playing', async () => {
		const breath = await loadFacade();
		expect(() => breath.pause()).not.toThrow();
	});

	it('resume is a no-op when not paused', async () => {
		const breath = await loadFacade();
		breath.start({
			pattern: coherenceBreathing,
			durationSec: 60,
			audioCuesEnabled: false,
			hapticCuesEnabled: false
		});
		expect(() => breath.resume()).not.toThrow();
		breath.stop();
	});
});

describe('breath facade — cue toggles', () => {
	beforeEach(async () => {
		(await import('vitest')).vi.resetModules();
	});

	it('setAudioCuesEnabled flips the flag', async () => {
		const breath = await loadFacade();
		breath.setAudioCuesEnabled(false);
		expect(breath.audioCuesEnabled).toBe(false);
		breath.setAudioCuesEnabled(true);
		expect(breath.audioCuesEnabled).toBe(true);
	});

	it('setHapticCuesEnabled flips the flag', async () => {
		const breath = await loadFacade();
		breath.setHapticCuesEnabled(true);
		expect(breath.hapticCuesEnabled).toBe(true);
		breath.setHapticCuesEnabled(false);
		expect(breath.hapticCuesEnabled).toBe(false);
	});

	it('haptic cue invokes navigator.vibrate when enabled', async () => {
		const vibrate = vi.fn();
		Object.defineProperty(navigator, 'vibrate', {
			value: vibrate,
			configurable: true,
			writable: true
		});
		const breath = await loadFacade();
		breath.setHapticCuesEnabled(true);
		breath.start({
			pattern: coherenceBreathing,
			durationSec: 60,
			audioCuesEnabled: false,
			hapticCuesEnabled: true
		});
		// The initial start() fires haptic for the inhale phase.
		expect(vibrate).toHaveBeenCalled();
		breath.stop();
	});
});

describe('breath facade — default getters', () => {
	beforeEach(async () => {
		(await import('vitest')).vi.resetModules();
	});

	it('no active session → pattern + position are null', async () => {
		const breath = await loadFacade();
		expect(breath.pattern).toBeNull();
		expect(breath.position).toBeNull();
		expect(breath.playing).toBe(false);
		expect(breath.amplitude).toBe(0);
	});

	it('cycleDurationSec is 0 with no pattern', async () => {
		const breath = await loadFacade();
		expect(breath.cycleDurationSec).toBe(0);
	});
});
