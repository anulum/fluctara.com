// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Devices Runtime Lease Tests

import { beforeEach, describe, expect, it, vi } from 'vitest';

const addToast = vi.fn();
const captureSnapshot = vi.fn(() => ({
	t_s: 0,
	evs_score: null,
	evs_verified: false,
	phase_name: null,
	target_hz: null,
	carrier_hz: null,
	intensity: null,
	hrv_rmssd: null,
	hrv_coherence: null,
	heart_rate: null,
	eeg_delta: null,
	eeg_theta: null,
	eeg_alpha: null,
	eeg_beta: null,
	eeg_gamma: null,
	extra: {}
}));

class MockWsChannel {
	connected = false;
	onmessageHandler: ((msg: unknown) => void) | null = null;
	constructor(public url: string) {}
	onmessage(handler: (msg: unknown) => void) {
		this.onmessageHandler = handler;
	}
	connect() {
		this.connected = true;
	}
	close() {
		this.connected = false;
	}
	send() {}
}

beforeEach(() => {
	vi.resetModules();
	addToast.mockReset();
	captureSnapshot.mockClear();
});

async function loadModule() {
	vi.doMock('$lib/api/endpoints', () => ({
		devicesApi: {
			catalog: vi.fn().mockResolvedValue([]),
			status: vi.fn().mockResolvedValue([]),
			data: vi.fn().mockResolvedValue({})
		},
		devicesCompatApi: {
			bleScan: vi.fn(),
			connectDiscovered: vi.fn(),
			eegConnect: vi.fn(),
			bleConnect: vi.fn(),
			disconnectAll: vi.fn(),
			startDeviceStream: vi.fn(),
			stopDeviceStream: vi.fn(),
			startStream: vi.fn(),
			stopStream: vi.fn(),
			calibrate: vi.fn()
		}
	}));
	vi.doMock('$lib/api/ws', () => ({ WsChannel: MockWsChannel }));
	vi.doMock('$lib/stores/toast.svelte', () => ({ addToast }));
	vi.doMock('$lib/stores/session.svelte', () => ({
		session: {
			heartRate: null,
			hrvRmssd: null,
			hrvCoherence: null,
			eegBands: null,
			captureSnapshot
		}
	}));
	return import('../devices-runtime.svelte');
}

describe('devicesRuntime', () => {
	it('keeps the shared device stream alive until all leases release', async () => {
		const { devicesRuntime } = await loadModule();

		devicesRuntime.connectStream();
		devicesRuntime.connectStream();
		expect(devicesRuntime.wsConnected).toBe(true);

		devicesRuntime.disconnectStream();
		expect(devicesRuntime.wsConnected).toBe(true);

		devicesRuntime.disconnectStream();
		expect(devicesRuntime.wsConnected).toBe(false);
	});

	it('captures the current session snapshot through the shared helper', async () => {
		const { devicesRuntime } = await loadModule();

		const snapshot = devicesRuntime.captureCurrentSnapshot();

		expect(captureSnapshot).toHaveBeenCalledTimes(1);
		expect(addToast).toHaveBeenCalledWith('Current live snapshot captured', 'success');
		expect(snapshot).toMatchObject({ t_s: 0, evs_verified: false });
	});
});
