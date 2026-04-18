// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Report Digest Types

export type ReportStatus = 'complete' | 'pending' | 'failed' | 'in_progress' | 'unknown';

export interface ReportRecord {
	id: string;
	type: string;
	status: ReportStatus;
	createdAt?: string;
	completedAt?: string;
}

export type SchedulePeriod = 'hourly' | 'daily' | 'weekly' | 'monthly' | 'unknown';

export interface ScheduleRecord {
	id: string;
	type?: string;
	frequency?: string;
	active?: boolean;
}

export interface ClassifiedSchedule {
	id: string;
	type?: string;
	period: SchedulePeriod;
	periodMinutes: number; // 0 when unknown
	active: boolean;
	valid: boolean;
	warning?: string;
}

export interface ReportDigest {
	total: number;
	byStatus: Record<ReportStatus, number>;
	byType: Array<{ type: string; count: number; completeCount: number }>;
	completionRate: number; // 0-1
	staleCount: number; // older than STALE_DAYS + not complete
	avgAgeDays: number;
	mostRecent?: ReportRecord;
	oldest?: ReportRecord;
}

/**
 * Reports that are still pending / in progress past this cutoff are
 * flagged as stale — matches the reporting UI's "something looks
 * stuck" threshold.
 */
export const STALE_DAYS = 7;

/**
 * Minutes-per-period map used by classifySchedule. Matches the
 * server's reporting.schedule.frequency enum so the client preview
 * and server scheduler stay aligned.
 */
export const PERIOD_MINUTES: Record<SchedulePeriod, number> = {
	hourly: 60,
	daily: 60 * 24,
	weekly: 60 * 24 * 7,
	monthly: 60 * 24 * 30,
	unknown: 0
};
