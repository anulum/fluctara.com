// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Protocol Planner (pure)
//
// Three helpers that let the /app/protocolgen surface rank templates,
// estimate blueprint cost, and fold recommendations into the
// blueprint list without another server round-trip.

import type {
	AnnotatedBlueprint,
	BlueprintSummary,
	ProtocolBlueprint,
	ProtocolRecommendation,
	ProtocolStep,
	ProtocolTemplate,
	TemplateRanking
} from './types';
import {
	FREQUENCY_SOFT_MAX_HZ,
	FREQUENCY_SOFT_MIN_HZ,
	STEP_DURATION_SOFT_MAX_MINUTES,
	STEP_DURATION_SOFT_MIN_MINUTES
} from './types';

const TOKEN_SPLIT = /[^a-z0-9]+/i;

function tokenise(...sources: ReadonlyArray<string | undefined>): string[] {
	const tokens: string[] = [];
	for (const src of sources) {
		if (!src) continue;
		for (const raw of src.toLowerCase().split(TOKEN_SPLIT)) {
			if (raw.length >= 3) tokens.push(raw);
		}
	}
	return tokens;
}

function uniq<T>(xs: ReadonlyArray<T>): T[] {
	return Array.from(new Set(xs));
}

/**
 * Score every template for how well it addresses the supplied goal.
 * Score is the fraction of goal tokens that also appear in the
 * template's goal / name / description / tags haystack, scaled to
 * 0–100. Ties break by template name for stable output.
 */
export function rankTemplatesByGoal(
	templates: ReadonlyArray<ProtocolTemplate>,
	goalId: string
): TemplateRanking[] {
	const goalTokens = uniq(tokenise(goalId));
	if (goalTokens.length === 0 || templates.length === 0) {
		return templates.map((template) => ({ template, score: 0, matchedTokens: [] }));
	}
	const scored: TemplateRanking[] = templates.map((template) => {
		const hay = new Set(
			tokenise(template.goal, template.name, template.description, (template.tags ?? []).join(' '))
		);
		const matched = goalTokens.filter((t) => hay.has(t));
		const score = (matched.length / goalTokens.length) * 100;
		return { template, score, matchedTokens: matched };
	});
	scored.sort((a, b) => b.score - a.score || (a.template.name ?? '').localeCompare(b.template.name ?? ''));
	return scored;
}

function stepDurationMinutes(step: ProtocolStep): number {
	const raw = step.durationMinutes;
	if (typeof raw !== 'number' || !Number.isFinite(raw) || raw < 0) return 0;
	return raw;
}

function stepFrequency(step: ProtocolStep): number | undefined {
	if (typeof step.frequencyHz === 'number' && Number.isFinite(step.frequencyHz)) {
		return step.frequencyHz;
	}
	if (step.frequencyRange && step.frequencyRange.length === 2) {
		const [a, b] = step.frequencyRange;
		if (Number.isFinite(a) && Number.isFinite(b)) return (a + b) / 2;
	}
	return undefined;
}

/**
 * Walks a blueprint's steps and reports total duration, distinct
 * stages touched, the min/max carrier frequency, and any soft-bound
 * violations as human-readable warnings.
 */
export function summariseBlueprint(blueprint: ProtocolBlueprint): BlueprintSummary {
	const steps = blueprint.steps ?? [];
	let totalMinutes = 0;
	let freqMin: number | undefined;
	let freqMax: number | undefined;
	const stages: string[] = [];
	const warnings: string[] = [];

	steps.forEach((step, index) => {
		const dur = stepDurationMinutes(step);
		totalMinutes += dur;
		if (dur < STEP_DURATION_SOFT_MIN_MINUTES) {
			warnings.push(`step ${index + 1}: duration below ${STEP_DURATION_SOFT_MIN_MINUTES} min soft floor`);
		} else if (dur > STEP_DURATION_SOFT_MAX_MINUTES) {
			warnings.push(`step ${index + 1}: duration above ${STEP_DURATION_SOFT_MAX_MINUTES} min soft ceiling`);
		}
		const freq = stepFrequency(step);
		if (freq !== undefined) {
			if (freq < FREQUENCY_SOFT_MIN_HZ || freq > FREQUENCY_SOFT_MAX_HZ) {
				warnings.push(`step ${index + 1}: ${freq} Hz outside ${FREQUENCY_SOFT_MIN_HZ}–${FREQUENCY_SOFT_MAX_HZ} Hz band`);
			}
			if (freqMin === undefined || freq < freqMin) freqMin = freq;
			if (freqMax === undefined || freq > freqMax) freqMax = freq;
		}
		if (step.stage && !stages.includes(step.stage)) stages.push(step.stage);
	});

	if (steps.length === 0) warnings.push('blueprint has no steps');

	return {
		totalMinutes,
		stepCount: steps.length,
		frequencyHzMin: freqMin,
		frequencyHzMax: freqMax,
		stages,
		warnings
	};
}

