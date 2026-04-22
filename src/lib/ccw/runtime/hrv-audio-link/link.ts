// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — HRV ↔ Audio Cross-Modal Coupling (pure)
//
// Turns a stream of HRV coherence samples into an audio modulation
// snapshot: amplitude multiplier (higher coherence → richer mix),
// layer-richness scalar for independent layer activation, zone
// classification for UI badges, and a "deepen" recommendation when
// coherence sustains above the high band. Stateful between calls
// via an EMA smoother so a single noisy sample does not yank the
// envelope.

import type {
	CoherenceZone,
	HrvAudioModulation,
	HrvAudioOptions,
	HrvSample
} from './types';
import {
	COHERENCE_THRESHOLDS,
	DEEPEN_RECOMMENDATION_THRESHOLD,
	DEFAULT_MAX_AMPLITUDE,
	DEFAULT_MIN_AMPLITUDE,
	DEFAULT_SMOOTHING_ALPHA,
	MAX_COHERENCE
} from './types';

function clamp(x: number, lo: number, hi: number): number {
	if (!Number.isFinite(x)) return lo;
	if (x < lo) return lo;
	if (x > hi) return hi;
	return x;
}

function zoneFor(coherence: number): CoherenceZone {
	if (coherence >= COHERENCE_THRESHOLDS.veryHigh) return 'very_high';
	if (coherence >= COHERENCE_THRESHOLDS.high) return 'high';
	if (coherence >= COHERENCE_THRESHOLDS.medium) return 'medium';
	return 'low';
}

/**
 * Map a smoothed coherence score `[0, 10]` to a modulation record.
 * `amplitudeScale` interpolates linearly between `min` and `max`
 * over the coherence range; `layerRichness` is the normalised
 * coherence value clamped to `[0, 1]`.
 */
export function coherenceToModulation(
	smoothedCoherence: number,
	options: HrvAudioOptions = {}
): HrvAudioModulation {
	const min = clamp(options.minAmplitude ?? DEFAULT_MIN_AMPLITUDE, 0, 5);
	const rawMax = options.maxAmplitude ?? DEFAULT_MAX_AMPLITUDE;
	const max = Math.max(min, clamp(rawMax, 0, 5));
	const coh = clamp(smoothedCoherence, 0, MAX_COHERENCE);
	const layerRichness = coh / MAX_COHERENCE;
	const amplitudeScale = min + (max - min) * layerRichness;
	return {
		amplitudeScale,
		layerRichness,
		zone: zoneFor(coh),
		recommendDeepen: coh >= DEEPEN_RECOMMENDATION_THRESHOLD
	};
}

/**
 * Convert a baseline master volume and modulation snapshot into the
 * actual preview volume that should be written to the shared audio
 * runtime.
 */
export function previewVolumeFromModulation(
	baselineVolume: number,
	modulation: HrvAudioModulation
): number {
	return clamp(baselineVolume * modulation.amplitudeScale, 0, 1);
}

/**
 * Stateful smoother. Holds an EMA of the coherence score so a
 * single noisy reading does not swing the audio envelope. Use one
 * smoother per subject; reset via `reset()` between sessions.
 */
export class HrvAudioSmoother {
	private ema: number | null = null;
	private readonly alpha: number;

	constructor(private readonly options: HrvAudioOptions = {}) {
		this.alpha = clamp(
			options.smoothingAlpha ?? DEFAULT_SMOOTHING_ALPHA,
			0,
			1
		);
	}

	/** Feed a new sample, return the updated modulation snapshot. */
	update(sample: HrvSample): HrvAudioModulation {
		const raw = Number.isFinite(sample.coherence) ? sample.coherence : 0;
		if (this.ema === null || this.alpha === 0) {
			this.ema = raw;
		} else {
			this.ema = this.alpha * raw + (1 - this.alpha) * this.ema;
		}
		return coherenceToModulation(this.ema, this.options);
	}

	/** Read the current modulation without feeding a new sample. */
	current(): HrvAudioModulation {
		return coherenceToModulation(this.ema ?? 0, this.options);
	}

	/** Reset smoother state between sessions. */
	reset(): void {
		this.ema = null;
	}
}

/**
 * Convenience: drive an entire sample series through the smoother
 * and return the final modulation. Primarily for tests and offline
 * replay — in live code the consumer holds the smoother between
 * ticks.
 */
export function playSeries(
	samples: ReadonlyArray<HrvSample>,
	options: HrvAudioOptions = {}
): HrvAudioModulation {
	const s = new HrvAudioSmoother(options);
	let last: HrvAudioModulation = s.current();
	for (const sample of samples) {
		last = s.update(sample);
	}
	return last;
}
