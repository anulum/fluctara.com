// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Profile Completeness Types

export type FieldStatus = 'filled' | 'empty' | 'partial';

export interface ProfileField {
	key: string;
	status: FieldStatus;
	required: boolean;
	label?: string;
}

export interface ProfileScorecard {
	totalFields: number;
	filledFields: number;
	missingRequired: string[];
	completenessPct: number;
	fields: ProfileField[];
}

export type ConsentState = 'granted' | 'denied' | 'pending';

export interface ConsentEntry {
	category: string;
	state: ConsentState;
	timestamp?: string;
}

export interface ConsentSummary {
	entries: ConsentEntry[];
	granted: number;
	denied: number;
	pending: number;
	totalCategories: number;
	missingCritical: string[]; // categories the caller marked critical but user hasn't granted
}

/**
 * Default field catalogue for the Fluctara profile surface. Callers
 * can override with a custom `required` list to match their page's
 * definition of "complete".
 */
export const DEFAULT_REQUIRED_FIELDS: ReadonlyArray<string> = [
	'display_name',
	'email',
	'chronotype',
	'primary_goal',
	'time_zone'
];

/**
 * Consent categories the app considers critical for full operation.
 * A granted state in every critical category is what the user needs
 * for the unrestricted experience. The missingCritical list surfaces
 * any that remain denied or pending.
 */
export const CRITICAL_CONSENT_CATEGORIES: ReadonlyArray<string> = [
	'health_data',
	'personalization',
	'analytics'
];
