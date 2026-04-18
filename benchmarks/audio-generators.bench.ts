// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Audio Generators Micro-Benchmark (pure-TS baseline)
//
//   node node_modules/vitest/dist/cli.js bench benchmarks/audio-generators.bench.ts --run
//
// Measures the pure-TS sample-rate cost of the solfeggio + noise
// generators in `src/lib/audio/generators.ts`. These are the path
// that runs when the WASM engine has not (or cannot) be loaded —
// jsdom tests, SSR, or a browser that failed to fetch the .wasm
// binary. The measured cost at typical block sizes (1 s to 10 s at
// 44.1 kHz) is the baseline the WASM path has to beat end-to-end
// after paying the JS↔WASM boundary cost. See
// `docs/internal/AUDIO_PIPELINE.md` for the full story.

import { bench, describe } from 'vitest';
import { generateNoise, generateSolfeggio } from '../src/lib/audio/generators';

const SR = 44_100;
const AMP = 0.6;

describe('audio / solfeggio generator', () => {
	bench('generateSolfeggio 528 Hz, 1 s block @ 44.1 kHz', () => {
		generateSolfeggio(SR, 528, AMP, 1);
	});
	bench('generateSolfeggio 528 Hz, 10 s block @ 44.1 kHz', () => {
		generateSolfeggio(SR, 528, AMP, 10);
	});
});

describe('audio / noise generator — white', () => {
	bench('generateNoise white, 1 s block @ 44.1 kHz', () => {
		generateNoise(SR, 'white', AMP, 1);
	});
});

describe('audio / noise generator — pink (Paul Kellett)', () => {
	bench('generateNoise pink, 1 s block @ 44.1 kHz', () => {
		generateNoise(SR, 'pink', AMP, 1);
	});
	bench('generateNoise pink, 10 s block @ 44.1 kHz', () => {
		generateNoise(SR, 'pink', AMP, 10);
	});
});

describe('audio / noise generator — brown', () => {
	bench('generateNoise brown, 1 s block @ 44.1 kHz', () => {
		generateNoise(SR, 'brown', AMP, 1);
	});
});
