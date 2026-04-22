// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Audio Controller Crossfade Tests
import { beforeEach, describe, expect, it, vi } from 'vitest';

const createdSources: Array<{
	buffer: AudioBuffer | null;
	loop: boolean;
	connect: ReturnType<typeof vi.fn>;
	start: ReturnType<typeof vi.fn>;
	stop: ReturnType<typeof vi.fn>;
	disconnect: ReturnType<typeof vi.fn>;
}> = [];
const createdGains: Array<{
	gain: {
		value: number;
		cancelScheduledValues: ReturnType<typeof vi.fn>;
		setValueAtTime: ReturnType<typeof vi.fn>;
		linearRampToValueAtTime: ReturnType<typeof vi.fn>;
	};
	connect: ReturnType<typeof vi.fn>;
	disconnect: ReturnType<typeof vi.fn>;
}> = [];
const createdAnalysers: Array<{
	fftSize: number;
	frequencyBinCount: number;
	connect: ReturnType<typeof vi.fn>;
	disconnect: ReturnType<typeof vi.fn>;
	getFloatTimeDomainData: ReturnType<typeof vi.fn>;
	getByteFrequencyData: ReturnType<typeof vi.fn>;
}> = [];

class MockAudioContext {
	state = 'running';
	currentTime = 10;
	sampleRate = 44_100;
	destination = {};
	resume = vi.fn().mockResolvedValue(undefined);
	decodeAudioData = vi.fn().mockResolvedValue({
		duration: 10,
		length: 441_000,
		sampleRate: 44_100,
		numberOfChannels: 2,
		getChannelData: vi.fn()
	});

	createGain = vi.fn().mockImplementation(() => {
		const node = {
			gain: {
				value: 1,
				cancelScheduledValues: vi.fn(),
				setValueAtTime: vi.fn(),
				linearRampToValueAtTime: vi.fn()
			},
			connect: vi.fn(),
			disconnect: vi.fn()
		};
		createdGains.push(node);
		return node;
	});

	createAnalyser = vi.fn().mockImplementation(() => {
		const node = {
			fftSize: 2048,
			frequencyBinCount: 1024,
			connect: vi.fn(),
			disconnect: vi.fn(),
			getFloatTimeDomainData: vi.fn(),
			getByteFrequencyData: vi.fn()
		};
		createdAnalysers.push(node);
		return node;
	});

	createBufferSource = vi.fn().mockImplementation(() => {
		const node = {
			buffer: null,
			loop: false,
			connect: vi.fn(),
			start: vi.fn(),
			stop: vi.fn(),
			disconnect: vi.fn()
		};
		createdSources.push(node);
		return node;
	});
}

vi.stubGlobal('AudioContext', MockAudioContext);

import { audioController } from '../controller';

describe('audioController.crossfadeTo', () => {
	beforeEach(() => {
		audioController.stop();
		audioController.setVolume(0.8);
		createdSources.length = 0;
		createdGains.length = 0;
		createdAnalysers.length = 0;
		vi.useRealTimers();
	});

	it('ramps old/new gains and disposes the old graph after the fade', async () => {
		vi.useFakeTimers();

		await audioController.playWav(new Blob(['chunk-a'], { type: 'audio/wav' }));
		expect(createdSources).toHaveLength(1);
		expect(createdGains).toHaveLength(1);
		expect(createdAnalysers).toHaveLength(1);

		const oldSource = createdSources[0];
		const oldGain = createdGains[0];
		const oldAnalyser = createdAnalysers[0];

		await audioController.crossfadeTo(new Blob(['chunk-b'], { type: 'audio/wav' }), 0.4);

		expect(createdSources).toHaveLength(2);
		expect(createdGains).toHaveLength(2);
		expect(createdAnalysers).toHaveLength(2);

		const newSource = createdSources[1];
		const newGain = createdGains[1];

		expect(oldGain.gain.cancelScheduledValues).toHaveBeenCalledWith(10);
		expect(oldGain.gain.setValueAtTime).toHaveBeenCalledWith(0.8, 10);
		expect(oldGain.gain.linearRampToValueAtTime).toHaveBeenCalledWith(0, 10.4);

		expect(newGain.gain.setValueAtTime).toHaveBeenCalledWith(0, 10);
		expect(newGain.gain.linearRampToValueAtTime).toHaveBeenCalledWith(0.8, 10.4);
		expect(newSource.start).toHaveBeenCalledWith(10);
		expect(oldSource.stop).not.toHaveBeenCalled();

		await vi.advanceTimersByTimeAsync(500);

		expect(oldSource.stop).toHaveBeenCalledTimes(1);
		expect(oldSource.disconnect).toHaveBeenCalledTimes(1);
		expect(oldGain.disconnect).toHaveBeenCalledTimes(1);
		expect(oldAnalyser.disconnect).toHaveBeenCalledTimes(1);
		expect(audioController.isPlaying).toBe(true);
	});
});
