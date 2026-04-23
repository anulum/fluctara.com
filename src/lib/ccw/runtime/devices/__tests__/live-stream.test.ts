// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Shared devices live stream helper tests

import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
	bootstrap: vi.fn().mockResolvedValue(undefined),
	connectStream: vi.fn(),
	disconnectStream: vi.fn()
}));

vi.mock('../devices-runtime.svelte', () => ({
	devicesRuntime: {
		bootstrap: mocks.bootstrap,
		connectStream: mocks.connectStream,
		disconnectStream: mocks.disconnectStream
	}
}));

beforeEach(() => {
	vi.clearAllMocks();
});

async function loadHelper() {
	return import('../live-stream.svelte');
}

describe('attachDevicesLiveStream', () => {
	it('boots once and releases the shared stream lease once', async () => {
		const { attachDevicesLiveStream } = await loadHelper();

		const release = await attachDevicesLiveStream();

		expect(mocks.bootstrap).toHaveBeenCalledTimes(1);
		expect(mocks.connectStream).toHaveBeenCalledTimes(1);

		release();
		release();

		expect(mocks.disconnectStream).toHaveBeenCalledTimes(1);
	});
});
