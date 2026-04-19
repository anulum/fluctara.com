// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Bridge Health (pure)
//
// Assesses and aggregates per-bridge runtime health. Used by
// /app/hardware to turn a flat device + health + alert feed into a
// ranked "what's wrong right now" view.

import type {
	BridgeDeviceRecord,
	BridgeHealthAssessment,
	BridgeHealthDigest,
	BridgeStatus
} from './types';
import { HEALTH_THRESHOLDS, SCORE_WEIGHTS, STALE_MINUTES } from './types';

function classify(score: number, connected: boolean): BridgeStatus {
	if (!connected) return 'offline';
	if (score >= HEALTH_THRESHOLDS.healthy) return 'healthy';
	if (score >= HEALTH_THRESHOLDS.degraded) return 'degraded';
	return 'critical';
}

function batteryScore(pct: number | null | undefined): { score: number; warning?: string } {
	if (typeof pct !== 'number' || !Number.isFinite(pct)) return { score: 0 };
	const clamped = Math.max(0, Math.min(100, pct));
	if (clamped <= 5) return { score: 0, warning: `battery critical (${clamped.toFixed(0)}%)` };
	if (clamped <= 20) {
		return { score: SCORE_WEIGHTS.battery * 0.5, warning: `battery low (${clamped.toFixed(0)}%)` };
	}
	return {
		score: SCORE_WEIGHTS.battery * Math.min(1, (clamped - 20) / 60 + 0.5)
	};
}

function rssiScore(rssi: number | null | undefined): { score: number; warning?: string } {
	if (typeof rssi !== 'number' || !Number.isFinite(rssi)) return { score: 0 };
	// Typical BLE RSSI: -30 excellent, -70 usable, -90 barely present.
	if (rssi >= -60) return { score: SCORE_WEIGHTS.rssi };
	if (rssi >= -80) return { score: SCORE_WEIGHTS.rssi * ((rssi + 80) / 20) };
	return { score: 0, warning: `weak signal (${rssi.toFixed(0)} dBm)` };
}

function recencyScore(lastSeen: number | null | undefined, now: number): {
	score: number;
	ageMinutes?: number;
	warning?: string;
} {
	if (typeof lastSeen !== 'number' || !Number.isFinite(lastSeen)) return { score: 0 };
	const ageMinutes = Math.max(0, (now - lastSeen) / 60_000);
	if (ageMinutes > STALE_MINUTES) {
		return { score: 0, ageMinutes, warning: `stale feed (${ageMinutes.toFixed(0)} min old)` };
	}
	return {
		score: SCORE_WEIGHTS.recency * (1 - ageMinutes / STALE_MINUTES),
		ageMinutes
	};
}

/**
 * Score a single bridge. `now` is injectable for deterministic tests;
 * production callers leave it defaulting to Date.now().
 */
export function assessBridge(
	record: BridgeDeviceRecord,
	now: number = Date.now()
): BridgeHealthAssessment {
	const connected = record.connected === true;
	const warnings: string[] = [];
	let score = connected ? SCORE_WEIGHTS.connection : 0;
	if (!connected) warnings.push('disconnected');

	const battery = batteryScore(record.battery_pct);
	score += battery.score;
	if (battery.warning) warnings.push(battery.warning);

	const rssi = rssiScore(record.rssi);
	score += rssi.score;
	if (rssi.warning) warnings.push(rssi.warning);

	const recency = recencyScore(record.last_seen, now);
	score += recency.score;
	if (recency.warning) warnings.push(recency.warning);

	const clampedScore = Math.max(0, Math.min(100, score));

	return {
		device_id: record.device_id,
		type: record.type,
		status: classify(clampedScore, connected),
		score: clampedScore,
		connected,
		batteryPct: record.battery_pct ?? null,
		rssi: record.rssi ?? null,
		ageMinutes: recency.ageMinutes,
		warnings
	};
}

/**
 * Fold a bridge fleet into a digest: status counts, average score,
 * the worst device (by score, unconnected first), and a per-type
 * breakdown sorted by size.
 */
export function summariseBridgeHealth(
	records: ReadonlyArray<BridgeDeviceRecord>,
	now: number = Date.now()
): BridgeHealthDigest {
	const assessments = records.map((r) => assessBridge(r, now));
	let healthy = 0;
	let degraded = 0;
	let critical = 0;
	let offline = 0;
	let totalScore = 0;
	let worst: BridgeHealthAssessment | undefined;
	const typeMap = new Map<
		string,
		{ total: number; connected: number; totalScore: number }
	>();

	for (const a of assessments) {
		if (a.status === 'healthy') healthy += 1;
		else if (a.status === 'degraded') degraded += 1;
		else if (a.status === 'critical') critical += 1;
		else offline += 1;
		totalScore += a.score;

		if (!worst || a.score < worst.score) worst = a;

		const typeKey = a.type ?? 'unknown';
		const bucket = typeMap.get(typeKey) ?? { total: 0, connected: 0, totalScore: 0 };
		bucket.total += 1;
		if (a.connected) bucket.connected += 1;
		bucket.totalScore += a.score;
		typeMap.set(typeKey, bucket);
	}

	const byType = Array.from(typeMap.entries())
		.map(([type, v]) => ({
			type,
			total: v.total,
			connected: v.connected,
			avgScore: v.total > 0 ? v.totalScore / v.total : 0
		}))
		.sort((a, b) => b.total - a.total || a.type.localeCompare(b.type));

	return {
		total: assessments.length,
		healthy,
		degraded,
		critical,
		offline,
		avgScore: assessments.length > 0 ? totalScore / assessments.length : 0,
		worst,
		byType
	};
}
