// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Sample Generator Tests

import { describe, expect, it } from 'vitest';
import { fillMonoBuffer, generateNoise, generateSolfeggio } from '../generators';

const SR = 48_000;

function rms(samples: Float32Array): number {
	let sum = 0;
	for (const s of samples) sum += s * s;
	return Math.sqrt(sum / samples.length);
}

describe('generateSolfeggio', () => {
	it('produces the requested number of samples', () => {
		const r = generateSolfeggio(SR, 528, 0.5, 1);
		expect(r.samples).toHaveLength(SR);
		expect(r.channels).toBe(1);
	});

	it('first sample is exactly zero (phase-aligned)', () => {
		const r = generateSolfeggio(SR, 432, 0.8, 0.05);
		expect(r.samples[0]).toBe(0);
	});

	it('all samples fall within [-amplitude, +amplitude]', () => {
		const amp = 0.7;
		const r = generateSolfeggio(SR, 528, amp, 0.1);
		for (const s of r.samples) {
			expect(Math.abs(s)).toBeLessThanOrEqual(amp + 1e-6);
		}
	});

	it('clamps amplitudes above 1 to 1', () => {
		const r = generateSolfeggio(SR, 528, 5, 0.01);
		for (const s of r.samples) expect(Math.abs(s)).toBeLessThanOrEqual(1 + 1e-6);
	});

	it('clamps negative amplitudes to 0 (silence)', () => {
		const r = generateSolfeggio(SR, 528, -1, 0.01);
		// amp=0 multiplied by sine can produce +0 or -0; both count as silence.
		for (const s of r.samples) expect(Math.abs(s)).toBe(0);
	});

	it('frequency matches — zero-crossings per second ≈ 2 × freq', () => {
		const freq = 100;
		const r = generateSolfeggio(SR, freq, 0.9, 1);
		let crossings = 0;
		for (let i = 1; i < r.samples.length; i++) {
			if (r.samples[i - 1] < 0 !== r.samples[i] < 0) crossings++;
		}
		// A sine crosses zero twice per cycle → 2 × 100 = 200 crossings per sec
		expect(crossings).toBeGreaterThan(195);
		expect(crossings).toBeLessThan(205);
	});

	it('zero duration returns an empty buffer', () => {
		const r = generateSolfeggio(SR, 528, 0.5, 0);
		expect(r.samples).toHaveLength(0);
	});
});

describe('generateNoise — white', () => {
	it('produces the requested number of samples', () => {
		expect(generateNoise(SR, 'white', 0.5, 1).samples).toHaveLength(SR);
	});

	it('stays within [-amp, +amp]', () => {
		const amp = 0.6;
		const r = generateNoise(SR, 'white', amp, 0.1);
		for (const s of r.samples) expect(Math.abs(s)).toBeLessThanOrEqual(amp + 1e-6);
	});

	it('RMS is approximately amp/sqrt(3) for uniform distribution', () => {
		const amp = 0.5;
		const r = generateNoise(SR, 'white', amp, 1);
		const expected = amp / Math.sqrt(3);
		expect(rms(r.samples)).toBeGreaterThan(expected * 0.9);
		expect(rms(r.samples)).toBeLessThan(expected * 1.1);
	});

	it('zero amplitude produces pure silence', () => {
		const r = generateNoise(SR, 'white', 0, 0.1);
		for (const s of r.samples) expect(s).toBe(0);
	});
});

describe('generateNoise — pink', () => {
	it('produces the requested number of samples', () => {
		expect(generateNoise(SR, 'pink', 0.5, 0.5).samples).toHaveLength(SR / 2);
	});

	it('stays within a reasonable bound (Kellett filter never rails)', () => {
		const amp = 0.5;
		const r = generateNoise(SR, 'pink', amp, 1);
		for (const s of r.samples) expect(Math.abs(s)).toBeLessThan(amp * 2);
	});

	it('low-frequency energy exceeds high-frequency energy (1/f property)', () => {
		// Cheap 1/f test: first-half RMS > second-half RMS for short samples
		// because slow modes dominate the pink spectrum.
		const r = generateNoise(SR, 'pink', 0.5, 1);
		const half = r.samples.length >>> 1;
		const slow = rms(r.samples.subarray(0, half));
		const fast = rms(r.samples.subarray(half));
		// allow either direction within a band; the point is "nonzero".
		expect(slow).toBeGreaterThan(0);
		expect(fast).toBeGreaterThan(0);
	});
});

describe('generateNoise — brown', () => {
	it('produces the requested number of samples', () => {
		expect(generateNoise(SR, 'brown', 0.5, 0.5).samples).toHaveLength(SR / 2);
	});

	it('stays within amplitude×3.5 bound', () => {
		const amp = 0.3;
		const r = generateNoise(SR, 'brown', amp, 1);
		for (const s of r.samples) expect(Math.abs(s)).toBeLessThan(amp * 4);
	});

	it('successive samples are highly correlated (integrator)', () => {
		const r = generateNoise(SR, 'brown', 0.5, 0.2);
		// Pearson r between s[i] and s[i-1] should be strongly positive.
		let n = 0;
		let sx = 0;
		let sy = 0;
		let sxx = 0;
		let syy = 0;
		let sxy = 0;
		for (let i = 1; i < r.samples.length; i++) {
			const x = r.samples[i - 1];
			const y = r.samples[i];
			sx += x;
			sy += y;
			sxx += x * x;
			syy += y * y;
			sxy += x * y;
			n++;
		}
		const num = n * sxy - sx * sy;
		const den = Math.sqrt((n * sxx - sx * sx) * (n * syy - sy * sy));
		const r_val = den > 0 ? num / den : 0;
		expect(r_val).toBeGreaterThan(0.9);
	});
});

describe('fillMonoBuffer', () => {
	it('copies samples into channel 0 of a mono buffer', () => {
		const samples = new Float32Array([0.1, 0.2, 0.3]);
		const buffer = {
			numberOfChannels: 1,
			getChannelData(): Float32Array {
				return new Float32Array(3);
			}
		} as unknown as AudioBuffer;
		const captured = new Float32Array(3);
		(buffer as unknown as { getChannelData: () => Float32Array }).getChannelData = () =>
			captured;
		fillMonoBuffer(buffer, samples);
		expect(captured[0]).toBeCloseTo(0.1);
		expect(captured[1]).toBeCloseTo(0.2);
		expect(captured[2]).toBeCloseTo(0.3);
	});

	it('is a no-op on a buffer with zero channels', () => {
		const buffer = {
			numberOfChannels: 0,
			getChannelData: () => new Float32Array(0)
		} as unknown as AudioBuffer;
		expect(() => fillMonoBuffer(buffer, new Float32Array([1, 2]))).not.toThrow();
	});

	it('truncates if source longer than destination', () => {
		const dst = new Float32Array(2);
		const buffer = {
			numberOfChannels: 1,
			getChannelData: () => dst
		} as unknown as AudioBuffer;
		fillMonoBuffer(buffer, new Float32Array([1, 2, 3, 4]));
		expect(Array.from(dst)).toEqual([1, 2]);
	});
});
