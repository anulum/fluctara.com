// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Shared session-audio transport helper tests

import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
	startPlan: vi.fn().mockResolvedValue({ id: 'plan-1' }),
	pause: vi.fn(),
	resume: vi.fn(),
	stop: vi.fn(),
	audioStop: vi.fn()
}));

vi.mock('$lib/ccw/runtime/audio/audio-runtime.svelte', () => ({
	audio: {
		startPlan: mocks.startPlan,
		pause: mocks.pause,
		resume: mocks.resume,
		stop: mocks.stop
	}
}));

vi.mock('$lib/ccw/runtime/audio-feed/audio-feed.svelte', () => ({
	audioFeed: {
		stop: mocks.audioStop
	}
}));

beforeEach(() => {
	vi.clearAllMocks();
});

async function loadHelper() {
	return import('../audio-session.svelte');
}

describe('session-audio transport helper', () => {
	it('forwards plan lifecycle verbs to the shared audio runtime', async () => {
		const { startSessionAudioPlan, pauseSessionAudioPlan, resumeSessionAudioPlan, stopSessionAudioPlan } = await loadHelper();

		await startSessionAudioPlan('alpha');
		pauseSessionAudioPlan();
		resumeSessionAudioPlan();
		stopSessionAudioPlan();

		expect(mocks.startPlan).toHaveBeenCalledWith('alpha');
		expect(mocks.pause).toHaveBeenCalledTimes(1);
		expect(mocks.resume).toHaveBeenCalledTimes(1);
		expect(mocks.stop).toHaveBeenCalledTimes(1);
	});

	it('stops both audio playback channels', async () => {
		const { stopAllAudioTransport } = await loadHelper();

		stopAllAudioTransport();

		expect(mocks.audioStop).toHaveBeenCalledTimes(1);
		expect(mocks.stop).toHaveBeenCalledTimes(1);
	});
});
