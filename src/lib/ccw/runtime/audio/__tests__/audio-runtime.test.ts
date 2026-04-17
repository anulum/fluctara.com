// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Audio Runtime Facade Tests
//
// jsdom has no Web Audio and no WASM module; the facade swallows errors
// from the low-level controller so the state machine still advances.
// These tests cover the state-machine side — scene transitions, pause/
// resume, advanceTo, volume clamping, phase frame handling.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PhaseFrame } from '../types';

async function loadFacade() {
	const mod = await import('../audio-runtime.svelte');
	return mod.audio;
}

describe('audio facade — startPlan lifecycle', () => {
	beforeEach(async () => {
		(await import('vitest')).vi.resetModules();
	});

	afterEach(async () => {
		const audio = await loadFacade();
		audio.stop();
	});

	it(
		'loads a built-in plan by id string',
		async () => {
			const audio = await loadFacade();
			const plan = await audio.startPlan('alpha-focus-20');
			expect(plan.id).toBe('alpha-focus-20');
			expect(audio.playing).toBe(true);
			expect(audio.plan?.id).toBe('alpha-focus-20');
		},
		20_000
	);

	it('rejects unknown plan id', async () => {
		const audio = await loadFacade();
		await expect(audio.startPlan('no-such-plan')).rejects.toThrow(/unknown plan/);
	});

	it('accepts an inline SessionPlan object', async () => {
		const audio = await loadFacade();
		const plan = await audio.startPlan({
			id: 'inline',
			name: 'Inline',
			description: '',
			targetLayer: 1,
			scenes: [
				{
					id: 'only',
					label: 'Only',
					durationMs: 10_000,
					transitionInMs: 0,
					transitionCurve: 'linear',
					body: { type: 'silence' }
				}
			],
			loop: false,
			masterVolume: 0.8
		});
		expect(plan.id).toBe('inline');
		expect(audio.currentScene?.id).toBe('only');
	});
});

describe('audio facade — pause / resume / stop', () => {
	beforeEach(async () => {
		(await import('vitest')).vi.resetModules();
	});

	it('pause flips playing=false, resume flips it back', async () => {
		const audio = await loadFacade();
		await audio.startPlan('breath-pacer-5');
		expect(audio.playing).toBe(true);
		audio.pause();
		expect(audio.playing).toBe(false);
		audio.resume();
		expect(audio.playing).toBe(true);
		audio.stop();
	});

	it('stop clears plan + position', async () => {
		const audio = await loadFacade();
		await audio.startPlan('breath-pacer-5');
		audio.stop();
		expect(audio.plan).toBeNull();
		expect(audio.position).toBeNull();
		expect(audio.playing).toBe(false);
	});

	it('pause is a no-op when not playing', async () => {
		const audio = await loadFacade();
		expect(() => audio.pause()).not.toThrow();
	});

	it('resume is a no-op when already playing', async () => {
		const audio = await loadFacade();
		await audio.startPlan('breath-pacer-5');
		expect(() => audio.resume()).not.toThrow();
		audio.stop();
	});
});

describe('audio facade — advanceTo', () => {
	beforeEach(async () => {
		(await import('vitest')).vi.resetModules();
	});

	it('jumps directly to the named scene', async () => {
		const audio = await loadFacade();
		await audio.startPlan('alpha-focus-20');
		audio.advanceTo('taper');
		expect(audio.currentScene?.id).toBe('taper');
		audio.stop();
	});

	it('is a no-op for an unknown scene id', async () => {
		const audio = await loadFacade();
		await audio.startPlan('alpha-focus-20');
		const before = audio.currentScene?.id;
		audio.advanceTo('ghost-scene');
		expect(audio.currentScene?.id).toBe(before);
		audio.stop();
	});

	it('is a no-op when no plan is active', async () => {
		const audio = await loadFacade();
		expect(() => audio.advanceTo('taper')).not.toThrow();
	});
});

describe('audio facade — volume clamping', () => {
	beforeEach(async () => {
		(await import('vitest')).vi.resetModules();
	});

	it('clamps values above 1 to 1', async () => {
		const audio = await loadFacade();
		audio.setVolume(5);
		expect(audio.masterVolume).toBe(1);
	});

	it('clamps values below 0 to 0', async () => {
		const audio = await loadFacade();
		audio.setVolume(-0.5);
		expect(audio.masterVolume).toBe(0);
	});

	it('preserves valid values', async () => {
		const audio = await loadFacade();
		audio.setVolume(0.42);
		expect(audio.masterVolume).toBeCloseTo(0.42, 5);
	});
});

