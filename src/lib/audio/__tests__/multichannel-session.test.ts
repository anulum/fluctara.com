// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Shared multichannel audio session helper tests

import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
	initialize: vi.fn().mockResolvedValue(undefined),
	stopAll: vi.fn(),
	createBinauralBeat: vi.fn(),
	createOscillator: vi.fn(),
	createLayeredSoundscape: vi.fn(),
	startSpatialRotation: vi.fn()
}));

vi.mock('../multichannel-engine', () => ({
	multichannelAudio: {
		initialize: mocks.initialize,
		stopAll: mocks.stopAll,
		createBinauralBeat: mocks.createBinauralBeat,
		createOscillator: mocks.createOscillator,
		createLayeredSoundscape: mocks.createLayeredSoundscape,
		startSpatialRotation: mocks.startSpatialRotation
	}
}));

beforeEach(() => {
	vi.clearAllMocks();
});

async function loadHelper() {
	return import('../multichannel-session.svelte');
}

describe('multichannel session helper', () => {
	it('prepares and stops the shared multichannel session', async () => {
		const { prepareMultichannelAudioSession, stopMultichannelAudioSession } = await loadHelper();

		await prepareMultichannelAudioSession();
		stopMultichannelAudioSession();

		expect(mocks.initialize).toHaveBeenCalledTimes(1);
		expect(mocks.stopAll).toHaveBeenCalledTimes(2);
	});

	it('starts binaural, oscillator, layered, and spatial flows through the shared engine', async () => {
		const {
			startMultichannelBinauralBeat,
			startMultichannelLayeredSoundscape,
			startMultichannelOscillator,
			startMultichannelSpatialRotation
		} = await loadHelper();

		await startMultichannelBinauralBeat('lab-a', { carrierHz: 400, beatHz: 10, amplitude: 0.5 });
		await startMultichannelOscillator('lab-b', 440, { gain: 0.4 });
		await startMultichannelLayeredSoundscape('lab-c', { baseFrequency: 220, beatFrequency: 4, amplitude: 0.3 });
		await startMultichannelSpatialRotation('lab-d', { azimuth: 20, elevation: 0, distance: 1.3, rotationSpeed: 6, rotationAxis: 'orbit' });

		expect(mocks.initialize).toHaveBeenCalledTimes(4);
		expect(mocks.createBinauralBeat).toHaveBeenCalledWith('lab-a', { carrierHz: 400, beatHz: 10, amplitude: 0.5 });
		expect(mocks.createOscillator).toHaveBeenCalledWith('lab-b', 440, { gain: 0.4 });
		expect(mocks.createLayeredSoundscape).toHaveBeenCalledWith('lab-c', { baseFrequency: 220, beatFrequency: 4, amplitude: 0.3 });
		expect(mocks.startSpatialRotation).toHaveBeenCalledWith('lab-d', { azimuth: 20, elevation: 0, distance: 1.3, rotationSpeed: 6, rotationAxis: 'orbit' });
	});
});
