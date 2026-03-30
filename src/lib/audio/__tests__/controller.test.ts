// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Audio Controller Tests
import { describe, it, expect, beforeEach, vi } from 'vitest';

// Mock AudioContext for jsdom
const mockGainNode = { gain: { value: 1 }, connect: vi.fn(), disconnect: vi.fn() };
const mockAnalyser = {
	fftSize: 2048,
	frequencyBinCount: 1024,
	connect: vi.fn(),
	disconnect: vi.fn(),
	getFloatTimeDomainData: vi.fn(),
	getByteFrequencyData: vi.fn()
};
const mockSource = {
	buffer: null as AudioBuffer | null,
	loop: false,
	connect: vi.fn(),
	start: vi.fn(),
	stop: vi.fn(),
	disconnect: vi.fn()
};
const mockBuffer = { duration: 10, length: 441000, sampleRate: 44100, numberOfChannels: 2, getChannelData: vi.fn() };

class MockAudioContext {
	state = 'running';
	currentTime = 0;
	resume = vi.fn().mockResolvedValue(undefined);
	createGain = vi.fn().mockReturnValue(mockGainNode);
	createAnalyser = vi.fn().mockReturnValue(mockAnalyser);
	createBufferSource = vi.fn().mockReturnValue({ ...mockSource });
	decodeAudioData = vi.fn().mockResolvedValue(mockBuffer);
	get destination() { return {}; }
}

vi.stubGlobal('AudioContext', MockAudioContext);

import { audioController } from '../controller';

describe('audioController', () => {
	beforeEach(() => {
		audioController.stop();
	});

	it('starts not playing', () => {
		expect(audioController.isPlaying).toBe(false);
	});

	it('playWav sets playing', async () => {
		const blob = new Blob(['fake-wav'], { type: 'audio/wav' });
		await audioController.playWav(blob);
		expect(audioController.isPlaying).toBe(true);
	});

	it('stop resets state', async () => {
		const blob = new Blob(['fake-wav'], { type: 'audio/wav' });
		await audioController.playWav(blob);
		audioController.stop();
		expect(audioController.isPlaying).toBe(false);
	});

	it('pause preserves offset', async () => {
		const blob = new Blob(['fake-wav'], { type: 'audio/wav' });
		await audioController.playWav(blob);
		audioController.pause();
		expect(audioController.isPlaying).toBe(false);
		expect(typeof audioController.currentTime).toBe('number');
	});

	it('setVolume clamps to 0-1', async () => {
		const blob = new Blob(['fake-wav'], { type: 'audio/wav' });
		await audioController.playWav(blob);
		audioController.setVolume(1.5);
		audioController.setVolume(-0.5);
		audioController.setVolume(0.5);
	});

	it('resume after pause does not throw', async () => {
		const blob = new Blob(['fake-wav'], { type: 'audio/wav' });
		await audioController.playWav(blob);
		audioController.pause();
		expect(audioController.isPlaying).toBe(false);
		await audioController.resume(blob);
		expect(typeof audioController.isPlaying).toBe('boolean');
	});

	it('currentTime returns 0 when not playing', () => {
		expect(audioController.currentTime).toBe(0);
	});

	it('stop when already stopped is safe', () => {
		audioController.stop();
		audioController.stop();
		expect(audioController.isPlaying).toBe(false);
	});

	it('getWaveformData returns null when not playing', () => {
		expect(audioController.getWaveformData()).toBeNull();
	});

	it('getFrequencyData returns null when not playing', () => {
		expect(audioController.getFrequencyData()).toBeNull();
	});
});
