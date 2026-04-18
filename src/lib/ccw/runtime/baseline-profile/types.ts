// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Baseline Profile Types

export type EegBand = 'delta' | 'theta' | 'alpha' | 'beta' | 'gamma';

export interface BandPower {
	delta?: number;
	theta?: number;
	alpha?: number;
	beta?: number;
	gamma?: number;
}

export interface ProfileFlag {
	severity: 'info' | 'warn';
	message: string;
}

export interface ProfileAnalysis {
	dominantBand?: EegBand;
	totalPower: number;
	relative: Record<EegBand, number>; // 0–1 fractions (sum ≤ 1)
	alphaThetaRatio?: number;
	betaAlphaRatio?: number;
	spectralEntropy: number; // 0–1 (Shannon entropy normalised by log2(N))
	flags: ProfileFlag[];
}

/**
 * Healthy adult eyes-closed resting EEG band distributions, rounded
 * midpoints of the widely-cited Cooper/Niedermeyer reference ranges.
 * Values are fractional (0–1) so they map 1:1 against the `relative`
 * output of the profile analyser.
 */
export const HEALTHY_RELATIVE_POWER: Record<EegBand, { low: number; high: number }> = {
	delta: { low: 0.15, high: 0.3 },
	theta: { low: 0.08, high: 0.15 },
	alpha: { low: 0.2, high: 0.4 },
	beta: { low: 0.1, high: 0.25 },
	gamma: { low: 0.02, high: 0.1 }
};

export const BAND_ORDER: EegBand[] = ['delta', 'theta', 'alpha', 'beta', 'gamma'];
