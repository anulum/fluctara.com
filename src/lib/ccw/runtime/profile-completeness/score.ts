// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Profile Completeness (pure)
//
// Scores a free-shape profile record against a required-field list
// and summarises the consent feed so /app/profile can show the user
// how complete their data is and which consents are still pending.

import type {
	ConsentEntry,
	ConsentState,
	ConsentSummary,
	FieldStatus,
	ProfileField,
	ProfileScorecard
} from './types';
import { CRITICAL_CONSENT_CATEGORIES, DEFAULT_REQUIRED_FIELDS } from './types';

function isFilled(value: unknown): boolean {
	if (value === null || value === undefined) return false;
	if (typeof value === 'string') return value.trim().length > 0;
	if (typeof value === 'number') return Number.isFinite(value);
	if (typeof value === 'boolean') return true;
	if (Array.isArray(value)) return value.length > 0;
	if (typeof value === 'object') return Object.keys(value as Record<string, unknown>).length > 0;
	return false;
}

function isPartial(value: unknown): boolean {
	if (Array.isArray(value)) return value.length > 0 && value.some((v) => !isFilled(v));
	if (typeof value === 'object' && value !== null) {
		const entries = Object.values(value as Record<string, unknown>);
		return entries.length > 0 && entries.some((v) => !isFilled(v));
	}
	return false;
}

function statusOf(value: unknown): FieldStatus {
	if (!isFilled(value)) return 'empty';
	return isPartial(value) ? 'partial' : 'filled';
}

/**
 * Score a profile object. Completeness is the fraction of REQUIRED
 * fields that are filled; optional fields are reported but do not
 * drag the percentage down.
 */
export function computeCompleteness(
	profile: Record<string, unknown> | null | undefined,
	required: ReadonlyArray<string> = DEFAULT_REQUIRED_FIELDS
): ProfileScorecard {
	const src = profile ?? {};
	const requiredSet = new Set(required);
	const keys = Array.from(new Set([...required, ...Object.keys(src)]));
	const fields: ProfileField[] = keys.map((key) => {
		const status = statusOf((src as Record<string, unknown>)[key]);
		return {
			key,
			status,
			required: requiredSet.has(key)
		};
	});

	let filledRequired = 0;
	const missingRequired: string[] = [];
	for (const field of fields) {
		if (!field.required) continue;
		if (field.status === 'filled') filledRequired += 1;
		else missingRequired.push(field.key);
	}

	const totalRequired = required.length;
	const completenessPct = totalRequired > 0 ? (filledRequired / totalRequired) * 100 : 100;
	const filledFields = fields.filter((f) => f.status === 'filled').length;

	return {
		totalFields: fields.length,
		filledFields,
		missingRequired,
		completenessPct,
		fields
	};
}

function normaliseState(raw: unknown): ConsentState {
	if (typeof raw === 'boolean') return raw ? 'granted' : 'denied';
	if (typeof raw !== 'string') return 'pending';
	const s = raw.toLowerCase().trim();
	if (s === 'granted' || s === 'yes' || s === 'accepted' || s === 'true') return 'granted';
	if (s === 'denied' || s === 'no' || s === 'declined' || s === 'false' || s === 'revoked') return 'denied';
	return 'pending';
}

/**
 * Fold a consent record into a summary. Input shapes accepted:
 * - `{ category: state, … }` flat map
 * - `{ consents: [{ category, state, timestamp }, …] }` envelope
 */
export function summariseConsent(
	consent: Record<string, unknown> | null | undefined,
	critical: ReadonlyArray<string> = CRITICAL_CONSENT_CATEGORIES
): ConsentSummary {
	const entries: ConsentEntry[] = [];
	if (consent) {
		const listField = consent.consents;
		if (Array.isArray(listField)) {
			for (const raw of listField) {
				if (!raw || typeof raw !== 'object') continue;
				const obj = raw as Record<string, unknown>;
				const category = typeof obj.category === 'string' ? obj.category : typeof obj.key === 'string' ? obj.key : undefined;
				if (!category) continue;
				entries.push({
					category,
					state: normaliseState(obj.state ?? obj.status ?? obj.granted),
					timestamp: typeof obj.timestamp === 'string' ? obj.timestamp : undefined
				});
			}
		} else {
			for (const [category, raw] of Object.entries(consent)) {
				if (category === 'consents' || category.startsWith('_')) continue;
				entries.push({ category, state: normaliseState(raw) });
			}
		}
	}

	let granted = 0;
	let denied = 0;
	let pending = 0;
	const grantedSet = new Set<string>();
	for (const entry of entries) {
		if (entry.state === 'granted') {
			granted += 1;
			grantedSet.add(entry.category);
		} else if (entry.state === 'denied') {
			denied += 1;
		} else {
			pending += 1;
		}
	}

	const missingCritical = critical.filter((c) => !grantedSet.has(c));

	return {
		entries,
		granted,
		denied,
		pending,
		totalCategories: entries.length,
		missingCritical
	};
}

/**
 * Produce a short, user-facing checklist of actions that would lift
 * the completeness percentage. Each action points at a missing
 * required field or a missing critical consent.
 */
export function recommendedActions(
	scorecard: ProfileScorecard,
	consent: ConsentSummary
): string[] {
	const actions: string[] = [];
	for (const key of scorecard.missingRequired) {
		actions.push(`Fill in "${key}" to complete your profile.`);
	}
	for (const category of consent.missingCritical) {
		actions.push(`Grant consent for "${category}" to unlock the full experience.`);
	}
	return actions;
}
