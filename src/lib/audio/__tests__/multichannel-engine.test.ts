// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Multichannel Audio Engine Tests
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mockGainNode = {
	gain: { value: 1 },
	connect: vi.fn(),
	disconnect: vi.fn()
};

const mockAnalyser = {
	fftSize: 2048,
	frequencyBinCount: 1024,
	smoothingTimeConstant: 0,
	connect: vi.fn(),
	disconnect: vi.fn(),
	getFloatTimeDomainData: vi.fn(),
	getByteFrequencyData: vi.fn()
};

const mockOscillator = {
	type: 'sine' as OscillatorType,
	frequency: { value: 0 },
	detune: { value: 0 },
	connect: vi.fn(),
	start: vi.fn(),
	stop: vi.fn(),
	disconnect: vi.fn()
};

const mockPanner = {
	panningModel: 'HRTF',
	distanceModel: 'inverse',
	positionX: { value: 0 },
	positionY: { value: 0 },
	positionZ: { value: 0 },
	connect: vi.fn(),
	disconnect: vi.fn(),
	setPosition: vi.fn()
};

const mockMerger = {
	connect: vi.fn(),
	disconnect: vi.fn()
};

const mockConvolver = {
	buffer: null,
	connect: vi.fn(),
	disconnect: vi.fn()
};

const mockDynamicsCompressor = {
	threshold: { value: 0 },
	knee: { value: 0 },
	ratio: { value: 0 },
	attack: { value: 0 },
	release: { value: 0 },
	connect: vi.fn(),
	disconnect: vi.fn()
};

const mockBuffer = {
	duration: 1,
	length: 44100,
	sampleRate: 44100,
	numberOfChannels: 2,
	getChannelData: vi.fn(() => new Float32Array(44100))
};

class MockAudioContext {
	state = 'running';
	currentTime = 0;
	sampleRate = 44100;
	resume = vi.fn().mockResolvedValue(undefined);
	createGain = vi.fn(() => ({ ...mockGainNode, connect: vi.fn(), disconnect: vi.fn() }));
	createAnalyser = vi.fn(() => ({ ...mockAnalyser, connect: vi.fn(), disconnect: vi.fn() }));
	createDynamicsCompressor = vi.fn(() => ({ ...mockDynamicsCompressor, connect: vi.fn(), disconnect: vi.fn() }));
	createConvolver = vi.fn(() => ({ ...mockConvolver, connect: vi.fn(), disconnect: vi.fn() }));
	createOscillator = vi.fn(() => ({ ...mockOscillator, connect: vi.fn(), start: vi.fn(), stop: vi.fn(), disconnect: vi.fn() }));
	createPanner = vi.fn(() => ({ ...mockPanner, connect: vi.fn(), disconnect: vi.fn(), setPosition: vi.fn() }));
	createChannelMerger = vi.fn(() => ({ ...mockMerger, connect: vi.fn(), disconnect: vi.fn() }));
	createBuffer = vi.fn(() => mockBuffer);
	get destination() { return {}; }
}

vi.stubGlobal('AudioContext', MockAudioContext);

import { multichannelAudio } from '../multichannel-engine';

describe('multichannelAudio', () => {
	beforeEach(() => {
		multichannelAudio.stopAll();
	});

	it('initializes and creates a binaural pair', async () => {
		await multichannelAudio.initialize();
		multichannelAudio.createBinauralBeat('test', { carrierHz: 400, beatHz: 10, amplitude: 0.5 });
		expect(multichannelAudio.isPlaying).toBe(true);
		expect(multichannelAudio.activeCount).toBe(1);
	});

	it('creates a layered soundscape and stops cleanly', async () => {
		await multichannelAudio.initialize();
		multichannelAudio.createLayeredSoundscape('scape', {
			baseFrequency: 320,
			beatFrequency: 8,
			amplitude: 0.4,
			harmonicPreset: 'ethereal',
			rotationSpeed: 6
		});
		expect(multichannelAudio.isPlaying).toBe(true);
		multichannelAudio.stopAll();
		expect(multichannelAudio.isPlaying).toBe(false);
	});
});

