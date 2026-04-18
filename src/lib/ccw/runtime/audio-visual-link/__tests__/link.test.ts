// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Audio ↔ Visual Link Tests

import { describe, expect, it } from 'vitest';
import { AudioVisualSmoother, frameToModulation } from '../link';
import {
	BAND_EDGES_HZ,
	CHAKRA_FREQUENCIES,
	CHAKRA_HUE_DEG,
	CHAKRA_ORDER
} from '../types';
import type { AudioFrame } from '../types';

const SR = 44_100;
const FFT = 1024;
const BIN_STEP = SR / 2 / FFT; // ~21.53 Hz per bin

function zeros(n: number): number[] {
	return new Array(n).fill(0);
}

function frameWithPeakAtHz(centreHz: number, magnitude = 1): AudioFrame {
	const mags = zeros(FFT);
	const bin = Math.max(0, Math.min(FFT - 1, Math.round(centreHz / BIN_STEP)));
	mags[bin] = magnitude;
	return { magnitudes: mags, sampleRate: SR, fftSize: FFT };
}

function uniformFrame(magnitude = 0.5): AudioFrame {
	return {
		magnitudes: new Array(FFT).fill(magnitude),
		sampleRate: SR,
		fftSize: FFT
	};
}

describe('frameToModulation — empty / silent frames', () => {
	it('zero-length magnitudes return floor modulation', () => {
		const out = frameToModulation({ magnitudes: [], sampleRate: SR, fftSize: 0 });
		expect(out.overallEnergy).toBe(0);
		expect(out.brightness).toBeCloseTo(0.3, 5);
		expect(out.scale).toBeCloseTo(0.8, 5);
	});

	it('all-zero spectrum → energy 0, brightness floor 0.3', () => {
		const out = frameToModulation({
			magnitudes: zeros(FFT),
			sampleRate: SR,
			fftSize: FFT
		});
		expect(out.overallEnergy).toBe(0);
		expect(out.brightness).toBeCloseTo(0.3, 5);
	});

	it('bandEnergy values are all zero when nothing is present', () => {
		const out = frameToModulation({
			magnitudes: zeros(FFT),
			sampleRate: SR,
			fftSize: FFT
		});
		expect(Object.values(out.bandEnergy).every((e) => e === 0)).toBe(true);
	});
});

describe('frameToModulation — band assignment', () => {
	it('energy in the bass band lights up bandEnergy.bass', () => {
		const out = frameToModulation(frameWithPeakAtHz(100));
		expect(out.bandEnergy.bass).toBeGreaterThan(0);
		expect(out.bandEnergy.treble).toBe(0);
	});

	it('energy in the mid band lights up bandEnergy.mid', () => {
		const out = frameToModulation(frameWithPeakAtHz(1_000));
		expect(out.bandEnergy.mid).toBeGreaterThan(0);
	});

	it('energy in the brilliance band lights up bandEnergy.brilliance', () => {
		const out = frameToModulation(frameWithPeakAtHz(8_000));
		expect(out.bandEnergy.brilliance).toBeGreaterThan(0);
	});

	it('frequencies beyond top edge do not contribute', () => {
		const mags = zeros(FFT);
		mags[FFT - 1] = 1; // Nyquist region, ~22 kHz — above BAND_EDGES_HZ.top
		const out = frameToModulation({ magnitudes: mags, sampleRate: SR, fftSize: FFT });
		expect(out.bandEnergy.brilliance).toBe(0);
	});

	it('bandEnergy never exceeds 1 even with full-scale magnitudes', () => {
		const out = frameToModulation(uniformFrame(1));
		for (const e of Object.values(out.bandEnergy)) {
			expect(e).toBeLessThanOrEqual(1);
		}
	});
});

describe('frameToModulation — chakra classification', () => {
	it('peak near root frequency → dominant root, hue = root hue', () => {
		const out = frameToModulation(frameWithPeakAtHz(CHAKRA_FREQUENCIES.root));
		expect(out.dominantChakra).toBe('root');
		expect(out.hueDeg).toBeCloseTo(CHAKRA_HUE_DEG.root, 5);
	});

	it('peak near heart frequency → dominant heart', () => {
		const out = frameToModulation(frameWithPeakAtHz(CHAKRA_FREQUENCIES.heart));
		expect(out.dominantChakra).toBe('heart');
	});

	it('peak near crown frequency → dominant crown', () => {
		const out = frameToModulation(frameWithPeakAtHz(CHAKRA_FREQUENCIES.crown));
		expect(out.dominantChakra).toBe('crown');
	});

	it('each chakra activation is non-negative', () => {
		const out = frameToModulation(uniformFrame());
		for (const id of CHAKRA_ORDER) {
			expect(out.chakraActivation[id]).toBeGreaterThanOrEqual(0);
		}
	});

	it('no chakra band hit → hue falls back to spectral centroid', () => {
		// Peak at 5 kHz — above every chakra centre + 40 Hz tolerance.
		const out = frameToModulation(frameWithPeakAtHz(5_000));
		expect(out.dominantChakra).toBeDefined();
		expect(out.chakraActivation[out.dominantChakra]).toBe(0);
		expect(out.hueDeg).toBeGreaterThan(0);
	});
});

