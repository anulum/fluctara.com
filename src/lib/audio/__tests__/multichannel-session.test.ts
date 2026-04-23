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
	stopAll: vi.fn()
}));

vi.mock('../multichannel-engine', () => ({
	multichannelAudio: {
		initialize: mocks.initialize,
		stopAll: mocks.stopAll
	}
}));

beforeEach(() => {
	vi.clearAllMocks();
});

async function loadHelper() {
	return import('../multichannel-session.svelte');
}

describe('multichannel audio session helper', () => {
	it('prepares the shared multichannel engine before playback', async () => {
		const { prepareMultichannelAudioSession } = await loadHelper();

		await prepareMultichannelAudioSession();

		expect(mocks.initialize).toHaveBeenCalledTimes(1);
		expect(mocks.stopAll).toHaveBeenCalledTimes(1);
	});

	it('stops the shared multichannel engine', async () => {
		const { stopMultichannelAudioSession } = await loadHelper();

		stopMultichannelAudioSession();

		expect(mocks.stopAll).toHaveBeenCalledTimes(1);
	});
});
