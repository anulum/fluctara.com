// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Alert Triage Types

export type AlertSeverity = 'info' | 'warn' | 'critical';

/**
 * Shared input contract — covers both device-runtime alerts and
 * space-weather evaluations. Free-form `payload` is carried through
 * untouched for display purposes.
 */
export interface AlertRecord {
	id: string;
	message: string;
	source: string;
	severity?: AlertSeverity;
	timestamp?: string;
	acknowledged?: boolean;
	payload?: Record<string, unknown>;
}

export interface TriagedAlert {
	id: string;
	message: string;
	source: string;
	severity: AlertSeverity;
	timestamp?: string;
	acknowledged: boolean;
	ageMinutes?: number;
	priorityScore: number;
	payload?: Record<string, unknown>;
}

export interface AlertSourceCount {
	source: string;
	count: number;
	criticalCount: number;
}

export interface AlertDigest {
	total: number;
	bySeverity: Record<AlertSeverity, number>;
	bySource: AlertSourceCount[];
	unacknowledged: number;
	windowMinutes: number;
	ratePerHour: number;
	criticalInWindow: number;
	mostRecent?: TriagedAlert;
}

export const SEVERITY_WEIGHT: Record<AlertSeverity, number> = {
	info: 20,
	warn: 60,
	critical: 100
};

/**
 * Recency half-life in minutes. Priority decays from fresh (1.0) toward
 * 0.5 at this mark and keeps falling; matches the human sense that a
 * 6-hour-old alert is materially less urgent than a minute-old one.
 */
export const PRIORITY_DECAY_MINUTES = 360;
