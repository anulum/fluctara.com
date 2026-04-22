// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Breath live telemetry helpers

export type LiveBreathTelemetry = {
	heartRate?: number | null;
	hrvRmssd?: number | null;
	hrvSdnn?: number | null;
};

function finiteOr(value: unknown, fallback: number): number {
	return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function clampBpm(value: number): number {
	return Math.min(180, Math.max(30, Math.round(value)));
}

function intervalSeries(baseMs: number, hrvMs: number): string {
	const spread = Math.max(8, Math.round(hrvMs * 0.6));
	return Array.from({ length: 10 }, (_, index) => {
		const swing = Math.round(spread * (0.35 + index * 0.06));
		const direction = index % 2 === 0 ? -1 : 1;
		return Math.max(300, Math.round(baseMs + direction * swing));
	}).join(', ');
}

export function buildLiveBreathTelemetry(source: LiveBreathTelemetry): {
	heartRate: string;
	rrIntervals: string;
} {
	const heartRate = clampBpm(finiteOr(source.heartRate, 66));
	const hrvRmssd = Math.max(12, Math.round(finiteOr(source.hrvRmssd, 42)));
	const hrvSdnn = Math.max(hrvRmssd, Math.round(finiteOr(source.hrvSdnn, 50)));
	const baseMs = Math.round(60000 / heartRate);
	const variability = Math.round((hrvRmssd + hrvSdnn) / 2);

	return {
		heartRate: String(heartRate),
		rrIntervals: intervalSeries(baseMs, variability)
	};
}
