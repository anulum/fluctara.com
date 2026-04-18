// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — CCW Devices Metric Snapshot (pure)
//
// Reduce a raw biometric payload (from the devices WebSocket or
// aggregated REST endpoints) into a patch describing which fields
// should change on the live-metrics reactive state and which numeric
// history tracks should grow by one sample. The facade consumes the
// patch and performs the reactive writes.

import { normaliseEegBands, toNumber } from './normalisers';
import type { LiveDeviceMetrics } from './types';

export interface MetricPatch {
	next: LiveDeviceMetrics;
	hrPush: number | null;
	hrvPush: number | null;
	eegPush: number[] | null;
	changed: boolean;
}

/**
 * Apply a raw biometric snapshot against the current metrics state and
 * return the fields that must change. `hint` identifies the WebSocket
 * message type so single-field payloads like `{ value: 72 }` can be
 * routed to the right metric when the payload carries no explicit
 * field name.
 */
export function applyMetricSnapshot(
	current: LiveDeviceMetrics,
	data: Record<string, unknown>,
	hint?: string
): MetricPatch {
	const next: LiveDeviceMetrics = { ...current };
	let changed = false;
	let hrPush: number | null = null;
	let hrvPush: number | null = null;
	let eegPush: number[] | null = null;

	const nextHeartRate = toNumber(
		data.heart_rate ??
			data.bpm ??
			(hint === 'hr_data' || hint === 'heart_rate' || hint === 'hr_update' ? data.value : undefined)
	);
	if (nextHeartRate != null) {
		next.heartRate = nextHeartRate;
		hrPush = nextHeartRate;
		changed = true;
	}

	const nextHrvRmssd = toNumber(
		data.hrv_rmssd ??
			data.rmssd ??
			(hint === 'hrv' || hint === 'hrv_update' ? data.value : undefined)
	);
	if (nextHrvRmssd != null) {
		next.hrvRmssd = nextHrvRmssd;
		hrvPush = nextHrvRmssd;
		changed = true;
	}

	const nextHrvSdnn = toNumber(data.hrv_sdnn ?? data.sdnn);
	if (nextHrvSdnn != null) {
		next.hrvSdnn = nextHrvSdnn;
		changed = true;
	}

	const nextHrvLfHf = toNumber(data.hrv_lf_hf ?? data.lf_hf_ratio);
	if (nextHrvLfHf != null) {
		next.hrvLfHf = nextHrvLfHf;
		changed = true;
	}

	const nextHrvCoherence = toNumber(data.hrv_coherence ?? data.coherence);
	if (nextHrvCoherence != null) {
		next.hrvCoherence = nextHrvCoherence;
		changed = true;
	}

	const nextSpo2 = toNumber(
		data.spo2 ?? (hint === 'spo2' || hint === 'spo2_update' ? data.value : undefined)
	);
	if (nextSpo2 != null) {
		next.spo2 = nextSpo2;
		changed = true;
	}

	const nextTemperature = toNumber(
		data.temperature ??
			data.celsius ??
			(hint === 'temperature' || hint === 'temperature_update' ? data.value : undefined)
	);
	if (nextTemperature != null) {
		next.temperature = nextTemperature;
		changed = true;
	}

	const nextEda = toNumber(
		data.eda ?? (hint === 'eda' || hint === 'eda_update' ? data.value : undefined)
	);
	if (nextEda != null) {
		next.eda = nextEda;
		changed = true;
	}

	const nextGlucose = toNumber(
		data.glucose ??
			data.mg_dl ??
			(hint === 'glucose' || hint === 'glucose_update' ? data.value : undefined)
	);
	if (nextGlucose != null) {
		next.glucose = nextGlucose;
		changed = true;
	}

	const nextEegBands = normaliseEegBands(
		data.eeg_bands ??
			data.powers ??
			(hint === 'eeg_bands' || hint === 'band_powers' || hint === 'eeg_data' ? data : null)
	);
	if (nextEegBands) {
		next.eegBands = nextEegBands;
		eegPush = [
			nextEegBands.delta,
			nextEegBands.theta,
			nextEegBands.alpha,
			nextEegBands.beta,
			nextEegBands.gamma
		];
		changed = true;
	}

	return { next, hrPush, hrvPush, eegPush, changed };
}

/**
 * Serialise a `LiveDeviceMetrics` back into the raw-payload shape used
 * by the REST endpoints. Returns `null` when no field is set.
 */
export function metricsToPayload(metrics: LiveDeviceMetrics): Record<string, unknown> | null {
	const data: Record<string, unknown> = {};
	if (metrics.heartRate != null) data.heart_rate = metrics.heartRate;
	if (metrics.hrvRmssd != null) data.hrv_rmssd = metrics.hrvRmssd;
	if (metrics.hrvSdnn != null) data.hrv_sdnn = metrics.hrvSdnn;
	if (metrics.hrvLfHf != null) data.hrv_lf_hf = metrics.hrvLfHf;
	if (metrics.hrvCoherence != null) data.hrv_coherence = metrics.hrvCoherence;
	if (metrics.spo2 != null) data.spo2 = metrics.spo2;
	if (metrics.temperature != null) data.temperature = metrics.temperature;
	if (metrics.eda != null) data.eda = metrics.eda;
	if (metrics.glucose != null) data.glucose = metrics.glucose;
	if (metrics.eegBands) data.eeg_bands = metrics.eegBands;
	if (metrics.updatedAt != null) data.updated = metrics.updatedAt;
	return Object.keys(data).length > 0 ? data : null;
}
