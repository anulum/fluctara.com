// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Audio Feed Tests

import { beforeEach, describe, expect, it, vi } from 'vitest';

const setVolume = vi.fn();
const playWav = vi.fn().mockResolvedValue(undefined);
const stop = vi.fn();
const pause = vi.fn();

vi.mock('$lib/audio/controller', () => ({
	audioController: {
		setVolume,
		playWav,
		stop,
		pause
	}
}));

beforeEach(() => {
	vi.resetModules();
	setVolume.mockReset();
	playWav.mockClear();
	stop.mockReset();
	pause.mockReset();
});

async function loadModule() {
	return import('../audio-feed.svelte');
}

describe('audioFeed', () => {
	it('plays generated blobs through the shared controller', async () => {
		const { audioFeed } = await loadModule();
		const blob = new Blob(['test'], { type: 'audio/wav' });

		await audioFeed.playBlob(blob, 'voice soundscape');

		expect(playWav).toHaveBeenCalledWith(blob);
		expect(audioFeed.currentLabel).toBe('voice soundscape');
		expect(audioFeed.playing).toBe(true);
		expect(audioFeed.lastPlayedAt).not.toBeNull();
	});

	it('forwards volume and stop controls to the shared controller', async () => {
		const { audioFeed } = await loadModule();

		audioFeed.setVolume(0.6);
		audioFeed.pause();
		audioFeed.stop();

		expect(setVolume).toHaveBeenCalledWith(0.6);
		expect(pause).toHaveBeenCalledTimes(1);
		expect(stop).toHaveBeenCalledTimes(1);
		expect(audioFeed.playing).toBe(false);
	});
});
