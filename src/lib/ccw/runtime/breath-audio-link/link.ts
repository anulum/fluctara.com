// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Breath ↔ Audio Cross-Modal Coupling (pure)
//
// Turns a `BreathPosition` from `runtime/breath/breath-timeline` into
// an amplitude envelope + optional beat-rate hint that the audio
// runtime can apply to the active scene. Pure by design — no Web
// Audio dependency, no Svelte reactivity. The consumer reads the
// output of `breathToAudio(position, pattern)` and calls
// `audio.setVolume(...)` / `audio.setSceneTypeEnabled(...)` itself.

import type { BreathPattern, BreathPosition } from '$lib/ccw/runtime/breath/types';
import type {
	BreathAudioModulation,
	BreathAudioOptions,
	BreathDepth
} from './types';
import {
	DEEP_BREATH_BPM_CEILING,
	DEFAULT_MAX_AMPLITUDE,
	DEFAULT_MIN_AMPLITUDE,
	LIGHT_BREATH_BPM_FLOOR
} from './types';

function clamp(x: number, lo: number, hi: number): number {
	if (x < lo) return lo;
	if (x > hi) return hi;
	return x;
}

/**
 * Raised-cosine envelope from `min` at `progress = 0` to `max` at
 * `progress = 1`. Matches the crossfade / equal-power curve used by
 * `runtime/audio/crossfade`, so volume swings between breath phases
 * are click-free.
 */
function raisedCosine(progress: number, min: number, max: number): number {
	const p = clamp(progress, 0, 1);
	const shape = 0.5 * (1 - Math.cos(Math.PI * p));
	return min + (max - min) * shape;
}

function depthFromBpm(bpm: number): BreathDepth {
	if (!Number.isFinite(bpm)) return 'medium';
	if (bpm <= DEEP_BREATH_BPM_CEILING) return 'deep';
	if (bpm >= LIGHT_BREATH_BPM_FLOOR) return 'light';
	return 'medium';
}

/**
 * Map a breath position + pattern to an audio modulation snapshot.
 *
 * Amplitude schedule per phase:
 *   - inhale  → raised-cosine climb from `min` to `max`
 *   - hold_in → flat at `max`
 *   - exhale  → raised-cosine descent from `max` to `min`
 *   - hold_out→ flat at `min`
 *
 * Beat hint: when `coherentCoupling` is on (default), the recommended
 * beat frequency equals the breath cycle frequency in Hz. A 6 bpm
 * pattern → 0.1 Hz beat hint; an alpha-band pattern at ~10 s / cycle
 * → 0.1 Hz hint. Consumers can ignore the hint or clamp it into a
 * sensible range before applying.
 */
export function breathToAudio(
	position: BreathPosition,
	pattern: BreathPattern,
	options: BreathAudioOptions = {}
): BreathAudioModulation {
	const minA = options.minAmplitude ?? DEFAULT_MIN_AMPLITUDE;
	const maxA = options.maxAmplitude ?? DEFAULT_MAX_AMPLITUDE;
	const coherent = options.coherentCoupling ?? true;

	const low = clamp(minA, 0, 1);
	const high = clamp(maxA, low, 1); // high must not drop below low

	let amplitudeScale: number;
	switch (position.phase) {
		case 'inhale':
			amplitudeScale = raisedCosine(position.phaseProgress, low, high);
			break;
		case 'hold_in':
			amplitudeScale = high;
			break;
		case 'exhale':
			amplitudeScale = raisedCosine(1 - position.phaseProgress, low, high);
			break;
		case 'hold_out':
			amplitudeScale = low;
			break;
	}

	const cycleSec = position.cycleDurationSec;
	const cycleHz = cycleSec > 0 ? 1 / cycleSec : 0;
	const bpm = cycleHz * 60;
	const beatHintHz = coherent && cycleHz > 0 ? cycleHz : undefined;

	// cycleSec ≤ 0 means we have no breath-rate data yet (first tick,
	// malformed pattern). Default to 'medium' so the caller doesn't
	// slam into 'deep' on startup just because the rate is missing.
	const recommendedDepth =
		cycleSec > 0 ? depthFromBpm(bpm) : ('medium' as const);

	return {
		amplitudeScale: clamp(amplitudeScale, 0, 1),
		beatHintHz,
		recommendedDepth,
		phase: position.phase
	};
}

/**
 * Integrate amplitude over a full cycle to produce a single RMS-like
 * scalar — useful for UI indicators that show "average boost" when
 * the user is picking breath patterns. Returns a number in
 * `[minAmplitude, maxAmplitude]`.
 */
export function cycleMeanAmplitude(
	pattern: BreathPattern,
	options: BreathAudioOptions = {}
): number {
	const low = clamp(options.minAmplitude ?? DEFAULT_MIN_AMPLITUDE, 0, 1);
	const high = clamp(options.maxAmplitude ?? DEFAULT_MAX_AMPLITUDE, low, 1);
	const i = Math.max(0, pattern.inhale);
	const h1 = Math.max(0, pattern.holdIn);
	const e = Math.max(0, pattern.exhale);
	const h2 = Math.max(0, pattern.holdOut);
	const total = i + h1 + e + h2;
	if (total === 0) return (low + high) / 2;
	// Average of raised-cosine is (low + high) / 2 over inhale/exhale.
	const riseAvg = (low + high) / 2;
	const fallAvg = (low + high) / 2;
	const weighted = i * riseAvg + h1 * high + e * fallAvg + h2 * low;
	return weighted / total;
}
