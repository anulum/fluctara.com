// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Player live telemetry helpers

export type PlayerTelemetrySource = {
	heartRate?: number | null;
	hrvRmssd?: number | null;
	hrvCoherence?: number | null;
};

function finiteOr(value: unknown): number | null {
	return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

export function selectLivePlayerTelemetry(
	devices: PlayerTelemetrySource,
	session: PlayerTelemetrySource
): {
	heartRate: number | null;
	hrvRmssd: number | null;
	hrvCoherence: number | null;
} {
	return {
		heartRate: finiteOr(devices.heartRate) ?? finiteOr(session.heartRate),
		hrvRmssd: finiteOr(devices.hrvRmssd) ?? finiteOr(session.hrvRmssd),
		hrvCoherence: finiteOr(devices.hrvCoherence) ?? finiteOr(session.hrvCoherence)
	};
}
