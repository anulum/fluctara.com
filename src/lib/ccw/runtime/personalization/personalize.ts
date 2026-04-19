// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Personalisation Runtime (pure)
//
// Classifies contraindication flags by severity and ranks
// personalisation recommendations by confidence. Used by
// /app/personalization so the page can show a single safety verdict
// and a ranked recommendation list without a server round-trip.

import type {
	ContraindicationFlag,
	ContraindicationSeverity,
	ContraindicationSummary,
	PersonalRecommendation,
	RankedRecommendation,
	SafetyVerdict
} from './types';
import { ADVICE_MAP, CAUTION_KEYS, CRITICAL_KEYS } from './types';

function isFlagged(value: unknown): boolean {
	if (value === true) return true;
	if (typeof value === 'string') {
		const s = value.toLowerCase().trim();
		return s === 'true' || s === 'flagged' || s === 'yes';
	}
	if (typeof value === 'number') return Number.isFinite(value) && value > 0;
	return false;
}

function severityOf(key: string): ContraindicationSeverity {
	if (CRITICAL_KEYS.includes(key)) return 'critical';
	if (CAUTION_KEYS.includes(key)) return 'caution';
	return 'info';
}

/**
 * Normalise the server contraindication payload (free-shape object
 * with skipped `user_id`) into ordered ContraindicationFlag records,
 * classify severity per key, and produce a single SafetyVerdict for
 * the whole set.
 */
export function summariseContraindications(
	raw: Record<string, unknown> | null | undefined
): ContraindicationSummary {
	const flags: ContraindicationFlag[] = [];
	if (raw) {
		for (const [key, value] of Object.entries(raw)) {
			if (key === 'user_id' || key.startsWith('_')) continue;
			const flagged = isFlagged(value);
			const severity = severityOf(key);
			flags.push({
				key,
				flagged,
				severity,
				advice: flagged ? (ADVICE_MAP[key] ?? 'Consult a clinician before training.') : undefined
			});
		}
	}

	const criticalFlags: ContraindicationFlag[] = [];
	const cautionFlags: ContraindicationFlag[] = [];
	const infoFlags: ContraindicationFlag[] = [];
	let flaggedCount = 0;
	for (const flag of flags) {
		if (!flag.flagged) continue;
		flaggedCount += 1;
		if (flag.severity === 'critical') criticalFlags.push(flag);
		else if (flag.severity === 'caution') cautionFlags.push(flag);
		else infoFlags.push(flag);
	}

	let verdict: SafetyVerdict = 'safe';
	if (criticalFlags.length > 0) verdict = 'blocked';
	else if (cautionFlags.length > 0) verdict = 'caution';

	return {
		total: flags.length,
		flaggedCount,
		criticalFlags,
		cautionFlags,
		infoFlags,
		verdict,
		flags
	};
}

function toConfidencePct(raw: unknown): number {
	if (typeof raw !== 'number' || !Number.isFinite(raw)) return 0;
	// Confidence is always a fraction in [0, 1]. Anything outside is
	// clamped; the server is expected to produce a well-formed score.
	const clamped = Math.max(0, Math.min(1, raw));
	return clamped * 100;
}

/**
 * Rank a free-shape recommendation array by confidence (desc).
 * Entries without confidence sink to the bottom; ties break by
 * name / id so the output is deterministic.
 */
export function rankRecommendations(
	raw: ReadonlyArray<Record<string, unknown>>
): RankedRecommendation[] {
	const cleaned: RankedRecommendation[] = [];
	for (const row of raw) {
		const id =
			typeof row.id === 'string'
				? row.id
				: typeof row.recommendation_id === 'string'
					? row.recommendation_id
					: typeof row.protocol_id === 'string'
						? row.protocol_id
						: null;
		if (!id) continue;
		const rec: PersonalRecommendation = {
			id,
			name: typeof row.name === 'string' ? row.name : undefined,
			category: typeof row.category === 'string' ? row.category : undefined,
			reason: typeof row.reason === 'string' ? row.reason : typeof row.description === 'string' ? row.description : undefined,
			confidence: typeof row.confidence === 'number' ? row.confidence : undefined
		};
		cleaned.push({ ...rec, confidencePct: toConfidencePct(rec.confidence) });
	}
	cleaned.sort((a, b) => {
		if (b.confidencePct !== a.confidencePct) return b.confidencePct - a.confidencePct;
		const aName = a.name ?? a.id;
		const bName = b.name ?? b.id;
		return aName.localeCompare(bName);
	});
	return cleaned;
}
