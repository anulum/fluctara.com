// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Audio Feed Tests

import { beforeEach, describe, expect, it, vi } from 'vitest';

const setVolume = vi.fn();
const setOutputDevice = vi.fn();
const playWav = vi.fn().mockResolvedValue(undefined);
const crossfadeTo = vi.fn().mockResolvedValue(undefined);
const resume = vi.fn();
const stop = vi.fn();
const pause = vi.fn();
const getAnalyserFrame = vi.fn(() => ({ peak: 0.5 }));
const getWaveformData = vi.fn(() => [0, 0.5, -0.5]);
const getFrequencyData = vi.fn(() => [1, 2, 3]);
let volume = 0.8;

vi.mock('$lib/audio/controller', () => ({
	audioController: {
		get volume() { return volume; },
		getAnalyserFrame,
		getWaveformData,
		getFrequencyData,
		setVolume,
		setOutputDevice,
		playWav,
		crossfadeTo,
		resume,
		stop,
		pause
	}
}));

beforeEach(() => {
	vi.resetModules();
	volume = 0.8;
	setVolume.mockReset();
	setOutputDevice.mockReset();
	playWav.mockClear();
	crossfadeTo.mockClear();
	resume.mockClear();
	stop.mockReset();
	pause.mockReset();
	getAnalyserFrame.mockClear();
	getWaveformData.mockClear();
	getFrequencyData.mockClear();
	setVolume.mockImplementation((next: number) => {
		volume = next;
	});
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

	it('forwards output device selection to the shared controller', async () => {
		const { audioFeed } = await loadModule();

		audioFeed.setOutputDevice('device-42');

		expect(setOutputDevice).toHaveBeenCalledWith('device-42');
	});

	it('forwards analyser reads to the shared controller', async () => {
		const { audioFeed } = await loadModule();

		expect(audioFeed.getAnalyserFrame()).toEqual({ peak: 0.5 });
		expect(audioFeed.getWaveformData()).toEqual([0, 0.5, -0.5]);
		expect(audioFeed.getFrequencyData()).toEqual([1, 2, 3]);
		expect(getAnalyserFrame).toHaveBeenCalledTimes(1);
		expect(getWaveformData).toHaveBeenCalledTimes(1);
		expect(getFrequencyData).toHaveBeenCalledTimes(1);
	});

	it('supports crossfade and resume through the shared controller', async () => {
		const { audioFeed } = await loadModule();
		const blob = new Blob(['next'], { type: 'audio/wav' });

		await audioFeed.crossfadeTo(blob, 0.4, 'session chunk');
		audioFeed.resume(blob);

		expect(crossfadeTo).toHaveBeenCalledWith(blob, 0.4);
		expect(resume).toHaveBeenCalledWith(blob);
		expect(audioFeed.currentLabel).toBe('session chunk');
		expect(audioFeed.playing).toBe(true);
	});

	it('exposes the current controller volume', async () => {
		const { audioFeed } = await loadModule();

		expect(audioFeed.volume).toBe(0.8);
		audioFeed.setVolume(0.5);
		expect(audioFeed.volume).toBe(0.5);
	});
});
