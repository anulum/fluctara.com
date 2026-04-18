// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Alert Triage (pure)
//
// Classifies a heterogeneous alert stream (device runtime + space
// weather + biometrics) into a unified severity + priority view so the
// /app/alerts surface can rank, group, and rate-limit without a server
// round-trip.

import type {
	AlertDigest,
	AlertRecord,
	AlertSeverity,
	AlertSourceCount,
	TriagedAlert
} from './types';
import { PRIORITY_DECAY_MINUTES, SEVERITY_WEIGHT } from './types';

const CRITICAL_KEYWORDS = [
	'critical',
	'severe',
	'fatal',
	'emergency',
	'danger',
	'red alert',
	'arrhythmia',
	'disconnected',
	'failed',
	'offline'
];

const WARN_KEYWORDS = [
	'warn',
	'warning',
	'elevated',
	'low battery',
	'weak',
	'degraded',
	'unstable',
	'dropped',
	'caution',
	'advisory'
];

function classify(alert: AlertRecord): AlertSeverity {
	if (alert.severity === 'critical' || alert.severity === 'warn' || alert.severity === 'info') {
		return alert.severity;
	}
	const text = `${alert.message ?? ''} ${alert.source ?? ''}`.toLowerCase();
	if (CRITICAL_KEYWORDS.some((k) => text.includes(k))) return 'critical';
	if (WARN_KEYWORDS.some((k) => text.includes(k))) return 'warn';
	return 'info';
}

function ageMinutesOf(timestamp: string | undefined, now: number): number | undefined {
	if (!timestamp) return undefined;
	const t = Date.parse(timestamp);
	if (!Number.isFinite(t)) return undefined;
	return Math.max(0, (now - t) / 60_000);
}

/**
 * Priority score combines severity weight, exponential recency decay,
 * and an acknowledgement discount so dismissed items fall down the
 * list without disappearing from the digest.
 */
function priority(severity: AlertSeverity, ageMinutes: number | undefined, acknowledged: boolean): number {
	const base = SEVERITY_WEIGHT[severity];
	const decay = ageMinutes === undefined
		? 1
		: Math.pow(0.5, ageMinutes / PRIORITY_DECAY_MINUTES);
	const ackFactor = acknowledged ? 0.3 : 1;
	return Math.min(100, Math.max(0, base * decay * ackFactor));
}

/**
 * Normalise + classify + score each alert. Output sorted descending by
 * `priorityScore` so the first element is the most urgent thing the
 * user should look at right now.
 */
export function triageAlerts(
	alerts: ReadonlyArray<AlertRecord>,
	now: number = Date.now()
): TriagedAlert[] {
	const triaged: TriagedAlert[] = alerts.map((a) => {
		const severity = classify(a);
		const ageMinutes = ageMinutesOf(a.timestamp, now);
		const acknowledged = Boolean(a.acknowledged);
		return {
			id: a.id,
			message: a.message,
			source: a.source,
			severity,
			timestamp: a.timestamp,
			acknowledged,
			ageMinutes,
			priorityScore: priority(severity, ageMinutes, acknowledged),
			payload: a.payload
		};
	});
	triaged.sort((a, b) => b.priorityScore - a.priorityScore);
	return triaged;
}

/**
 * Collapse triaged alerts into a single digest snapshot: severity
 * histogram, per-source counts (critical subtotal included), rate in
 * events/hour over the window, and the most-recent alert pointer.
 */
export function summariseAlerts(
	alerts: ReadonlyArray<AlertRecord>,
	windowMinutes: number = 60,
	now: number = Date.now()
): AlertDigest {
	const triaged = triageAlerts(alerts, now);
	const bySeverity: Record<AlertSeverity, number> = { info: 0, warn: 0, critical: 0 };
	const sourceMap = new Map<string, { count: number; criticalCount: number }>();
	let unacknowledged = 0;
	let criticalInWindow = 0;
	let mostRecent: TriagedAlert | undefined;
	let inWindowTotal = 0;

	for (const alert of triaged) {
		bySeverity[alert.severity] += 1;
		if (!alert.acknowledged) unacknowledged += 1;
		const bucket = sourceMap.get(alert.source) ?? { count: 0, criticalCount: 0 };
		bucket.count += 1;
		if (alert.severity === 'critical') bucket.criticalCount += 1;
		sourceMap.set(alert.source, bucket);
		if (alert.ageMinutes !== undefined && alert.ageMinutes <= windowMinutes) {
			inWindowTotal += 1;
			if (alert.severity === 'critical') criticalInWindow += 1;
		}
		if (
			alert.timestamp &&
			(!mostRecent || !mostRecent.timestamp || (alert.ageMinutes ?? Infinity) < (mostRecent.ageMinutes ?? Infinity))
		) {
			mostRecent = alert;
		}
	}

	const bySource: AlertSourceCount[] = Array.from(sourceMap.entries())
		.map(([source, v]) => ({ source, count: v.count, criticalCount: v.criticalCount }))
		.sort((a, b) => b.count - a.count || b.criticalCount - a.criticalCount);

	const ratePerHour = windowMinutes > 0 ? (inWindowTotal * 60) / windowMinutes : 0;

	return {
		total: triaged.length,
		bySeverity,
		bySource,
		unacknowledged,
		windowMinutes,
		ratePerHour,
		criticalInWindow,
		mostRecent
	};
}

/**
 * Coerce a heterogeneous raw alert (device runtime record, space
 * weather hit, server envelope) into the triage input shape. Unknown
 * fields fall through into `payload` so the UI can still render them.
 */
export function normaliseAlertRecord(raw: Record<string, unknown>): AlertRecord | null {
	const id = typeof raw.id === 'string' ? raw.id : typeof raw.alert_id === 'string' ? raw.alert_id : null;
	if (!id) return null;
	const message = String(raw.message ?? raw.title ?? raw.label ?? id);
	const source = String(raw.source ?? raw.category ?? raw.channel ?? 'device');
	const rawSeverity = (raw.severity ?? raw.level) as string | undefined;
	const severity: AlertSeverity | undefined =
		rawSeverity === 'critical' || rawSeverity === 'warn' || rawSeverity === 'info'
			? rawSeverity
			: undefined;
	const timestamp = typeof raw.timestamp === 'string'
		? raw.timestamp
		: typeof raw.created_at === 'string'
			? raw.created_at
			: undefined;
	const acknowledged = raw.acknowledged === true || raw.dismissed === true;
	return { id, message, source, severity, timestamp, acknowledged, payload: raw };
}