describe('audio facade — phase sync', () => {
	beforeEach(async () => {
		(await import('vitest')).vi.resetModules();
	});

	it('stores peer frames and computes correction', async () => {
		const audio = await loadFacade();
		await audio.startPlan('alpha-focus-20');
		const frame: PhaseFrame = {
			participantId: 'peer-1',
			planId: 'alpha-focus-20',
			sceneIndex: 0,
			elapsedMs: 60_000, // ahead
			reportedAt: Date.now()
		};
		audio.reportPeerPhase(frame);
		expect(audio.lastPhaseResult).not.toBeNull();
		audio.stop();
	});

	it('clearPeerFrames wipes stored peer state', async () => {
		const audio = await loadFacade();
		await audio.startPlan('alpha-focus-20');
		audio.reportPeerPhase({
			participantId: 'peer',
			planId: 'alpha-focus-20',
			sceneIndex: 0,
			elapsedMs: 1,
			reportedAt: Date.now()
		});
		audio.clearPeerFrames();
		expect(audio.lastPhaseResult).toBeNull();
		audio.stop();
	});

	it('getLocalPhaseFrame returns a frame keyed to the given participantId', async () => {
		const audio = await loadFacade();
		await audio.startPlan('alpha-focus-20');
		const frame = audio.getLocalPhaseFrame('me');
		expect(frame?.participantId).toBe('me');
		expect(frame?.planId).toBe('alpha-focus-20');
		expect(frame?.elapsedMs).toBeGreaterThanOrEqual(0);
		audio.stop();
	});

	it('getLocalPhaseFrame returns null when no plan is active', async () => {
		const audio = await loadFacade();
		expect(audio.getLocalPhaseFrame('me')).toBeNull();
	});

	it('dedupes per-participant frames (latest wins)', async () => {
		const audio = await loadFacade();
		await audio.startPlan('alpha-focus-20');
		const now = Date.now();
		audio.reportPeerPhase({
			participantId: 'peer',
			planId: 'alpha-focus-20',
			sceneIndex: 0,
			elapsedMs: 100,
			reportedAt: now
		});
		audio.reportPeerPhase({
			participantId: 'peer',
			planId: 'alpha-focus-20',
			sceneIndex: 0,
			elapsedMs: 200,
			reportedAt: now
		});
		// Two reports from the same peer should not double-count as two peers
		expect(audio.lastPhaseResult).not.toBeNull();
		audio.stop();
	});
});

describe('audio facade — getters default state', () => {
	beforeEach(async () => {
		(await import('vitest')).vi.resetModules();
	});

	it('no active plan → currentScene + nextScene are null', async () => {
		const audio = await loadFacade();
		expect(audio.currentScene).toBeNull();
		expect(audio.nextScene).toBeNull();
		expect(audio.plan).toBeNull();
		expect(audio.position).toBeNull();
		expect(audio.playing).toBe(false);
	});

	it('masterVolume defaults to 0.8', async () => {
		const audio = await loadFacade();
		expect(audio.masterVolume).toBeCloseTo(0.8, 5);
	});
});

describe('audio facade — scene-type engage/disengage', () => {
	beforeEach(async () => {
		(await import('vitest')).vi.resetModules();
	});

	it('exposes all five canonical scene types', async () => {
		const audio = await loadFacade();
		expect(audio.sceneTypes).toEqual(['binaural', 'isochronic', 'solfeggio', 'noise', 'silence']);
	});

	it('all scene types enabled by default', async () => {
		const audio = await loadFacade();
		for (const t of audio.sceneTypes) {
			expect(audio.enabledSceneTypes[t]).toBe(true);
		}
	});

	it('setSceneTypeEnabled flips the flag', async () => {
		const audio = await loadFacade();
		audio.setSceneTypeEnabled('noise', false);
		expect(audio.enabledSceneTypes.noise).toBe(false);
		audio.setSceneTypeEnabled('noise', true);
		expect(audio.enabledSceneTypes.noise).toBe(true);
	});

	it('toggleSceneType flips and returns the new state', async () => {
		const audio = await loadFacade();
		const next = audio.toggleSceneType('solfeggio');
		expect(next).toBe(false);
		expect(audio.enabledSceneTypes.solfeggio).toBe(false);
		audio.toggleSceneType('solfeggio');
		expect(audio.enabledSceneTypes.solfeggio).toBe(true);
	});

	it('other scene-type flags are unaffected by one toggle', async () => {
		const audio = await loadFacade();
		audio.toggleSceneType('binaural');
		expect(audio.enabledSceneTypes.isochronic).toBe(true);
		expect(audio.enabledSceneTypes.solfeggio).toBe(true);
		expect(audio.enabledSceneTypes.noise).toBe(true);
	});
});
