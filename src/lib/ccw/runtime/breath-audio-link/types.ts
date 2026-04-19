// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Breath ↔ Audio Cross-Modal Link Types

export type BreathDepth = 'light' | 'medium' | 'deep';

/**
 * Output of a breath→audio coupling evaluation. The caller feeds
 * these values into its audio runtime:
 *
 *   audio.setVolume(masterVolume * modulation.amplitudeScale)
 *   optionally snap scene beatHz to modulation.beatHintHz
 *   optionally route to a deeper preset when depth === 'deep'
 */
export interface BreathAudioModulation {
	/** 0.3–1.0 multiplier on master volume; follows inhale/exhale envelope. */
	amplitudeScale: number;
	/** Optional target beat frequency (Hz) for coherent-breathing coupling. */
	beatHintHz?: number;
	/** Scene-depth recommendation based on breath rate stability. */
	recommendedDepth: BreathDepth;
	/** Pass-through of the breath phase so consumers can key visuals off it. */
	phase: 'inhale' | 'hold_in' | 'exhale' | 'hold_out';
}

export interface BreathAudioOptions {
	/** Floor for the amplitude scale during exhale / hold_out. Default 0.5. */
	minAmplitude?: number;
	/** Ceiling for the amplitude scale during inhale peak. Default 1.0. */
	maxAmplitude?: number;
	/** If true, snap `beatHintHz` to the breath cycle frequency. Default true. */
	coherentCoupling?: boolean;
}

/** Below this breath rate (cycles per minute), depth is 'deep'. */
export const DEEP_BREATH_BPM_CEILING = 8;

/** Above this breath rate, depth is 'light'. */
export const LIGHT_BREATH_BPM_FLOOR = 14;

export const DEFAULT_MIN_AMPLITUDE = 0.5;
export const DEFAULT_MAX_AMPLITUDE = 1.0;
