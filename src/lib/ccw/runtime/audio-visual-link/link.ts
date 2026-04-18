// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Audio ↔ Visual Cross-Modal Coupling (pure)
//
// Audio runtime → visual modulation. Given a normalised FFT frame
// (typically `getByteFrequencyData()` / 255) the module derives
// band energies, a hue from the spectral centroid, brightness +
// scale envelopes, and a per-chakra activation map. The consumer
// reads this on every animation frame and pipes it into cymatic /
// VIBRANA / chakra / XR surfaces.

import type {
	AudioFrame,
	AudioVisualOptions,
	ChakraId,
	VisualModulation
} from './types';
import {
	BAND_EDGES_HZ,
	CHAKRA_FREQUENCIES,
	CHAKRA_HUE_DEG,
	CHAKRA_ORDER,
	DEFAULT_MAX_SCALE,
	DEFAULT_MIN_SCALE,
	DEFAULT_SMOOTHING_ALPHA
} from './types';

function clamp(x: number, lo: number, hi: number): number {
	if (!Number.isFinite(x)) return lo;
	if (x < lo) return lo;
	if (x > hi) return hi;
	return x;
}

function binToHz(binIndex: number, frame: AudioFrame): number {
	const total = frame.magnitudes.length;
	if (total === 0 || frame.sampleRate <= 0) return 0;
	// Standard analyser bin mapping: bin center = i · (sampleRate / 2) / N.
	return (binIndex * (frame.sampleRate / 2)) / total;
}

function bandEnergy(
	frame: AudioFrame,
	loHz: number,
	hiHz: number
): number {
	const total = frame.magnitudes.length;
	if (total === 0) return 0;
	const binStep = frame.sampleRate > 0 ? frame.sampleRate / 2 / total : 1;
	const loBin = Math.max(0, Math.floor(loHz / binStep));
	const hiBin = Math.min(total, Math.ceil(hiHz / binStep));
	if (hiBin <= loBin) return 0;
	let sum = 0;
	let n = 0;
	for (let i = loBin; i < hiBin; i++) {
		const v = frame.magnitudes[i];
		if (Number.isFinite(v) && v > 0) {
			sum += v;
			n += 1;
		}
	}
	return n === 0 ? 0 : clamp(sum / n, 0, 1);
}

function spectralCentroidHz(frame: AudioFrame): number {
	const total = frame.magnitudes.length;
	if (total === 0) return 0;
	let weighted = 0;
	let sum = 0;
	for (let i = 0; i < total; i++) {
		const v = frame.magnitudes[i];
		if (!Number.isFinite(v) || v <= 0) continue;
		const hz = binToHz(i, frame);
		weighted += hz * v;
		sum += v;
	}
	return sum > 0 ? weighted / sum : 0;
}

function dominantChakraOf(frame: AudioFrame): { id: ChakraId; activation: Record<ChakraId, number> } {
	const activation = {} as Record<ChakraId, number>;
	// ±10 Hz around each centre — narrower than the minimum centre
	// spacing (root 194, sacral 210 → 16 Hz apart) so closely-spaced
	// chakras do not both light up on a single peak.
	const BAND_HALF_WIDTH_HZ = 10;
	let best: ChakraId = CHAKRA_ORDER[0];
	let bestVal = -Infinity;
	for (const id of CHAKRA_ORDER) {
		const centre = CHAKRA_FREQUENCIES[id];
		const e = bandEnergy(frame, centre - BAND_HALF_WIDTH_HZ, centre + BAND_HALF_WIDTH_HZ);
		activation[id] = e;
		if (e > bestVal) {
			bestVal = e;
			best = id;
		}
	}
	return { id: best, activation };
}

function hueFromCentroid(centroidHz: number): number {
	// Map 0 Hz → red (0°), 8 kHz → violet (320°). The mapping is
	// logarithmic so low-end energy does not cram into a sliver of
	// the hue wheel.
	if (centroidHz <= 0) return 0;
	const floor = 20;
	const ceil = 8000;
	const clamped = clamp(centroidHz, floor, ceil);
	const t = Math.log(clamped / floor) / Math.log(ceil / floor);
	return clamp(t, 0, 1) * 320;
}

/**
 * Produce a visual modulation from one analyser frame. Stateless —
 * use `AudioVisualSmoother` for the EMA-smoothed variant that a
 * live consumer wants.
 */
export function frameToModulation(
	frame: AudioFrame,
	options: AudioVisualOptions = {}
): VisualModulation {
	const min = clamp(options.minScale ?? DEFAULT_MIN_SCALE, 0.1, 10);
	const max = Math.max(min, clamp(options.maxScale ?? DEFAULT_MAX_SCALE, 0.1, 10));

	const bands = {
		bass: bandEnergy(frame, BAND_EDGES_HZ.bass, BAND_EDGES_HZ.lowMid),
		lowMid: bandEnergy(frame, BAND_EDGES_HZ.lowMid, BAND_EDGES_HZ.mid),
		mid: bandEnergy(frame, BAND_EDGES_HZ.mid, BAND_EDGES_HZ.highMid),
		highMid: bandEnergy(frame, BAND_EDGES_HZ.highMid, BAND_EDGES_HZ.treble),
		treble: bandEnergy(frame, BAND_EDGES_HZ.treble, BAND_EDGES_HZ.brilliance),
		brilliance: bandEnergy(frame, BAND_EDGES_HZ.brilliance, BAND_EDGES_HZ.top)
	};

	const overallEnergy = clamp(
		(bands.bass + bands.lowMid + bands.mid + bands.highMid + bands.treble + bands.brilliance) / 6,
		0,
		1
	);

	const { id: dominantChakra, activation } = dominantChakraOf(frame);
	const centroid = spectralCentroidHz(frame);
	const hueDeg =
		activation[dominantChakra] > 0 ? CHAKRA_HUE_DEG[dominantChakra] : hueFromCentroid(centroid);
	const brightness = clamp(0.3 + 0.7 * overallEnergy, 0, 1);
	const scale = min + (max - min) * overallEnergy;

	return {
		overallEnergy,
		bandEnergy: bands,
		hueDeg,
		brightness,
		scale,
		dominantChakra,
		chakraActivation: activation
	};
}

/**
 * Stateful EMA smoother. One per visual surface. Emit `update()`
 * inside the rAF tick; the returned snapshot's brightness +
 * overall energy are smoothed, while hue / dominant chakra / band
 * split are the raw per-frame values so fast musical transients
 * still register visually.
 */
export class AudioVisualSmoother {
	private overallEma = 0;
	private brightnessEma = 0.3;
	private readonly alpha: number;

	constructor(private readonly options: AudioVisualOptions = {}) {
		this.alpha = clamp(options.smoothingAlpha ?? DEFAULT_SMOOTHING_ALPHA, 0, 1);
	}

	update(frame: AudioFrame): VisualModulation {
		const raw = frameToModulation(frame, this.options);
		this.overallEma = this.alpha * raw.overallEnergy + (1 - this.alpha) * this.overallEma;
		this.brightnessEma = this.alpha * raw.brightness + (1 - this.alpha) * this.brightnessEma;
		const min = clamp(this.options.minScale ?? DEFAULT_MIN_SCALE, 0.1, 10);
		const max = Math.max(min, clamp(this.options.maxScale ?? DEFAULT_MAX_SCALE, 0.1, 10));
		return {
			...raw,
			overallEnergy: this.overallEma,
			brightness: this.brightnessEma,
			scale: min + (max - min) * this.overallEma
		};
	}

	reset(): void {
		this.overallEma = 0;
		this.brightnessEma = 0.3;
	}
}
