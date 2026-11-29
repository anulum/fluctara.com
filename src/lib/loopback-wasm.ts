// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Loopback probe generation and capture correlation through the shipped Rust WebAssembly engine

import {
  LOOPBACK_ROUND_TRIP_UPPER_BOUND,
  type AudioLoopbackComponent,
  type AudioLoopbackProbeKind,
  type AudioLoopbackRefusalReason,
  type LoopbackTimingReport,
} from "./calibration-passport-contracts";
import { isConcreteAudioSinkId } from "./loopback-sinks";
import { clearModuleIntegrityCache, verifiedModuleBytes, type IntegrityFetcher } from "./module-integrity";

/** Strict linear amplitude ceiling equal to -20 dBFS (`10^(-20/20)`). */
export const LOOPBACK_DEFAULT_AMPLITUDE = 0.1;

/** Default number of independent Golay/MLS probe bursts per 3-second test. */
export const LOOPBACK_DEFAULT_REPEATS = 3;

/** Default validity window (days) recorded on user-attested loopback timing reports. */
export const LOOPBACK_DEFAULT_EXPIRY_DAYS = 30;

/** Default public URL path of the compiled Rust WebAssembly DSP binary. */
export const LOOPBACK_WASM_ASSET_PATH = "/fluctara_wasm_bg.wasm" as const;

/** Numeric metrics decoded from the Rust WebAssembly loopback correlation engine. */
export interface LoopbackQualificationMetrics {
  /** Probe sequence family used for correlation. */
  probe_kind: AudioLoopbackProbeKind;
  /** AudioContext sample rate in hertz. */
  sample_rate_hz: number;
  /** Number of correlated bursts. */
  repeats: number;
  /** Median measured round-trip (output + input) latency in milliseconds. */
  round_trip_latency_ms: number;
  /** Mean measured round-trip latency across repeats in milliseconds. */
  mean_round_trip_latency_ms: number;
  /** Conservative maximum round-trip latency across repeats in milliseconds. */
  max_round_trip_latency_ms: number;
  /** Sample standard deviation across repeats in milliseconds. */
  jitter_ms: number;
  /** Conservative minimum peak-to-sidelobe ratio across repeats in decibels. */
  min_pslr_db: number;
  /** Per-repeat round-trip latencies in milliseconds. */
  per_run_latencies_ms: number[];
  /** Per-repeat peak-to-sidelobe ratios in decibels. */
  per_run_pslr_db: number[];
  /** True iff SNR >= 18 dB, conservative latency bound < 40 ms, and jitter <= 5 ms. */
  upper_bound_admitted: boolean;
  /** Machine-readable refusal reason (`"none"` when admitted). */
  refusal_reason: AudioLoopbackRefusalReason;
}

/** Combined correlation metrics and digest-bound timing report returned by WASM. */
export interface WasmLoopbackAnalysisBundle {
  /** Numeric round-trip correlation metrics. */
  result: LoopbackQualificationMetrics;
  /** Canonical SHA-256-bound `fluctara.timing-qualification.v1` loopback report. */
  timing_report: LoopbackTimingReport;
}

/** Generated `<= -20 dBFS` stimulus waveform and required microphone capture length. */
export interface LoopbackProbeStimulus {
  /** Mono `Float32Array` playback samples bounded within `[-0.1, +0.1]` (`<= -20 dBFS`). */
  samples: Float32Array;
  /** Required total recording length in mono samples. */
  totalCaptureSamples: number;
  /** Sample rate in hertz. */
  sampleRateHz: number;
  /** Total guided capture duration in seconds. */
  durationS: number;
}

/** Options for building a loopback probe stimulus through the WASM DSP module. */
export interface BuildLoopbackProbeOptions {
  /** AudioContext sample rate in hertz (`16_000..=192_000`). */
  sampleRateHz: number;
  /** Probe sequence family (defaults to `"golay_pair_2048"`). */
  probeKind?: AudioLoopbackProbeKind;
  /** Peak linear amplitude (`<= 0.1`, defaults to `0.1` = `-20 dBFS`). */
  amplitude?: number;
  /** Independent repeat count (`1..=5`, defaults to `3`). */
  repeats?: number;
  /** Optional pre-compiled `WebAssembly.Module` (for deterministic tests). */
  wasmModule?: WebAssembly.Module;
  /** Optional custom fetch function for verified runtime module loading. */
  fetcher?: IntegrityFetcher;
}

