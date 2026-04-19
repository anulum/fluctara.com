// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — HRV ↔ Audio Cross-Modal Link Types

export type CoherenceZone = 'low' | 'medium' | 'high' | 'very_high';

export interface HrvSample {
	/** HeartMath-style coherence score in [0, 10]. */
	coherence: number;
	/** RMSSD in ms (optional, used for soft-confidence weighting). */
	rmssdMs?: number;
	/** Capture timestamp in ms since epoch — optional. */
	timestamp?: number;
}

export interface HrvAudioModulation {
	/** 0.3–1.2 multiplier on master volume. Higher coherence = richer mix. */
	amplitudeScale: number;
	/** 0–1 scalar the caller can feed into layer activation / filter depth. */
	layerRichness: number;
	/** Coherence bucket for UI badges and preset switching. */
	zone: CoherenceZone;
	/** Recommendation: should the audio runtime switch to a deeper scene? */
	recommendDeepen: boolean;
}

export interface HrvAudioOptions {
	/** Minimum amplitude multiplier (low-coherence floor). Default 0.5. */
	minAmplitude?: number;
	/** Maximum amplitude multiplier (high-coherence ceiling). Default 1.15. */
	maxAmplitude?: number;
	/** Exponential-moving-average alpha for smoothing noisy samples. 0 = no smoothing. Default 0.3. */
	smoothingAlpha?: number;
}

/**
 * HeartMath coherence-score thresholds. The public HeartMath API
 * reports coherence on a 0–10 scale where 2.0 is routine regular,
 * 4.0 is "good" and 6.0+ is "excellent". Our buckets match that
 * mapping so UI copy aligns with the reference tool.
 */
export const COHERENCE_THRESHOLDS = {
	medium: 1.5,
	high: 3.5,
	veryHigh: 6.0
} as const;

export const DEFAULT_MIN_AMPLITUDE = 0.5;
export const DEFAULT_MAX_AMPLITUDE = 1.15;
export const DEFAULT_SMOOTHING_ALPHA = 0.3;
export const DEEPEN_RECOMMENDATION_THRESHOLD = 4.0;

export const MAX_COHERENCE = 10;
