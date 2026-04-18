// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Baseline Profile (pure)
//
// Turns a raw `{band: power}` record from the calibration baseline
// into a fraction-of-total / ratio / flag summary so the UI can show
// the user where their resting EEG sits relative to adult norms.

import type {
	BandPower,
	EegBand,
	ProfileAnalysis,
	ProfileFlag
} from './types';
import { BAND_ORDER, HEALTHY_RELATIVE_POWER } from './types';

const LOG2 = Math.log(2);

function sanitise(value: number | undefined): number {
	if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return 0;
	return value;
}

function spectralEntropy(relative: Record<EegBand, number>): number {
	let entropy = 0;
	for (const band of BAND_ORDER) {
		const p = relative[band];
		if (p > 0) entropy -= p * (Math.log(p) / LOG2);
	}
	const norm = Math.log(BAND_ORDER.length) / LOG2; // log2(N)
	return norm > 0 ? Math.min(1, Math.max(0, entropy / norm)) : 0;
}

function collectFlags(
	relative: Record<EegBand, number>,
	alphaThetaRatio: number | undefined,
	betaAlphaRatio: number | undefined
): ProfileFlag[] {
	const flags: ProfileFlag[] = [];
	for (const band of BAND_ORDER) {
		const frac = relative[band];
		const band_range = HEALTHY_RELATIVE_POWER[band];
		if (frac < band_range.low) {
			flags.push({
				severity: 'info',
				message: `${band} power below resting band (${(frac * 100).toFixed(0)}% vs ${(band_range.low * 100).toFixed(0)}–${(band_range.high * 100).toFixed(0)}%)`
			});
		} else if (frac > band_range.high) {
			flags.push({
				severity: 'warn',
				message: `${band} power above resting band (${(frac * 100).toFixed(0)}% vs ${(band_range.low * 100).toFixed(0)}–${(band_range.high * 100).toFixed(0)}%)`
			});
		}
	}
	if (alphaThetaRatio !== undefined && alphaThetaRatio < 0.5) {
		flags.push({
			severity: 'warn',
			message: 'alpha/theta ratio below 0.5 — elevated theta relative to alpha'
		});
	}
	if (betaAlphaRatio !== undefined && betaAlphaRatio > 2) {
		flags.push({
			severity: 'warn',
			message: 'beta/alpha ratio above 2 — hyperarousal pattern'
		});
	}
	return flags;
}

/**
 * Analyse a baseline measurement: relative power per band,
 * alpha/theta + beta/alpha ratios, spectral entropy, and flags when
 * any band sits outside the healthy eyes-closed resting range.
 */
export function analyseBaseline(raw: BandPower | Record<string, number>): ProfileAnalysis {
	const abs: Record<EegBand, number> = {
		delta: 0,
		theta: 0,
		alpha: 0,
		beta: 0,
		gamma: 0
	};
	for (const band of BAND_ORDER) {
		abs[band] = sanitise((raw as Record<string, number | undefined>)[band]);
	}
	const total = BAND_ORDER.reduce((sum, b) => sum + abs[b], 0);
	const relative: Record<EegBand, number> = {
		delta: 0,
		theta: 0,
		alpha: 0,
		beta: 0,
		gamma: 0
	};
	if (total > 0) {
		for (const band of BAND_ORDER) {
			relative[band] = abs[band] / total;
		}
	}
	const alphaThetaRatio = abs.theta > 0 ? abs.alpha / abs.theta : undefined;
	const betaAlphaRatio = abs.alpha > 0 ? abs.beta / abs.alpha : undefined;

	let dominantBand: EegBand | undefined;
	let dominantValue = -Infinity;
	if (total > 0) {
		for (const band of BAND_ORDER) {
			if (abs[band] > dominantValue) {
				dominantValue = abs[band];
				dominantBand = band;
			}
		}
	}

	return {
		dominantBand,
		totalPower: total,
		relative,
		alphaThetaRatio,
		betaAlphaRatio,
		spectralEntropy: spectralEntropy(relative),
		flags: total > 0 ? collectFlags(relative, alphaThetaRatio, betaAlphaRatio) : []
	};
}

/**
 * Accept a variety of server envelopes and reshape them into the
 * canonical BandPower input. Keys are matched case-insensitively so
 * the analyser works regardless of whether upstream returns "Alpha",
 * "alpha_abs", or "alpha_power_uvsq".
 */
export function normaliseBandPower(raw: Record<string, unknown>): BandPower {
	const out: BandPower = {};
	for (const [key, value] of Object.entries(raw)) {
		if (typeof value !== 'number' || !Number.isFinite(value)) continue;
		const lower = key.toLowerCase();
		for (const band of BAND_ORDER) {
			if (lower === band || lower.startsWith(`${band}_`) || lower.endsWith(`_${band}`)) {
				out[band] = value;
				break;
			}
		}
	}
	return out;
}