/**
 * Produce an annotated blueprint list where any matching
 * recommendation's `reason` is attached and every blueprint carries
 * its BlueprintSummary. Blueprints called out by a recommendation
 * float to the top.
 */
export function mergeRecommendations(
	blueprints: ReadonlyArray<ProtocolBlueprint>,
	recommendations: ReadonlyArray<ProtocolRecommendation>
): AnnotatedBlueprint[] {
	const recById = new Map<string, ProtocolRecommendation>();
	for (const rec of recommendations) {
		const key = rec.targetBlueprintId ?? rec.id;
		if (key) recById.set(key, rec);
	}
	const annotated: AnnotatedBlueprint[] = blueprints.map((bp) => {
		const rec = recById.get(bp.id);
		return {
			...bp,
			recommendationReason: rec?.reason,
			summary: summariseBlueprint(bp)
		};
	});
	annotated.sort((a, b) => {
		const aHas = a.recommendationReason ? 1 : 0;
		const bHas = b.recommendationReason ? 1 : 0;
		if (aHas !== bHas) return bHas - aHas;
		return (a.name ?? '').localeCompare(b.name ?? '');
	});
	return annotated;
}

/**
 * Convert a raw server record (snake_case envelope, loose typing)
 * into the canonical ProtocolBlueprint shape so the planner can
 * consume it safely.
 */
export function normaliseBlueprint(raw: Record<string, unknown>): ProtocolBlueprint | null {
	const id = typeof raw.id === 'string'
		? raw.id
		: typeof raw.blueprint_id === 'string'
			? raw.blueprint_id
			: null;
	if (!id) return null;
	const stepsRaw = raw.steps;
	let steps: ProtocolStep[] | undefined;
	if (Array.isArray(stepsRaw)) {
		steps = stepsRaw
			.map((s) => {
				if (!s || typeof s !== 'object') return null;
				const obj = s as Record<string, unknown>;
				const out: ProtocolStep = {};
				if (typeof obj.id === 'string') out.id = obj.id;
				if (typeof obj.name === 'string') out.name = obj.name;
				if (typeof obj.stage === 'string') out.stage = obj.stage;
				if (typeof obj.durationMinutes === 'number') out.durationMinutes = obj.durationMinutes;
				else if (typeof obj.duration_minutes === 'number') out.durationMinutes = obj.duration_minutes;
				if (typeof obj.frequencyHz === 'number') out.frequencyHz = obj.frequencyHz;
				else if (typeof obj.frequency_hz === 'number') out.frequencyHz = obj.frequency_hz;
				const range = obj.frequencyRange ?? obj.frequency_range;
				if (Array.isArray(range) && range.length === 2 && range.every((v) => typeof v === 'number')) {
					out.frequencyRange = [range[0] as number, range[1] as number];
				}
				return out;
			})
			.filter((x): x is ProtocolStep => x !== null);
	}
	return {
		id,
		name: typeof raw.name === 'string' ? raw.name : undefined,
		goal: typeof raw.goal === 'string' ? raw.goal : undefined,
		description: typeof raw.description === 'string' ? raw.description : undefined,
		status: typeof raw.status === 'string' ? raw.status : undefined,
		steps
	};
}
