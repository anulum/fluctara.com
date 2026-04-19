// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — CCW Devices Runtime Types

export interface DeviceAlert {
	id: string;
	severity: string;
	message: string;
	time: string;
}

export interface EEGBands {
	delta: number;
	theta: number;
	alpha: number;
	beta: number;
	gamma: number;
}

export interface LiveDeviceMetrics {
	heartRate: number | null;
	hrvRmssd: number | null;
	hrvSdnn: number | null;
	hrvLfHf: number | null;
	hrvCoherence: number | null;
	spo2: number | null;
	temperature: number | null;
	eda: number | null;
	glucose: number | null;
	eegBands: EEGBands | null;
	updatedAt: number | null;
}

export interface BridgeDevice {
	device_id: string;
	type: string;
	model: string;
	connected: boolean;
	connected_at: number | null;
	battery_pct: number | null;
	rssi: number | null;
	port?: string;
	address?: string;
}

export interface BridgeHealth {
	device_id: string;
	battery_pct: number | null;
	rssi: number | null;
	connected: boolean;
	last_seen: number | null;
}

export const MAX_HISTORY = 60;
export const EEG_TRACE_MAX = 40;

export const defaultMetrics: LiveDeviceMetrics = {
	heartRate: null,
	hrvRmssd: null,
	hrvSdnn: null,
	hrvLfHf: null,
	hrvCoherence: null,
	spo2: null,
	temperature: null,
	eda: null,
	glucose: null,
	eegBands: null,
	updatedAt: null
};
