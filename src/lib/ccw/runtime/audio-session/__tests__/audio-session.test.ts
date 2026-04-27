// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Shared session-audio transport helper tests

import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
	pauseSessionAudioPlan,
	resumeSessionAudioPlan,
	startSessionAudioPlan,
	stopAllAudioTransport,
	stopSessionAudioPlan
} from '../audio-session.svelte';

const mocks = vi.hoisted(() => ({
	startPlan: vi.fn().mockResolvedValue({ id: 'plan-1' }),
	pause: vi.fn(),
	resume: vi.fn(),
	stop: vi.fn(),
	stopSharedAudioPlayback: vi.fn()
}));

vi.mock('$lib/ccw/runtime/audio/audio-runtime.svelte', () => ({
	audio: {
		startPlan: mocks.startPlan,
		pause: mocks.pause,
		resume: mocks.resume,
		stop: mocks.stop
	}
}));

vi.mock('$lib/ccw/runtime/audio-feed/audio-playback.svelte', () => ({
	stopSharedAudioPlayback: mocks.stopSharedAudioPlayback
}));

beforeEach(() => {
	vi.clearAllMocks();
});

describe('session-audio transport helper', () => {
	it('forwards plan lifecycle verbs to the shared audio runtime', async () => {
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
		stopAllAudioTransport();

		expect(mocks.stopSharedAudioPlayback).toHaveBeenCalledTimes(1);
		expect(mocks.stop).toHaveBeenCalledTimes(1);
	});
});