describe('frameToModulation — hue mapping', () => {
	it('centroid below the floor returns 0°', () => {
		// all zero magnitudes → centroid 0 → hue 0 (chakra path also empty)
		const out = frameToModulation({
			magnitudes: zeros(FFT),
			sampleRate: SR,
			fftSize: FFT
		});
		expect(out.hueDeg).toBe(0);
	});

	it('higher centroid → larger hue degree', () => {
		const low = frameToModulation(frameWithPeakAtHz(100));
		const high = frameToModulation(frameWithPeakAtHz(5_000));
		// Peak at 100 Hz is near root → chakra path gives a low hue (≈ 0°)
		// Peak at 5 kHz is outside any chakra band → centroid path kicks in
		expect(high.hueDeg).toBeGreaterThan(low.hueDeg);
	});

	it('hueDeg stays in [0, 360)', () => {
		const out = frameToModulation(frameWithPeakAtHz(20_000));
		expect(out.hueDeg).toBeGreaterThanOrEqual(0);
		expect(out.hueDeg).toBeLessThan(360);
	});
});

describe('frameToModulation — brightness + scale', () => {
	it('full-scale uniform frame yields max brightness and scale', () => {
		const out = frameToModulation(uniformFrame(1));
		expect(out.brightness).toBeCloseTo(1, 5);
		expect(out.scale).toBeCloseTo(1.4, 5);
	});

	it('half-scale uniform frame sits in the middle of the envelope', () => {
		const out = frameToModulation(uniformFrame(0.5));
		expect(out.brightness).toBeGreaterThan(0.3);
		expect(out.brightness).toBeLessThan(1);
		expect(out.scale).toBeGreaterThan(0.8);
		expect(out.scale).toBeLessThan(1.4);
	});

	it('custom scale bounds propagate', () => {
		const out = frameToModulation(uniformFrame(1), { minScale: 0.4, maxScale: 2.2 });
		expect(out.scale).toBeCloseTo(2.2, 5);
	});

	it('max < min clamps to min', () => {
		const out = frameToModulation(uniformFrame(1), { minScale: 1.5, maxScale: 0.5 });
		expect(out.scale).toBeCloseTo(1.5, 5);
	});
});

describe('frameToModulation — robustness', () => {
	it('non-finite magnitudes are skipped', () => {
		const mags = zeros(FFT);
		// Bin 5 ≈ 108 Hz (bass band), bin 10 ≈ 215 Hz (bass band).
		mags[5] = Number.NaN;
		mags[10] = Number.POSITIVE_INFINITY;
		// Bin 8 ≈ 172 Hz — also inside the bass band.
		mags[8] = 0.5;
		const out = frameToModulation({ magnitudes: mags, sampleRate: SR, fftSize: FFT });
		// only the finite mags[8] = 0.5 should contribute → mean across
		// the bass window is 0.5 / 1 = 0.5
		expect(out.bandEnergy.bass).toBeCloseTo(0.5, 5);
	});

	it('negative magnitudes are ignored', () => {
		const mags = zeros(FFT);
		mags[10] = -1;
		const out = frameToModulation({ magnitudes: mags, sampleRate: SR, fftSize: FFT });
		expect(out.overallEnergy).toBe(0);
	});

	it('sampleRate 0 produces an all-zero output', () => {
		const out = frameToModulation({ magnitudes: [0.5, 0.5, 0.5], sampleRate: 0, fftSize: 3 });
		expect(out.overallEnergy).toBe(0);
	});
});

describe('AudioVisualSmoother', () => {
	it('first update seeds the EMA with the new values', () => {
		const s = new AudioVisualSmoother({ smoothingAlpha: 1 });
		const out = s.update(uniformFrame(0.5));
		expect(out.overallEnergy).toBeCloseTo(0.5, 5);
	});

	it('EMA with alpha=0.5 averages the trailing window', () => {
		const s = new AudioVisualSmoother({ smoothingAlpha: 0.5 });
		s.update(uniformFrame(0)); // ema starts from 0
		const second = s.update(uniformFrame(1));
		expect(second.overallEnergy).toBeCloseTo(0.5, 5);
	});

	it('brightness stays in [0, 1]', () => {
		const s = new AudioVisualSmoother();
		const out = s.update(uniformFrame(1));
		expect(out.brightness).toBeGreaterThan(0);
		expect(out.brightness).toBeLessThanOrEqual(1);
	});

	it('reset() restores the floor state', () => {
		const s = new AudioVisualSmoother();
		s.update(uniformFrame(1));
		s.reset();
		const after = s.update(uniformFrame(0));
		expect(after.overallEnergy).toBeCloseTo(0, 5);
	});

	it('custom min / max scale bounds flow through', () => {
		const s = new AudioVisualSmoother({
			minScale: 0.1,
			maxScale: 3,
			smoothingAlpha: 1
		});
		const out = s.update(uniformFrame(1));
		expect(out.scale).toBeCloseTo(3, 5);
	});
});
