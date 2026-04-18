// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Haptic Pattern Builder + Runtime Edge Cases

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildVibratePattern, sequenceDurationMs } from '../pattern-builder';
import { HAPTIC_MIN_PULSE_MS } from '../types';

describe('pattern-builder — clamp branches', () => {
	it('negative amplitude falls through the clamp01 < 0 branch', () => {
		const out = buildVibratePattern({
			kind: 'sine',
			frequencyHz: 10,
			intensity: -100,
			durationSec: 0.5
		});
		expect(out[0]).toBe(HAPTIC_MIN_PULSE_MS);
	});

	it('amplitude > 1 falls through the clamp01 > 1 branch', () => {
		const out = buildVibratePattern({
			kind: 'sine',
			frequencyHz: 10,
			intensity: 999,
			durationSec: 0.5
		});
		// Sine uses full duration × 1.0 after clamping → >= min pulse
		expect(out[0]).toBeGreaterThan(HAPTIC_MIN_PULSE_MS);
	});

	it('NaN frequency lands on the clampPositive NaN branch (min = 0.1)', () => {
		const out = buildVibratePattern({
			kind: 'pulse',
			frequencyHz: Number.NaN,
			intensity: 0.5,
			durationSec: 0.5
		});
		expect(out.length).toBeGreaterThan(0);
		expect(sequenceDurationMs(out)).toBeLessThanOrEqual(500);
	});

	it('frequency below min (e.g. 0.05) clamps to 0.1', () => {
		const out = buildVibratePattern({
			kind: 'pulse',
			frequencyHz: 0.05,
			intensity: 0.5,
			durationSec: 1
		});
		expect(out.length).toBeGreaterThan(0);
	});

	it('frequency above max (e.g. 500) clamps to 200', () => {
		const out = buildVibratePattern({
			kind: 'pulse',
			frequencyHz: 500,
			intensity: 0.5,
			durationSec: 0.5
		});
		expect(out.length).toBeGreaterThan(0);
	});
});

describe('pattern-builder — wave envelope edge cases', () => {
	it('single-cycle wave takes the divide-by-zero guard (cycles - 1 → 0)', () => {
		// durationSec small enough to fit exactly one cycle
		const out = buildVibratePattern({
			kind: 'wave',
			frequencyHz: 2,
			intensity: 0.8,
			durationSec: 0.5
		});
		expect(out.length).toBeGreaterThan(0);
	});

	it('wave emits the empty-sequence fallback when total is too small', () => {
		// Extremely small duration + high frequency → accumulator breaks early
		const out = buildVibratePattern({
			kind: 'wave',
			frequencyHz: 100,
			intensity: 0.99,
			durationSec: 0.01
		});
		// Fallback push keeps length at least 1
		expect(out.length).toBeGreaterThanOrEqual(1);
	});

	it('wave total duration never exceeds the requested totalMs', () => {
		const totalMs = 500;
		const out = buildVibratePattern({
			kind: 'wave',
			frequencyHz: 3,
			intensity: 0.5,
			durationSec: totalMs / 1000
		});
		expect(sequenceDurationMs(out)).toBeLessThanOrEqual(totalMs);
	});
});

describe('haptic-runtime — auto-stop timeout', () => {
	let vibrate: ReturnType<typeof vi.fn>;

	beforeEach(async () => {
		(await import('vitest')).vi.resetModules();
		vibrate = vi.fn().mockReturnValue(true);
		Object.defineProperty(navigator, 'vibrate', {
			value: vibrate,
			configurable: true,
			writable: true
		});
	});

	afterEach(async () => {
		const mod = await import('../haptic-runtime.svelte');
		mod.haptic.stop();
	});

	it('playing flips to false after the sequence completes', async () => {
		const { haptic } = await import('../haptic-runtime.svelte');
		haptic.start({
			kind: 'impulse',
			frequencyHz: 1,
			intensity: 0.5,
			durationSec: 0.05
		});
		expect(haptic.playing).toBe(true);
		await new Promise((r) => setTimeout(r, 250));
		expect(haptic.playing).toBe(false);
	});

	it('vibrate returning false yields playing=false', async () => {
		vibrate.mockReturnValue(false);
		const { haptic } = await import('../haptic-runtime.svelte');
		const ok = haptic.start({
			kind: 'impulse',
			frequencyHz: 1,
			intensity: 0.5,
			durationSec: 0.1
		});
		expect(ok).toBe(false);
		expect(haptic.playing).toBe(false);
	});

	it('stop calls vibrate(0) when supported=true (line 108 branch)', async () => {
		const { haptic } = await import('../haptic-runtime.svelte');
		haptic.start({
			kind: 'sine',
			frequencyHz: 10,
			intensity: 0.5,
			durationSec: 5
		});
		vibrate.mockClear();
		haptic.stop();
		expect(vibrate).toHaveBeenCalledWith(0);
	});
});

describe('haptic-runtime — globalThis.navigator undefined guards', () => {
	let originalDescriptor: PropertyDescriptor | undefined;

	beforeEach(async () => {
		(await import('vitest')).vi.resetModules();
		originalDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
		// Make the runtime's `typeof navigator === 'undefined'` guard fire.
		Object.defineProperty(globalThis, 'navigator', {
			value: undefined,
			configurable: true,
			writable: true
		});
	});

	afterEach(() => {
		if (originalDescriptor) {
			Object.defineProperty(globalThis, 'navigator', originalDescriptor);
		}
	});

	it('detectSupport returns false when navigator is undefined', async () => {
		const { haptic } = await import('../haptic-runtime.svelte');
		expect(haptic.supported).toBe(false);
	});

	it('start still records the pattern even without navigator', async () => {
		const { haptic } = await import('../haptic-runtime.svelte');
		const ok = haptic.start({
			kind: 'sine',
			frequencyHz: 10,
			intensity: 0.5,
			durationSec: 0.2
		});
		expect(ok).toBe(false);
		expect(haptic.active?.kind).toBe('sine');
		expect(haptic.lastSequence.length).toBeGreaterThan(0);
	});
});
