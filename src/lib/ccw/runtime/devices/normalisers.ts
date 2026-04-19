// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — CCW Devices Normalisers (pure)

import type { BridgeDevice, BridgeHealth, EEGBands } from './types';

export function toNumber(value: unknown): number | null {
	return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

export function toStringValue(value: unknown): string | null {
	return typeof value === 'string' && value.length > 0 ? value : null;
}

export function pushBounded(history: number[], next: number, max: number): number[] {
	return [...history.slice(-(max - 1)), next];
}

export function pushBoundedTrace(history: number[][], next: number[], max: number): number[][] {
	return [...history.slice(-(max - 1)), next];
}

export function normaliseEegBands(value: unknown): EEGBands | null {
	if (!value || typeof value !== 'object') return null;

	const source = value as Record<string, unknown>;
	const next: EEGBands = { delta: 0, theta: 0, alpha: 0, beta: 0, gamma: 0 };
	let hasValue = false;

	for (const key of Object.keys(next) as Array<keyof EEGBands>) {
		const numeric = toNumber(source[key]);
		if (numeric != null) {
			next[key] = numeric;
			hasValue = true;
		}
	}

	return hasValue ? next : null;
}

export function normaliseBridgeDevice(value: Record<string, unknown>): BridgeDevice {
	return {
		device_id:
			toStringValue(value.device_id) ?? `bridge-${Math.random().toString(36).slice(2, 10)}`,
		type: toStringValue(value.type) ?? 'generic',
		model: toStringValue(value.model) ?? toStringValue(value.name) ?? 'Unknown device',
		connected: Boolean(value.connected),
		connected_at: toNumber(value.connected_at),
		battery_pct: toNumber(value.battery_pct),
		rssi: toNumber(value.rssi),
		port: toStringValue(value.port) ?? undefined,
		address: toStringValue(value.address) ?? undefined
	};
}

export function normaliseBridgeHealth(value: Record<string, unknown>): BridgeHealth {
	return {
		device_id: toStringValue(value.device_id) ?? 'unknown',
		battery_pct: toNumber(value.battery_pct),
		rssi: toNumber(value.rssi),
		connected: Boolean(value.connected),
		last_seen: toNumber(value.last_seen)
	};
}
