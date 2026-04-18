// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — CCW Bridge State Refresh
//
// Fan out the twelve `devicesCompatApi` GET calls that a single
// bridge-state refresh requires, then fold the fulfilled results
// into the facade via the `sinks` callback object. Failures on any
// individual endpoint are absorbed (best-effort refresh).

import { devicesCompatApi } from '$lib/api/endpoints';
import { normaliseBridgeDevice, normaliseBridgeHealth } from './normalisers';
import type { BridgeDevice, BridgeHealth } from './types';

export interface BridgeRefreshSinks {
	setDevices(next: BridgeDevice[]): void;
	setDashboard(next: Record<string, unknown>): void;
	setHealth(next: BridgeHealth[]): void;
	setStatus(next: Record<string, unknown>): void;
	setAvailable(next: Record<string, unknown>): void;
	setSupportedEeg(next: Record<string, unknown>[]): void;
	setLibraries(next: Record<string, unknown>): void;
	setSerialPorts(next: Record<string, unknown>[]): void;
	ingestTelemetry(payload: Record<string, unknown>): void;
	reconcile(): void;
}

export async function refreshBridgeState(sinks: BridgeRefreshSinks): Promise<void> {
	const results = await Promise.allSettled([
		devicesCompatApi.list(),
		devicesCompatApi.dashboard(),
		devicesCompatApi.allHealth(),
		devicesCompatApi.status(),
		devicesCompatApi.available(),
		devicesCompatApi.eegSupported(),
		devicesCompatApi.librariesStatus(),
		devicesCompatApi.serialPorts(),
		devicesCompatApi.aggregatedData(),
		devicesCompatApi.currentData(),
		devicesCompatApi.hrvData(),
		devicesCompatApi.heartRateData()
	]);

	if (results[0].status === 'fulfilled') sinks.setDevices(results[0].value.map(normaliseBridgeDevice));
	if (results[1].status === 'fulfilled') sinks.setDashboard(results[1].value);
	if (results[2].status === 'fulfilled') sinks.setHealth(results[2].value.map(normaliseBridgeHealth));
	if (results[3].status === 'fulfilled') sinks.setStatus(results[3].value);
	if (results[4].status === 'fulfilled') sinks.setAvailable(results[4].value);
	if (results[5].status === 'fulfilled') sinks.setSupportedEeg(results[5].value);
	if (results[6].status === 'fulfilled') sinks.setLibraries(results[6].value);
	if (results[7].status === 'fulfilled') sinks.setSerialPorts(results[7].value);

	if (results[8].status === 'fulfilled') {
		const aggregated = results[8].value.aggregated;
		if (aggregated && typeof aggregated === 'object') {
			sinks.ingestTelemetry({
				heart_rate: (aggregated as Record<string, unknown>).heart_rate_mean,
				hrv_rmssd: (aggregated as Record<string, unknown>).hrv_mean
			});
		}
	}
	if (results[9].status === 'fulfilled') {
		const samples = results[9].value.samples;
		if (samples && typeof samples === 'object') {
			sinks.ingestTelemetry({ hrv_rmssd: (samples as Record<string, unknown>).hrv_rmssd });
		}
	}
	if (results[10].status === 'fulfilled') sinks.ingestTelemetry(results[10].value);
	if (results[11].status === 'fulfilled') sinks.ingestTelemetry(results[11].value);

	sinks.reconcile();
}
