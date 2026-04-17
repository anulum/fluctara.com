// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Web-Audio Sample Generators
//
// Pure sample producers used by the low-level audio controller for
// scene bodies that do not go through the WASM engine:
//   - Solfeggio: a single pure-sine carrier at one frequency.
//   - Noise: white / pink / brown, via the standard Paul Kellett
//     5-pole pink filter and a first-order brownian integrator.
//
// Each `generateXxx` fills a Float32Array so the caller can wrap it
// into an AudioBuffer and hand it to the controller. Separating sample
// generation from Web-Audio context operations keeps the generators
// unit-testable without a real audio graph.

export type NoiseColor = 'white' | 'pink' | 'brown';

export interface GeneratorResult {
	samples: Float32Array;
	channels: 1 | 2;
}

function clampAmplitude(amplitude: number): number {
	if (!Number.isFinite(amplitude)) return 0;
	return Math.max(0, Math.min(1, amplitude));
}

/**
 * Fill a mono Float32Array with a pure sine wave at `frequencyHz`.
 * Amplitude is clamped to `[0, 1]`. The first sample is zero so that
 * successive blocks concatenate without audible clicks.
 */
export function generateSolfeggio(
	sampleRate: number,
	frequencyHz: number,
	amplitude: number,
	durationSec: number
): GeneratorResult {
	const amp = clampAmplitude(amplitude);
	const numSamples = Math.max(0, Math.floor(sampleRate * durationSec));
	const samples = new Float32Array(numSamples);
	const omega = (2 * Math.PI * frequencyHz) / sampleRate;
	for (let i = 0; i < numSamples; i++) {
		samples[i] = amp * Math.sin(omega * i);
	}
	return { samples, channels: 1 };
}

/**
 * Fill a mono Float32Array with noise samples of the requested colour.
 *
 * - **white** — uniform `[-amp, +amp]`.
 * - **pink** — Paul Kellett's economical 5-pole filter with a 6th
 *   coefficient correction. Produces a spectrum within ±0.5 dB of true
 *   `1/f` across the audible band.
 * - **brown** — first-order brownian integrator with a -0.02 leak that
 *   keeps the running average from walking to infinity; result scaled
 *   by 3.5 to match RMS of pink at the same amplitude.
 */
export function generateNoise(
	sampleRate: number,
	color: NoiseColor,
	amplitude: number,
	durationSec: number
): GeneratorResult {
	const amp = clampAmplitude(amplitude);
	const numSamples = Math.max(0, Math.floor(sampleRate * durationSec));
	const samples = new Float32Array(numSamples);
	if (numSamples === 0 || amp === 0) return { samples, channels: 1 };

	if (color === 'white') {
		for (let i = 0; i < numSamples; i++) {
			samples[i] = amp * (Math.random() * 2 - 1);
		}
		return { samples, channels: 1 };
	}

	if (color === 'pink') {
		let b0 = 0,
			b1 = 0,
			b2 = 0,
			b3 = 0,
			b4 = 0,
			b5 = 0,
			b6 = 0;
		for (let i = 0; i < numSamples; i++) {
			const white = Math.random() * 2 - 1;
			b0 = 0.99886 * b0 + white * 0.0555179;
			b1 = 0.99332 * b1 + white * 0.0750759;
			b2 = 0.969 * b2 + white * 0.153852;
			b3 = 0.8665 * b3 + white * 0.3104856;
			b4 = 0.55 * b4 + white * 0.5329522;
			b5 = -0.7616 * b5 - white * 0.016898;
			const pink = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.11;
			b6 = white * 0.115926;
			samples[i] = amp * pink;
		}
		return { samples, channels: 1 };
	}

	// brown
	let last = 0;
	for (let i = 0; i < numSamples; i++) {
		const white = Math.random() * 2 - 1;
		last = (last + 0.02 * white) / 1.02;
		samples[i] = amp * last * 3.5;
	}
	return { samples, channels: 1 };
}

/** Copy `samples` into `buffer` channel 0 (buffer must be mono). */
export function fillMonoBuffer(buffer: AudioBuffer, samples: Float32Array): void {
	if (buffer.numberOfChannels < 1) return;
	const target = buffer.getChannelData(0);
	target.set(samples.subarray(0, Math.min(samples.length, target.length)));
}