/** Options for correlating a recorded mono PCM capture with the Rust WASM engine. */
export interface AnalyzeLoopbackCaptureOptions extends BuildLoopbackProbeOptions {
  /** Mono microphone capture covering playback plus search tail. */
  recorded: Float32Array;
  /** Human-readable output device label (e.g. `"USB DAC 7"`). */
  outputDeviceLabel: string;
  /** Optional resolved concrete `audiooutput` sink ID bound during capture. */
  outputSinkId?: string | null;
  /** Observation instant (defaults to current UTC time truncated to whole seconds). */
  observedAt?: Date;
  /** Validity window in days (defaults to 30). */
  expiryDays?: number;
  /** Runtime environment tag hashed into `environment_sha256`. */
  environmentTag?: string;
}

interface LoopbackWasmExports {
  memory: WebAssembly.Memory;
  loopback_qual_create(sampleRateHz: number, probeKindCode: number, amplitude: number, repeats: number): number;
  loopback_qual_destroy(handle: number): number;
  loopback_qual_probe_ptr(handle: number): number;
  loopback_qual_probe_len(handle: number): number;
  loopback_qual_capture_ptr(handle: number): number;
  loopback_qual_capture_len(handle: number): number;
  loopback_qual_meta_ptr(handle: number): number;
  loopback_qual_meta_cap(handle: number): number;
  loopback_qual_analyze(handle: number, captureLen: number, metaLen: number): number;
  loopback_qual_bundle_ptr(handle: number): number;
  loopback_qual_bundle_len(handle: number): number;
}

let cachedWasmModule: WebAssembly.Module | null = null;

/** Reset the cached loopback `WebAssembly.Module` (for deterministic tests). */
export function clearCachedLoopbackWasmModule(): void {
  cachedWasmModule = null;
  clearModuleIntegrityCache();
}

function probeKindCode(kind: AudioLoopbackProbeKind): number {
  return kind === "mls_2047" ? 1 : 0;
}

function formatUtcIsoSeconds(date: Date): string {
  return `${date.toISOString().slice(0, 19)}Z`;
}

function instantiateLoopbackWasm(wasmModule: WebAssembly.Module): LoopbackWasmExports {
  const imports: WebAssembly.Imports = {};
  for (const entry of WebAssembly.Module.imports(wasmModule)) {
    const mod = (imports[entry.module] ??= {}) as Record<string, unknown>;
    mod[entry.name] = () => 0;
  }
  const instance = new WebAssembly.Instance(wasmModule, imports);
  return instance.exports as unknown as LoopbackWasmExports;
}

async function resolveWasmModule(
  provided?: WebAssembly.Module,
  fetcher?: BuildLoopbackProbeOptions["fetcher"],
): Promise<WebAssembly.Module> {
  if (provided) return provided;
  if (cachedWasmModule && !fetcher) return cachedWasmModule;
  const bytes = await verifiedModuleBytes(LOOPBACK_WASM_ASSET_PATH, fetcher);
  const compiled = await WebAssembly.compile(bytes);
  if (!fetcher) cachedWasmModule = compiled;
  return compiled;
}

/**
 * Build the bounded `<= -20 dBFS` 3-second complementary Golay/MLS stimulus waveform
 * directly from the shipped Rust WebAssembly module.
 */
export async function buildLoopbackProbeStimulus(
  options: BuildLoopbackProbeOptions,
): Promise<LoopbackProbeStimulus> {
  const probeKind = options.probeKind ?? "golay_pair_2048";
  const amplitude = options.amplitude ?? LOOPBACK_DEFAULT_AMPLITUDE;
  const repeats = options.repeats ?? LOOPBACK_DEFAULT_REPEATS;
  const wasmModule = await resolveWasmModule(options.wasmModule, options.fetcher);
  const exports = instantiateLoopbackWasm(wasmModule);
  const handle = exports.loopback_qual_create(
    Math.trunc(options.sampleRateHz),
    probeKindCode(probeKind),
    amplitude,
    Math.trunc(repeats),
  );
  if (!handle) {
    throw new Error("Invalid acoustic loopback probe parameters");
  }
  try {
    const probePtr = exports.loopback_qual_probe_ptr(handle);
    const probeLen = exports.loopback_qual_probe_len(handle);
    const totalCaptureSamples = exports.loopback_qual_capture_len(handle);
    const view = new Float32Array(exports.memory.buffer, probePtr, probeLen);
    const samples = new Float32Array(probeLen);
    samples.set(view);
    return {
      samples,
      totalCaptureSamples,
      sampleRateHz: Math.trunc(options.sampleRateHz),
      durationS: totalCaptureSamples / Math.trunc(options.sampleRateHz),
    };
  } finally {
    exports.loopback_qual_destroy(handle);
  }
}

