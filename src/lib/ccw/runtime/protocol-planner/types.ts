// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Protocol Planner Types

export interface ProtocolStep {
	id?: string;
	name?: string;
	stage?: string;
	durationMinutes?: number;
	frequencyHz?: number;
	frequencyRange?: [number, number];
}

export interface ProtocolTemplate {
	id: string;
	name?: string;
	goal?: string;
	description?: string;
	tags?: ReadonlyArray<string>;
}

export interface ProtocolBlueprint {
	id: string;
	name?: string;
	goal?: string;
	description?: string;
	status?: string;
	steps?: ReadonlyArray<ProtocolStep>;
}

export interface ProtocolRecommendation {
	id: string;
	name?: string;
	reason?: string;
	targetBlueprintId?: string;
}

export interface TemplateRanking {
	template: ProtocolTemplate;
	score: number;
	matchedTokens: string[];
}

export interface BlueprintSummary {
	totalMinutes: number;
	stepCount: number;
	frequencyHzMin?: number;
	frequencyHzMax?: number;
	stages: string[];
	warnings: string[];
}

export interface AnnotatedBlueprint extends ProtocolBlueprint {
	recommendationReason?: string;
	summary?: BlueprintSummary;
}

/**
 * Human-readable hard caps used by the blueprint validator. Keep
 * these in sync with the server-side limits in
 * fluctara/api/v1/protocolgen; the runtime surfaces a warning instead
 * of silently hiding invalid steps.
 */
export const FREQUENCY_SOFT_MIN_HZ = 0.1;
export const FREQUENCY_SOFT_MAX_HZ = 100;
export const STEP_DURATION_SOFT_MIN_MINUTES = 0.5;
export const STEP_DURATION_SOFT_MAX_MINUTES = 180;
