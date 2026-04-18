// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Bridge Ops Tests

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

async function load() {
	const mod = await import('../bridge-ops');
	return mod;
}

describe('addStreamingId / removeStreamingId / connectedDeviceIds', () => {
	it('adds a new id and dedupes repeats', async () => {
		const { addStreamingId } = await load();
		expect(addStreamingId([], 'd1')).toEqual(['d1']);
		expect(addStreamingId(['d1'], 'd1')).toEqual(['d1']);
		expect(addStreamingId(['d1', 'd2'], 'd3')).toEqual(['d1', 'd2', 'd3']);
	});

	it('remove drops by id without mutating input', async () => {
		const { removeStreamingId } = await load();
		const input = ['a', 'b', 'c'];
		expect(removeStreamingId(input, 'b')).toEqual(['a', 'c']);
		expect(input).toEqual(['a', 'b', 'c']);
	});

	it('remove on an empty / missing id is a no-op', async () => {
		const { removeStreamingId } = await load();
		expect(removeStreamingId([], 'x')).toEqual([]);
		expect(removeStreamingId(['a'], 'x')).toEqual(['a']);
	});

	it('connectedDeviceIds projects the connected subset', async () => {
		const { connectedDeviceIds } = await load();
		const devices = [
			{ device_id: 'a', connected: true },
			{ device_id: 'b', connected: false },
			{ device_id: 'c', connected: true }
		];
		expect(connectedDeviceIds(devices)).toEqual(['a', 'c']);
	});
});

describe('disconnectBridgeDeviceByKind', () => {
	beforeEach(async () => {
		(await import('vitest')).vi.resetModules();
	});

	afterEach(() => {
		vi.restoreAllMocks();
	});

	it('dispatches eeg-kind to devicesCompatApi.eegDisconnect', async () => {
		const eegDisconnect = vi.fn().mockResolvedValue(undefined);
		const bleDisconnect = vi.fn().mockResolvedValue(undefined);
		const disconnectDiscovered = vi.fn().mockResolvedValue(undefined);
		vi.doMock('$lib/api/endpoints', () => ({
			devicesCompatApi: { eegDisconnect, bleDisconnect, disconnectDiscovered }
		}));
		const { disconnectBridgeDeviceByKind } = await import('../bridge-ops');
		await disconnectBridgeDeviceByKind('d1', 'eeg');
		expect(eegDisconnect).toHaveBeenCalledWith('d1');
		expect(bleDisconnect).not.toHaveBeenCalled();
		expect(disconnectDiscovered).not.toHaveBeenCalled();
	});

	it('dispatches ble-kind to devicesCompatApi.bleDisconnect', async () => {
		const eegDisconnect = vi.fn().mockResolvedValue(undefined);
		const bleDisconnect = vi.fn().mockResolvedValue(undefined);
		const disconnectDiscovered = vi.fn().mockResolvedValue(undefined);
		vi.doMock('$lib/api/endpoints', () => ({
			devicesCompatApi: { eegDisconnect, bleDisconnect, disconnectDiscovered }
		}));
		const { disconnectBridgeDeviceByKind } = await import('../bridge-ops');
		await disconnectBridgeDeviceByKind('d2', 'ble');
		expect(bleDisconnect).toHaveBeenCalledWith('d2');
	});

	it('dispatches generic-kind to devicesCompatApi.disconnectDiscovered', async () => {
		const eegDisconnect = vi.fn().mockResolvedValue(undefined);
		const bleDisconnect = vi.fn().mockResolvedValue(undefined);
		const disconnectDiscovered = vi.fn().mockResolvedValue(undefined);
		vi.doMock('$lib/api/endpoints', () => ({
			devicesCompatApi: { eegDisconnect, bleDisconnect, disconnectDiscovered }
		}));
		const { disconnectBridgeDeviceByKind } = await import('../bridge-ops');
		await disconnectBridgeDeviceByKind('d3', 'generic');
		expect(disconnectDiscovered).toHaveBeenCalledWith('d3');
	});
});

describe('scanAllSources', () => {
	beforeEach(async () => {
		(await import('vitest')).vi.resetModules();
	});

	afterEach(() => {
		vi.restoreAllMocks();
	});

	it('returns both arrays when both endpoints succeed', async () => {
		vi.doMock('$lib/api/endpoints', () => ({
			devicesCompatApi: {
				scan: vi.fn().mockResolvedValue([{ id: 'a' }]),
				bleScan: vi.fn().mockResolvedValue([{ id: 'b' }])
			}
		}));
		const { scanAllSources } = await import('../bridge-ops');
		const out = await scanAllSources();
		expect(out.discovered).toEqual([{ id: 'a' }]);
		expect(out.ble).toEqual([{ id: 'b' }]);
	});

	it('returns null on individual endpoint failure', async () => {
		vi.doMock('$lib/api/endpoints', () => ({
			devicesCompatApi: {
				scan: vi.fn().mockRejectedValue(new Error('offline')),
				bleScan: vi.fn().mockResolvedValue([{ id: 'b' }])
			}
		}));
		const { scanAllSources } = await import('../bridge-ops');
		const out = await scanAllSources();
		expect(out.discovered).toBeNull();
		expect(out.ble).toEqual([{ id: 'b' }]);
	});
});
