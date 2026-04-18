// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — CCW Bridge Device Operations
//
// Thin wrappers over `devicesCompatApi` that encode the connect /
// disconnect / streaming lifecycle for bridge-attached devices.
// Callers pass a `refresh` callback so the facade can fold the
// post-op state into its reactive store.

import { devicesCompatApi } from '$lib/api/endpoints';

export type BridgeConnectKind = 'eeg' | 'ble' | 'generic';

/** Dispatch a disconnect against the right bridge API for `kind`. */
export async function disconnectBridgeDeviceByKind(
	deviceId: string,
	kind: BridgeConnectKind
): Promise<void> {
	if (kind === 'eeg') {
		await devicesCompatApi.eegDisconnect(deviceId);
		return;
	}
	if (kind === 'ble') {
		await devicesCompatApi.bleDisconnect(deviceId);
		return;
	}
	await devicesCompatApi.disconnectDiscovered(deviceId);
}

/** Union of discovery endpoints. Returns the raw arrays for the facade to fold. */
export async function scanAllSources(): Promise<{
	discovered: Record<string, unknown>[] | null;
	ble: Record<string, unknown>[] | null;
}> {
	const results = await Promise.allSettled([
		devicesCompatApi.scan(),
		devicesCompatApi.bleScan()
	]);
	return {
		discovered: results[0].status === 'fulfilled' ? results[0].value : null,
		ble: results[1].status === 'fulfilled' ? results[1].value : null
	};
}

/** Append `deviceId` to an existing streaming list, deduping. */
export function addStreamingId(current: ReadonlyArray<string>, deviceId: string): string[] {
	return Array.from(new Set([...current, deviceId]));
}

/** Remove `deviceId` from the streaming list. */
export function removeStreamingId(current: ReadonlyArray<string>, deviceId: string): string[] {
	return current.filter((id) => id !== deviceId);
}

/** Return every connected device id — the set `startAllStreams` targets. */
export function connectedDeviceIds(
	devices: ReadonlyArray<{ device_id: string; connected: boolean }>
): string[] {
	return devices.filter((d) => d.connected).map((d) => d.device_id);
}
