// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Haptic Pattern Builder Tests

import { describe, expect, it } from 'vitest';
import { buildVibratePattern, sequenceDurationMs } from '../pattern-builder';
import { HAPTIC_MAX_SEQUENCE_MS, HAPTIC_MIN_PULSE_MS } from '../types';

describe('buildVibratePattern — sine', () => {
	it('returns a single sustained pulse', () => {
		const out = buildVibratePattern({
			kind: 'sine',
			frequencyHz: 10,
			intensity: 0.8,
			durationSec: 2
		});
		expect(out).toHaveLength(1);
		expect(out[0]).toBeGreaterThan(HAPTIC_MIN_PULSE_MS);
	});

	it('pulse length scales with intensity', () => {
		const low = buildVibratePattern({
			kind: 'sine',
			frequencyHz: 10,
			intensity: 0.1,
			durationSec: 2
		});
		const high = buildVibratePattern({
			kind: 'sine',
			frequencyHz: 10,
			intensity: 0.9,
			durationSec: 2
		});
		expect(high[0]).toBeGreaterThan(low[0]);
	});

	it('zero-intensity falls back to the minimum pulse', () => {
		const out = buildVibratePattern({
			kind: 'sine',
			frequencyHz: 10,
			intensity: 0,
			durationSec: 2
		});
		expect(out[0]).toBe(HAPTIC_MIN_PULSE_MS);
	});
});

describe('buildVibratePattern — pulse', () => {
	it('alternates on/off for the requested frequency', () => {
		const out = buildVibratePattern({
			kind: 'pulse',
			frequencyHz: 2,
			intensity: 0.5,
			durationSec: 1
		});
		// 2 Hz → 500 ms period; 1 s run → ~2 cycles → 3 or 4 segments
		expect(out.length).toBeGreaterThanOrEqual(2);
		expect(out.length).toBeLessThanOrEqual(6);
	});

	it('caps total duration at HAPTIC_MAX_SEQUENCE_MS', () => {
		const out = buildVibratePattern({
			kind: 'pulse',
			frequencyHz: 1,
			intensity: 0.5,
			durationSec: 10_000 // 10 000 s — way over the cap
		});
		expect(sequenceDurationMs(out)).toBeLessThanOrEqual(HAPTIC_MAX_SEQUENCE_MS);
	});

	it('every non-tail segment respects the minimum-pulse floor', () => {
		const out = buildVibratePattern({
			kind: 'pulse',
			frequencyHz: 100,
			intensity: 0.99,
			durationSec: 0.5
		});
		// The last segment can be shorter because `fillSequence` caps it at
		// the remaining budget so the total duration is honoured.
		for (let i = 0; i < out.length - 1; i++) {
			expect(out[i]).toBeGreaterThanOrEqual(HAPTIC_MIN_PULSE_MS);
		}
	});
});

describe('buildVibratePattern — wave', () => {
	it('returns an on/off sequence', () => {
		const out = buildVibratePattern({
			kind: 'wave',
			frequencyHz: 2,
			intensity: 0.8,
			durationSec: 2
		});
		expect(out.length).toBeGreaterThanOrEqual(2);
		expect(out.length % 2).toBe(0);
	});

	it('never exceeds the requested duration', () => {
		const totalMs = 1_500;
		const out = buildVibratePattern({
			kind: 'wave',
			frequencyHz: 4,
			intensity: 0.7,
			durationSec: totalMs / 1000
		});
		expect(sequenceDurationMs(out)).toBeLessThanOrEqual(totalMs);
	});
});

describe('buildVibratePattern — impulse', () => {
	it('returns a single short pulse scaled by intensity', () => {
		const out = buildVibratePattern({
			kind: 'impulse',
			frequencyHz: 10,
			intensity: 0.5,
			durationSec: 0.2
		});
		expect(out).toHaveLength(1);
		expect(out[0]).toBeGreaterThanOrEqual(HAPTIC_MIN_PULSE_MS);
	});
});

describe('buildVibratePattern — edge cases', () => {
	it('clamps negative frequency to minimum', () => {
		const out = buildVibratePattern({
			kind: 'pulse',
			frequencyHz: -5,
			intensity: 0.5,
			durationSec: 1
		});
		expect(sequenceDurationMs(out)).toBeGreaterThan(0);
	});

	it('clamps intensity above 1 to 1', () => {
		const out = buildVibratePattern({
			kind: 'sine',
			frequencyHz: 10,
			intensity: 5,
			durationSec: 0.5
		});
		expect(out[0]).toBeGreaterThan(0);
	});

	it('NaN intensity falls back to zero', () => {
		const out = buildVibratePattern({
			kind: 'sine',
			frequencyHz: 10,
			intensity: Number.NaN,
			durationSec: 0.5
		});
		expect(out[0]).toBe(HAPTIC_MIN_PULSE_MS);
	});

	it('sequenceDurationMs sums an array correctly', () => {
		expect(sequenceDurationMs([10, 20, 30])).toBe(60);
		expect(sequenceDurationMs([])).toBe(0);
	});
});
