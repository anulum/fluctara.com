// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Report Digest (pure)
//
// Aggregates the reporting feed (reports + schedules) so
// /app/reporting can surface completion stats, stale-report flags,
// schedule validation, and a local CSV export without waiting on
// the server.

import type {
	ClassifiedSchedule,
	ReportDigest,
	ReportRecord,
	ReportStatus,
	SchedulePeriod,
	ScheduleRecord
} from './types';
import { PERIOD_MINUTES, STALE_DAYS } from './types';

const STATUS_KEYS: ReportStatus[] = ['complete', 'pending', 'failed', 'in_progress', 'unknown'];

function ageDays(timestamp: string | undefined, now: number): number | undefined {
	if (!timestamp) return undefined;
	const t = Date.parse(timestamp);
	if (!Number.isFinite(t)) return undefined;
	return Math.max(0, (now - t) / (1000 * 60 * 60 * 24));
}

function normaliseStatus(raw: unknown): ReportStatus {
	if (typeof raw !== 'string') return 'unknown';
	const key = raw.toLowerCase().replace(/\s+/g, '_');
	return (STATUS_KEYS as string[]).includes(key) ? (key as ReportStatus) : 'unknown';
}

export function normaliseReport(raw: Record<string, unknown>): ReportRecord | null {
	const id =
		typeof raw.id === 'string'
			? raw.id
			: typeof raw.report_id === 'string'
				? raw.report_id
				: null;
	if (!id) return null;
	const type = typeof raw.type === 'string'
		? raw.type
		: typeof raw.name === 'string'
			? raw.name
			: 'unknown';
	return {
		id,
		type,
		status: normaliseStatus(raw.status),
		createdAt: typeof raw.created_at === 'string' ? raw.created_at : typeof raw.createdAt === 'string' ? raw.createdAt : undefined,
		completedAt: typeof raw.completed_at === 'string' ? raw.completed_at : typeof raw.completedAt === 'string' ? raw.completedAt : undefined
	};
}

/**
 * Fold a report list into a digest: status histogram, per-type
 * breakdown with completion subtotal, stale count (non-complete
 * reports older than STALE_DAYS), average age in days, and the
 * most-recent / oldest pointers.
 */
export function summariseReports(
	reports: ReadonlyArray<ReportRecord>,
	now: number = Date.now()
): ReportDigest {
	const byStatus: Record<ReportStatus, number> = {
		complete: 0,
		pending: 0,
		failed: 0,
		in_progress: 0,
		unknown: 0
	};
	const typeMap = new Map<string, { count: number; completeCount: number }>();
	let staleCount = 0;
	let ageSum = 0;
	let ageN = 0;
	let mostRecent: ReportRecord | undefined;
	let oldest: ReportRecord | undefined;
	let mostRecentAge = Infinity;
	let oldestAge = -Infinity;

	for (const report of reports) {
		byStatus[report.status] += 1;
		const bucket = typeMap.get(report.type) ?? { count: 0, completeCount: 0 };
		bucket.count += 1;
		if (report.status === 'complete') bucket.completeCount += 1;
		typeMap.set(report.type, bucket);

		const age = ageDays(report.createdAt, now);
		if (age !== undefined) {
			ageSum += age;
			ageN += 1;
			if (age > STALE_DAYS && report.status !== 'complete') staleCount += 1;
			if (age < mostRecentAge) {
				mostRecentAge = age;
				mostRecent = report;
			}
			if (age > oldestAge) {
				oldestAge = age;
				oldest = report;
			}
		}
	}

	const byType = Array.from(typeMap.entries())
		.map(([type, v]) => ({ type, count: v.count, completeCount: v.completeCount }))
		.sort((a, b) => b.count - a.count || a.type.localeCompare(b.type));

	const totalWithStatus = reports.length;
	const completionRate =
		totalWithStatus > 0 ? byStatus.complete / totalWithStatus : 0;

	return {
		total: reports.length,
		byStatus,
		byType,
		completionRate,
		staleCount,
		avgAgeDays: ageN > 0 ? ageSum / ageN : 0,
		mostRecent,
		oldest
	};
}

function classifyPeriod(frequency: string | undefined): SchedulePeriod {
	if (!frequency) return 'unknown';
	const f = frequency.toLowerCase().trim();
	// Word-boundary match so "bimonthly" / "biweekly" / "hourlyish"
	// do NOT slip into the canonical periods. Only the canonical
	// adjective forms and "per X" / "every X" phrases are accepted.
	if (/\bhourly\b|\b(per|every)\s+hour\b/.test(f)) return 'hourly';
	if (/\bdaily\b|\b(per|every)\s+day\b/.test(f)) return 'daily';
	if (/\bweekly\b|\b(per|every)\s+week\b/.test(f)) return 'weekly';
	if (/\bmonthly\b|\b(per|every)\s+month\b/.test(f)) return 'monthly';
	return 'unknown';
}

/**
 * Classify a schedule by its frequency string, resolve the minutes
 * per period, and attach a warning when the active schedule has an
 * unparseable frequency.
 */
export function classifySchedule(schedule: ScheduleRecord): ClassifiedSchedule {
	const period = classifyPeriod(schedule.frequency);
	const active = schedule.active === true;
	const valid = period !== 'unknown';
	const warning = !valid && active
		? `schedule ${schedule.id}: frequency "${schedule.frequency ?? ''}" is not recognised`
		: undefined;
	return {
		id: schedule.id,
		type: schedule.type,
		period,
		periodMinutes: PERIOD_MINUTES[period],
		active,
		valid,
		warning
	};
}

/** RFC 4180 cell escape: quote if the cell contains `,`, `"`, `\n`, or `\r`; double-up inner quotes. */
function csvEscape(value: string): string {
	if (/[,"\n\r]/.test(value)) {
		return `"${value.replace(/"/g, '""')}"`;
	}
	return value;
}

const CSV_HEADER = 'id,type,status,created_at,completed_at';

/**
 * Serialise a report list to RFC 4180 CSV. Header always present.
 * Undefined date fields become empty cells.
 */
export function reportsToCsv(reports: ReadonlyArray<ReportRecord>): string {
	if (reports.length === 0) return CSV_HEADER;
	const rows = reports.map((r) =>
		[
			csvEscape(r.id),
			csvEscape(r.type),
			csvEscape(r.status),
			csvEscape(r.createdAt ?? ''),
			csvEscape(r.completedAt ?? '')
		].join(',')
	);
	return [CSV_HEADER, ...rows].join('\n');
}