/**
 * Correlate a recorded mono PCM capture against the configured Golay/MLS stimulus inside
 * WebAssembly and construct a user-attested {@link AudioLoopbackComponent} with its canonical
 * SHA-256-bound `fluctara.timing-qualification.v1` loopback report.
 */
export async function analyzeLoopbackCaptureWithWasm(
  options: AnalyzeLoopbackCaptureOptions,
): Promise<AudioLoopbackComponent> {
  const probeKind = options.probeKind ?? "golay_pair_2048";
  const amplitude = options.amplitude ?? LOOPBACK_DEFAULT_AMPLITUDE;
  const repeats = options.repeats ?? LOOPBACK_DEFAULT_REPEATS;
  const trimmedLabel = options.outputDeviceLabel.trim();
  if (!trimmedLabel || trimmedLabel.length > 64) {
    throw new Error("Output device label must be between 1 and 64 characters");
  }
  const normalizedSinkId = isConcreteAudioSinkId(options.outputSinkId)
    ? options.outputSinkId.trim()
    : null;

  const observed = options.observedAt ?? new Date();
  const expiryDays = options.expiryDays ?? LOOPBACK_DEFAULT_EXPIRY_DAYS;
  const observedAtUtc = formatUtcIsoSeconds(observed);
  const expiresAtUtc = formatUtcIsoSeconds(
    new Date(observed.getTime() + expiryDays * 24 * 60 * 60 * 1000),
  );
  const environmentTag = options.environmentTag ?? "browser-audio-loopback";

  const wasmModule = await resolveWasmModule(options.wasmModule, options.fetcher);
  const exports = instantiateLoopbackWasm(wasmModule);
  const handle = exports.loopback_qual_create(
    Math.trunc(options.sampleRateHz),
    probeKindCode(probeKind),
    amplitude,
    Math.trunc(repeats),
  );
  if (!handle) {
    throw new Error("Invalid acoustic loopback analysis parameters");
  }
  try {
    const capturePtr = exports.loopback_qual_capture_ptr(handle);
    const captureCap = exports.loopback_qual_capture_len(handle);
    if (options.recorded.length < captureCap) {
      throw new Error(
        `Recorded loopback capture (${options.recorded.length} samples) is shorter than required (${captureCap} samples)`,
      );
    }
    const captureView = new Float32Array(exports.memory.buffer, capturePtr, captureCap);
    captureView.set(options.recorded.subarray(0, captureCap));

    const metaBytes = new TextEncoder().encode(
      JSON.stringify({
        output_device_label: trimmedLabel,
        observed_at_utc: observedAtUtc,
        expires_at_utc: expiresAtUtc,
        environment_tag: environmentTag,
      }),
    );
    const metaPtr = exports.loopback_qual_meta_ptr(handle);
    const metaCap = exports.loopback_qual_meta_cap(handle);
    if (metaBytes.length > metaCap) {
      throw new Error("Acoustic loopback metadata exceeds staging capacity");
    }
    new Uint8Array(exports.memory.buffer, metaPtr, metaBytes.length).set(metaBytes);

    const ok = exports.loopback_qual_analyze(handle, captureCap, metaBytes.length);
    const bundlePtr = exports.loopback_qual_bundle_ptr(handle);
    const bundleLen = exports.loopback_qual_bundle_len(handle);
    const bundleText = new TextDecoder().decode(
      new Uint8Array(exports.memory.buffer, bundlePtr, bundleLen),
    );
    if (ok !== 1) {
      throw new Error(bundleText);
    }
    const parsed = JSON.parse(bundleText) as WasmLoopbackAnalysisBundle;
    return {
      measured_at: observedAtUtc,
      source_record_id: parsed.timing_report.report_id,
      output_device_label: trimmedLabel,
      output_sink_id: normalizedSinkId,
      sample_rate_hz: parsed.result.sample_rate_hz,
      probe_kind: parsed.result.probe_kind,
      qualification_kind: LOOPBACK_ROUND_TRIP_UPPER_BOUND,
      round_trip_latency_ms: parsed.result.round_trip_latency_ms,
      max_round_trip_latency_ms: parsed.result.max_round_trip_latency_ms,
      jitter_ms: parsed.result.jitter_ms,
      peak_to_sidelobe_db: parsed.result.min_pslr_db,
      repeats: parsed.result.repeats,
      upper_bound_admitted: parsed.result.upper_bound_admitted,
      refusal_reason: parsed.result.refusal_reason,
      timing_report: parsed.timing_report,
      provenance: "user_attested_loopback",
    };
  } finally {
    exports.loopback_qual_destroy(handle);
  }
}
