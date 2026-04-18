// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Compute Backend Micro-Benchmark (vitest bench)
//
//   node node_modules/vitest/dist/cli.js bench benchmarks/compute-backend.bench.ts --run
//
// Measures the per-call cost of each fade-curve + phase-helper that
// the session runtime consumes. Uses vitest's bench() so results land
// in the standard bench reporter alongside test output. The current
// pass benchmarks only the pure-TS path; a WASM pass can be added
// once the build environment has `setComputeBackend('wasm', …)`
// wiring available at bench-start time.

import { bench, describe } from 'vitest';
import {
	fadeHold,
	fadeLinear,
	fadeLogarithmic,
	fadeRaisedCosine,
	kuramotoMeanPhase,
	kuramotoOrderParameter,
	median,
	phaseDelta,
	phaseWrap
} from '../src/lib/audio/compute-backend';

const fadeInputs = Array.from({ length: 1024 }, (_, i) => i / 1023);
const phaseInputs = Array.from({ length: 1024 }, (_, i) => (i - 512) * 0.013);
const medianSample = Array.from({ length: 50 }, (_, i) => Math.sin(i));
const kuramotoPopulation = new Float64Array(
	Array.from({ length: 32 }, (_, i) => (i * Math.PI) / 16)
);

describe('compute-backend / fade curves', () => {
	let k = 0;
	bench('fadeLinear', () => {
		fadeLinear(fadeInputs[(k++) & 1023]);
	});
	bench('fadeRaisedCosine', () => {
		fadeRaisedCosine(fadeInputs[(k++) & 1023]);
	});
	bench('fadeLogarithmic', () => {
		fadeLogarithmic(fadeInputs[(k++) & 1023]);
	});
	bench('fadeHold', () => {
		fadeHold(fadeInputs[(k++) & 1023]);
	});
});

describe('compute-backend / phase helpers', () => {
	let k = 0;
	bench('phaseWrap', () => {
		phaseWrap(phaseInputs[(k++) & 1023]);
	});
	bench('phaseDelta', () => {
		const j = (k++) & 1023;
		phaseDelta(phaseInputs[j], phaseInputs[(j * 7) & 1023]);
	});
});

describe('compute-backend / median', () => {
	bench('median(50 samples)', () => {
		median(medianSample);
	});
});

describe('compute-backend / kuramoto', () => {
	bench('kuramotoOrderParameter(32 oscillators)', () => {
		kuramotoOrderParameter(kuramotoPopulation);
	});
	bench('kuramotoMeanPhase(32 oscillators)', () => {
		kuramotoMeanPhase(kuramotoPopulation);
	});
});
