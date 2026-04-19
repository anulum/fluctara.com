// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Transit Harmony Types

export type AspectClass = 'harmonious' | 'tense' | 'neutral';

/**
 * A single transit record as it arrives from the server. Fields are
 * all optional because upstream feeds disagree on shape; the runtime
 * is responsible for tolerating that.
 */
export interface TransitRecord {
	id?: string;
	planet1?: string;
	planet2?: string;
	planet?: string;
	aspect?: string;
	transitType?: string;
	orb?: number;
	strength?: number;
	recommendedProtocol?: string;
	harmony?: number;
	tension?: number;
}

export interface ClassifiedTransit {
	id: string;
	planet1: string;
	planet2?: string;
	aspect: string;
	class: AspectClass;
	orb?: number;
	strength: number;
	recommendedProtocol?: string;
}

export interface PlanetCount {
	planet: string;
	occurrences: number;
	harmoniousCount: number;
	tenseCount: number;
}

export interface HarmonyDigest {
	total: number;
	harmoniousCount: number;
	tenseCount: number;
	neutralCount: number;
	harmonyScore: number; // 0-100; 100 = all transits harmonious
	byPlanet: PlanetCount[];
	strongest?: ClassifiedTransit;
	suggestedBand: {
		/** lower bound of suggested entrainment frequency (Hz) */
		lowHz: number;
		/** upper bound of suggested entrainment frequency (Hz) */
		highHz: number;
		/** label describing the band (alpha, theta, beta, …) */
		label: string;
	};
}

/**
 * Canonical classification of traditional astrological aspects.
 * Matches the CGP score engine's harmony/tension ledger.
 */
export const ASPECT_CLASSIFICATION: Record<string, AspectClass> = {
	conjunction: 'neutral',
	opposition: 'tense',
	trine: 'harmonious',
	square: 'tense',
	sextile: 'harmonious',
	quintile: 'harmonious',
	semisextile: 'neutral',
	quincunx: 'tense',
	semisquare: 'tense',
	sesquiquadrate: 'tense'
};

/**
 * Harmony → recommended entrainment band thresholds. Cutoffs mirror
 * the heuristic already used by the /app/cgp cosmic-entrainment
 * selector so UI copy and runtime output stay in sync.
 */
export const HARMONY_BAND_THRESHOLDS = {
	alpha: 75,
	theta: 50
} as const;
