// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Bridge Health Types

export type BridgeStatus = 'healthy' | 'degraded' | 'critical' | 'offline';

export interface BridgeDeviceRecord {
	device_id: string;
	type?: string;
	connected?: boolean;
	battery_pct?: number | null;
	rssi?: number | null;
	last_seen?: number | null;
}

export interface BridgeHealthAssessment {
	device_id: string;
	type?: string;
	status: BridgeStatus;
	score: number; // 0–100
	connected: boolean;
	batteryPct?: number | null;
	rssi?: number | null;
	ageMinutes?: number;
	warnings: string[];
}

export interface BridgeHealthDigest {
	total: number;
	healthy: number;
	degraded: number;
	critical: number;
	offline: number;
	avgScore: number;
	worst?: BridgeHealthAssessment;
	byType: Array<{
		type: string;
		total: number;
		connected: number;
		avgScore: number;
	}>;
}

/**
 * Thresholds for the composite health score. Tuned against the
 * fluctara-bridge telemetry feed: a freshly-paired consumer headset
 * should score ≥85, a healthy clinical-grade bridge stays ≥75.
 */
export const HEALTH_THRESHOLDS = {
	healthy: 75,
	degraded: 50
} as const;

export const SCORE_WEIGHTS = {
	connection: 40,
	battery: 20,
	rssi: 20,
	recency: 20
} as const;

/**
 * Stale-bridge cutoff: if `last_seen` is older than this, the bridge
 * contributes zero recency points and earns a stale-feed warning.
 */
export const STALE_MINUTES = 5;
