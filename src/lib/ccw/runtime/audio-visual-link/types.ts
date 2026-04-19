// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Audio ↔ Visual Cross-Modal Link Types

export type ChakraId = 'root' | 'sacral' | 'solar' | 'heart' | 'throat' | 'thirdEye' | 'crown';

/**
 * Snapshot the consumer (cymatics page, chakra viewer, XR scene,
 * vibrana geometry) reads on every animation frame. Every field is
 * normalised / bounded so the consumer can feed it to CSS / WebGL
 * directly without extra clamping.
 */
export interface VisualModulation {
	/** RMS energy in [0, 1]. */
	overallEnergy: number;
	/** Bass / mid / treble / brilliance energies in [0, 1]. */
	bandEnergy: {
		bass: number;
		lowMid: number;
		mid: number;
		highMid: number;
		treble: number;
		brilliance: number;
	};
	/** 0–360° hue derived from spectral centroid. */
	hueDeg: number;
	/** 0–1 brightness envelope for pulse animations. */
	brightness: number;
	/** 0.5–1.5 geometry-scale multiplier for visuals like cymatics + VIBRANA. */
	scale: number;
	/** Chakra whose canonical frequency band carries the most energy. */
	dominantChakra: ChakraId;
	/** Per-chakra activation in [0, 1]. */
	chakraActivation: Record<ChakraId, number>;
}

export interface AudioFrame {
	/** Linear-magnitude frequency bins, [0, 1]. Typically from `AnalyserNode.getByteFrequencyData / 255`. Accepts ArrayLike so plain arrays + Float32Array / Uint8Array all work. */
	magnitudes: ArrayLike<number>;
	/** Sample rate of the backing AudioContext, Hz. */
	sampleRate: number;
	/** FFT size the analyser was configured with (for the bin → Hz mapping). */
	fftSize: number;
}

export interface AudioVisualOptions {
	/** EMA smoothing alpha for overallEnergy / brightness. Default 0.4. */
	smoothingAlpha?: number;
	/** Lower bound for `scale`. Default 0.8. */
	minScale?: number;
	/** Upper bound for `scale`. Default 1.4. */
	maxScale?: number;
}

/**
 * Canonical chakra → frequency-Hz mapping. Lower chakras carry
 * lower frequencies, matching the commonly-cited correspondence
 * table used by cymatics + solfeggio presets.
 */
export const CHAKRA_FREQUENCIES: Record<ChakraId, number> = {
	root: 194,
	sacral: 210,
	solar: 310,
	heart: 341,
	throat: 384,
	thirdEye: 448,
	crown: 480
};

export const CHAKRA_ORDER: ChakraId[] = [
	'root',
	'sacral',
	'solar',
	'heart',
	'throat',
	'thirdEye',
	'crown'
];

export const BAND_EDGES_HZ = {
	bass: 20,
	lowMid: 250,
	mid: 500,
	highMid: 2_000,
	treble: 4_000,
	brilliance: 6_000,
	top: 20_000
} as const;

/**
 * Chakra → hue (deg) mapping used by default; consumers may override
 * if they want a different palette. Values are the traditional
 * rainbow: red root → violet crown.
 */
export const CHAKRA_HUE_DEG: Record<ChakraId, number> = {
	root: 0,
	sacral: 30,
	solar: 55,
	heart: 120,
	throat: 200,
	thirdEye: 260,
	crown: 300
};

export const DEFAULT_SMOOTHING_ALPHA = 0.4;
export const DEFAULT_MIN_SCALE = 0.8;
export const DEFAULT_MAX_SCALE = 1.4;
