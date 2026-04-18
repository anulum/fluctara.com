// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Haptic Pattern Builder (pure)
//
// Convert a `HapticPattern` into a `navigator.vibrate`-compatible
// interleaved `on, off, on, off, …` millisecond sequence. Intensity
// is encoded in the duty cycle (longer `on` pulses at higher
// intensity) since the Vibration API has no amplitude control.

import {
	HAPTIC_MAX_SEQUENCE_MS,
	HAPTIC_MIN_PULSE_MS,
	type HapticPattern
} from './types';

function clamp01(x: number): number {
	if (!Number.isFinite(x)) return 0;
	if (x < 0) return 0;
	if (x > 1) return 1;
	return x;
}

function clampPositive(x: number, min: number, max: number): number {
	if (!Number.isFinite(x)) return min;
	if (x < min) return min;
	if (x > max) return max;
	return x;
}

/**
 * Build a vibrate-compatible pattern sequence. The returned array
 * alternates between "vibration on" and "vibration off" durations in
 * milliseconds. Total duration is capped at `HAPTIC_MAX_SEQUENCE_MS`
 * so that pathological parameters cannot lock the device for minutes.
 */
export function buildVibratePattern(pattern: HapticPattern): number[] {
	const frequency = clampPositive(pattern.frequencyHz, 0.1, 200);
	const intensity = clamp01(pattern.intensity);
	const totalMs = Math.min(
		HAPTIC_MAX_SEQUENCE_MS,
		Math.max(50, pattern.durationSec * 1000)
	);
	const periodMs = 1000 / frequency;

	switch (pattern.kind) {
		case 'sine':
			// Continuous vibration with a long sustained pulse scaled by
			// intensity. The "sine" feels like a smooth drone on most
			// devices because the Vibration API cannot modulate amplitude.
			return [Math.min(totalMs, Math.max(HAPTIC_MIN_PULSE_MS, totalMs * intensity))];

		case 'pulse': {
			const onMs = Math.max(HAPTIC_MIN_PULSE_MS, periodMs * intensity);
			const offMs = Math.max(HAPTIC_MIN_PULSE_MS, periodMs * (1 - intensity));
			return fillSequence(onMs, offMs, totalMs);
		}

		case 'wave': {
			// Ramping on/off times across the duration — starts sparse,
			// peaks at the middle, fades back out. Produces a wave-like
			// swell when played through a vibration motor.
			return buildWave(frequency, intensity, totalMs);
		}

		case 'impulse':
		default:
			return [Math.max(HAPTIC_MIN_PULSE_MS, 200 * intensity)];
	}
}

function fillSequence(onMs: number, offMs: number, totalMs: number): number[] {
	const seq: number[] = [];
	let remaining = totalMs;
	while (remaining > 0) {
		const on = Math.min(onMs, remaining);
		seq.push(on);
		remaining -= on;
		if (remaining <= 0) break;
		const off = Math.min(offMs, remaining);
		seq.push(off);
		remaining -= off;
	}
	return seq;
}

function buildWave(frequency: number, intensity: number, totalMs: number): number[] {
	const periodMs = 1000 / frequency;
	const cycles = Math.max(1, Math.floor(totalMs / periodMs));
	const seq: number[] = [];
	let accumulated = 0;
	for (let i = 0; i < cycles; i++) {
		const envelope = Math.sin((Math.PI * i) / Math.max(1, cycles - 1));
		const onMs = Math.max(HAPTIC_MIN_PULSE_MS, periodMs * 0.5 * envelope * intensity);
		const offMs = Math.max(HAPTIC_MIN_PULSE_MS, periodMs * 0.5);
		if (accumulated + onMs + offMs > totalMs) break;
		seq.push(onMs, offMs);
		accumulated += onMs + offMs;
	}
	if (seq.length === 0) seq.push(HAPTIC_MIN_PULSE_MS);
	return seq;
}

/**
 * Total wall-clock duration of a vibrate pattern sequence in ms.
 */
export function sequenceDurationMs(sequence: number[]): number {
	let sum = 0;
	for (const ms of sequence) sum += ms;
	return sum;
}
