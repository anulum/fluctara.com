// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Shared generated-audio playback helper tests

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { playSharedAudioBlob, stopSharedAudioPlayback } from '../audio-playback.svelte';

const mocks = vi.hoisted(() => ({
	playBlob: vi.fn().mockResolvedValue(undefined),
	stop: vi.fn()
}));

vi.mock('../audio-feed.svelte', () => ({
	audioFeed: {
		playBlob: mocks.playBlob,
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

	it('stops playback via the shared audio feed', async () => {
		stopSharedAudioPlayback();

		expect(mocks.stop).toHaveBeenCalledTimes(1);
	});
});
