// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Audio Compute Backend Selector
//
// Every DSP helper used by the session runtime has two
// implementations that ship together:
//
//   - Pure TypeScript in `src/lib/audio/generators.ts` and the runtime
//     submodules (`crossfade.ts`, `phase-sync.ts`, …). These are the
//     default; they work in jsdom, during SSR, and before the WASM
//     binary has loaded.
//
//   - Rust, compiled to WebAssembly in `/static/wasm/fluctara_wasm`.
//     Exposed as the module-level functions `fade_linear`,
//     `fade_raised_cosine`, `fade_logarithmic`, `fade_hold`,
//     `phase_wrap`, `phase_delta`, `median_f64`, plus the noise +
//     solfeggio generators on the WasmAudioEngine class.
//
// This wrapper picks between the two. A caller can opt in explicitly
// by calling `setComputeBackend('wasm')` once the WASM binary is
// loaded; otherwise the TS fallback is used. The WASM route is
// retained so the "every compute fn has a Rust path" rule holds
// end-to-end; the TS route stays as the hot-path default because
// sub-ms DSP helpers lose more to a WASM call boundary than they
// gain from the Rust execution.

export type ComputeBackend = 'ts' | 'wasm';

interface WasmHelpers {
	fade_linear(progress: number): number;
	fade_raised_cosine(progress: number): number;
	fade_logarithmic(progress: number): number;
	fade_hold(progress: number): number;
	phase_wrap(rad: number): number;
	phase_delta(a: number, b: number): number;
	median_f64(values: Float64Array): number;
	kuramoto_order_parameter(phases: Float64Array): number;
	kuramoto_mean_phase(phases: Float64Array): number;
}

let backend: ComputeBackend = 'ts';
let wasm: WasmHelpers | null = null;

export function setComputeBackend(next: ComputeBackend, helpers?: WasmHelpers): void {
	if (next === 'wasm' && helpers) {
		wasm = helpers;
		backend = 'wasm';
		return;
	}
	backend = 'ts';
	wasm = null;
}

export function getComputeBackend(): ComputeBackend {
	return backend;
}

// ---- Pure-TS fallbacks (match the Rust fns byte-for-byte) ----

function clamp01(x: number): number {
	if (!Number.isFinite(x)) return 1;
	if (x <= 0) return 0;
	if (x >= 1) return 1;
	return x;
}

const TWO_PI = 2 * Math.PI;

function tsWrap(rad: number): number {
	if (!Number.isFinite(rad)) return 0;
	const m = rad % TWO_PI;
	return m < 0 ? m + TWO_PI : m;
}

function tsDelta(a: number, b: number): number {
	const diff = tsWrap(a - b);
	return diff > Math.PI ? diff - TWO_PI : diff;
}

function tsMedian(values: ReadonlyArray<number>): number {
	if (values.length === 0) return 0;
	const sorted = [...values].sort((a, b) => a - b);
	const mid = sorted.length >>> 1;
	return sorted.length % 2
		? sorted[mid]
		: (sorted[mid - 1] + sorted[mid]) / 2;
}

// ---- Public API — route to WASM if selected, fall back to TS ----

export function fadeLinear(p: number): number {
	if (backend === 'wasm' && wasm) return wasm.fade_linear(p);
	return clamp01(p);
}

export function fadeRaisedCosine(p: number): number {
	if (backend === 'wasm' && wasm) return wasm.fade_raised_cosine(p);
	return Math.sin((Math.PI * clamp01(p)) / 2);
}

export function fadeLogarithmic(p: number): number {
	if (backend === 'wasm' && wasm) return wasm.fade_logarithmic(p);
	const c = clamp01(p);
	if (c === 0) return 0;
	const db = 20 * Math.log10(c);
	const FLOOR_DB = -40;
	if (db <= FLOOR_DB) return 0;
	return (db - FLOOR_DB) / -FLOOR_DB;
}

export function fadeHold(p: number): number {
	if (backend === 'wasm' && wasm) return wasm.fade_hold(p);
	return p >= 1 ? 1 : 0;
}

export function phaseWrap(rad: number): number {
	if (backend === 'wasm' && wasm) return wasm.phase_wrap(rad);
	return tsWrap(rad);
}

export function phaseDelta(a: number, b: number): number {
	if (backend === 'wasm' && wasm) return wasm.phase_delta(a, b);
	return tsDelta(a, b);
}

export function median(values: ReadonlyArray<number>): number {
	if (backend === 'wasm' && wasm) return wasm.median_f64(Float64Array.from(values));
	return tsMedian(values);
}

// ---- Kuramoto helpers (shared by the kuramoto runtime) ----

function tsOrderParameter(phases: Float64Array | ReadonlyArray<number>): number {
	const n = phases.length;
	if (n === 0) return 0;
	let sumRe = 0;
	let sumIm = 0;
	for (let i = 0; i < n; i++) {
		sumRe += Math.cos(phases[i]);
		sumIm += Math.sin(phases[i]);
	}
	return Math.sqrt(sumRe * sumRe + sumIm * sumIm) / n;
}

function tsMeanPhase(phases: Float64Array | ReadonlyArray<number>): number {
	const n = phases.length;
	if (n === 0) return 0;
	let sumRe = 0;
	let sumIm = 0;
	for (let i = 0; i < n; i++) {
		sumRe += Math.cos(phases[i]);
		sumIm += Math.sin(phases[i]);
	}
	return Math.atan2(sumIm, sumRe);
}

export function kuramotoOrderParameter(phases: Float64Array): number {
	if (backend === 'wasm' && wasm) return wasm.kuramoto_order_parameter(phases);
	return tsOrderParameter(phases);
}

export function kuramotoMeanPhase(phases: Float64Array): number {
	if (backend === 'wasm' && wasm) return wasm.kuramoto_mean_phase(phases);
	return tsMeanPhase(phases);
}
