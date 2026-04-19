// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Shared Coherence Field Computation
//
// Mirrors the legacy CCW `calculateSharedField` exactly so group-resonance
// values stay comparable across the cutover. Pure function — no I/O, no
// reactive state. Callers invoke it whenever a coherence frame lands.

import type { CoherenceFrame, SharedField } from './types';

const LAYER_BINS = 16;

export function emptySharedField(): SharedField {
	return {
		coherence: 0,
		dominantFrequency: 0,
		layerDistribution: new Array(LAYER_BINS).fill(0),
		groupResonance: 0,
		participantCount: 0
	};
}

/**
 * Reduce a collection of per-participant coherence frames into the group
 * field. Average coherence, dominant-frequency mode, per-layer histogram,
 * and a resonance score derived from coherence spread (1σ lower = tighter
 * group). All rounded to one decimal for UI stability.
 */
export function calculateSharedField(frames: ReadonlyArray<CoherenceFrame>): SharedField {
	if (frames.length === 0) return emptySharedField();

	const avgCoherence =
		frames.reduce((sum, c) => sum + (c.coherence ?? 0), 0) / frames.length;

	const freqCounts = new Map<number, number>();
	for (const f of frames) {
		if (typeof f.frequency === 'number' && f.frequency > 0) {
			freqCounts.set(f.frequency, (freqCounts.get(f.frequency) ?? 0) + 1);
		}
	}
	let dominantFrequency = 0;
	let maxCount = 0;
	for (const [freq, count] of freqCounts) {
		if (count > maxCount) {
			dominantFrequency = freq;
			maxCount = count;
		}
	}

	const layerDistribution = new Array(LAYER_BINS).fill(0) as number[];
	for (const f of frames) {
		if (Number.isInteger(f.layer) && f.layer >= 1 && f.layer <= LAYER_BINS) {
			layerDistribution[f.layer - 1]++;
		}
	}

	const variance =
		frames.reduce((sum, c) => sum + Math.pow((c.coherence ?? 0) - avgCoherence, 2), 0) /
		frames.length;
	const stdDev = Math.sqrt(variance);
	const groupResonance = Math.max(0, 100 - stdDev);

	return {
		coherence: Math.round(avgCoherence * 10) / 10,
		dominantFrequency,
		layerDistribution,
		groupResonance: Math.round(groupResonance * 10) / 10,
		participantCount: frames.length
	};
}
