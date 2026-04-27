// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Shared generated-audio playback helper tests

import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
	crossfadeSharedAudioBlob,
	pauseSharedAudioPlayback,
	playSharedAudioBlob,
	resumeSharedAudioPlayback,
	stopSharedAudioPlayback
} from '../audio-playback.svelte';

const mocks = vi.hoisted(() => ({
	playBlob: vi.fn().mockResolvedValue(undefined),
	crossfadeTo: vi.fn().mockResolvedValue(undefined),
	pause: vi.fn(),
	resume: vi.fn(),
	stop: vi.fn()
}));

vi.mock('../audio-feed.svelte', () => ({
	audioFeed: {
		playBlob: mocks.playBlob,
		crossfadeTo: mocks.crossfadeTo,
		pause: mocks.pause,
		resume: mocks.resume,
		stop: mocks.stop
	}
}));

beforeEach(() => {
	vi.clearAllMocks();
});

describe('shared audio playback helper', () => {
	it('plays blobs via the shared audio feed', async () => {
		const blob = new Blob(['pcm'], { type: 'audio/wav' });

		await playSharedAudioBlob(blob, 'lab cue');

		expect(mocks.playBlob).toHaveBeenCalledWith(blob, 'lab cue');
	});

	it('crossfades blobs through the shared audio feed', async () => {
		const blob = new Blob(['pcm-next'], { type: 'audio/wav' });

		await crossfadeSharedAudioBlob(blob, 0.4, 'next cue');

		expect(mocks.crossfadeTo).toHaveBeenCalledWith(blob, 0.4, 'next cue');
	});

	it('pauses and resumes playback through the shared audio feed', () => {
		const blob = new Blob(['pcm'], { type: 'audio/wav' });

		pauseSharedAudioPlayback();
		resumeSharedAudioPlayback(blob);

		expect(mocks.pause).toHaveBeenCalledTimes(1);
		expect(mocks.resume).toHaveBeenCalledWith(blob);
	});

	it('stops playback via the shared audio feed', async () => {
		stopSharedAudioPlayback();

		expect(mocks.stop).toHaveBeenCalledTimes(1);
	});
});
