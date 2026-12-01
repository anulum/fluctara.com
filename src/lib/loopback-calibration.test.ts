// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Guided Golay/MLS acoustic loopback WASM, route-gate, and browser capture tests

import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  LOOPBACK_DEFAULT_AMPLITUDE,
  LOOPBACK_WASM_ASSET_PATH,
  analyzeLoopbackCaptureWithWasm,
  bindContextOutputSink,
  buildLoopbackProbeStimulus,
  clearCachedLoopbackWasmModule,
  isConcreteAudioSinkId,
  isLoopbackReceiptMatchingRoute,
  isLoopbackSlowRefusalApplicable,
  isLoopbackUpperBoundQualified,
  listAudioOutputSinks,
  runGuidedAcousticLoopback,
  supportsBrowserLoopbackCapture,
  supportsExplicitAudioSinkBinding,
  type LoopbackAudioContextLike,
  type LoopbackProcessorNodeLike,
} from "./loopback-calibration";
import { assessAudioRouteLatency } from "./closedloop-worklet-engine";
import { parsePassport } from "./calibration-passport-contracts";
import { fullPassport } from "@/components/calibration/calibration-fixtures";
import { claimAudioSession } from "./audio-session-bus";

const wasmBytes = readFileSync(resolve(process.cwd(), "public/fluctara_wasm_bg.wasm"));
const loopbackWorkletBytes = readFileSync(resolve(process.cwd(), "public/loopback-worklet.js"));
const wasmSha256 = createHash("sha256").update(wasmBytes).digest("hex");
const wasmImmutableUrl = `/_next/static/worklets/fluctara_wasm_bg.${wasmSha256.slice(0, 16)}.wasm`;
const loopbackWorkletSha256 = createHash("sha256").update(loopbackWorkletBytes).digest("hex");
const loopbackImmutableUrl = `/_next/static/worklets/loopback-worklet.${loopbackWorkletSha256.slice(0, 16)}.js`;
const realWasmModule = new WebAssembly.Module(wasmBytes);

function makeVerifiedIntegrityFetcher(opts?: {
  tamperWasm?: boolean;
  tamperWorklet?: boolean;
  failStatus?: number;
}) {
  const manifest = {
    schema: "fluctara.module-integrity.v2",
    build: "0123456789abcdef",
    modules: {
      [LOOPBACK_WASM_ASSET_PATH]: wasmSha256,
      "/loopback-worklet.js": loopbackWorkletSha256,
    },
    immutable: {
      [LOOPBACK_WASM_ASSET_PATH]: wasmImmutableUrl,
      "/loopback-worklet.js": loopbackImmutableUrl,
    },
  };
  return vi.fn(async (url: string) => {
    if (url === "/runtime-module-integrity.json") {
      return {
        ok: true,
        status: 200,
        json: async () => manifest,
        text: async () => JSON.stringify(manifest),
        arrayBuffer: async () => new TextEncoder().encode(JSON.stringify(manifest)).buffer,
      };
    }
    if (opts?.failStatus) {
      return {
        ok: false,
        status: opts.failStatus,
        json: async () => ({}),
        text: async () => "",
        arrayBuffer: async () => new ArrayBuffer(0),
      };
    }
    if (url === wasmImmutableUrl) {
      const out = new Uint8Array(wasmBytes);
      if (opts?.tamperWasm) out[out.length >> 1] ^= 0xff;
      return {
        ok: true,
        status: 200,
        json: async () => ({}),
        text: async () => "",
        arrayBuffer: async () => out.buffer.slice(out.byteOffset, out.byteOffset + out.byteLength),
      };
    }
    if (url === loopbackImmutableUrl) {
      const out = new Uint8Array(loopbackWorkletBytes);
      if (opts?.tamperWorklet) out[0] ^= 0x01;
      return {
        ok: true,
        status: 200,
        json: async () => ({}),
        text: async () => new TextDecoder().decode(out),
        arrayBuffer: async () => out.buffer.slice(out.byteOffset, out.byteOffset + out.byteLength),
      };
    }
    return {
      ok: false,
      status: 404,
      json: async () => ({}),
      text: async () => "",
      arrayBuffer: async () => new ArrayBuffer(0),
    };
  });
}
const OBSERVED = new Date("2026-11-27T08:00:00Z");
const NOW_VALID_MS = Date.parse("2026-11-28T08:00:00Z");
const NOW_EXPIRED_MS = Date.parse("2027-01-15T08:00:00Z");

/** Deterministic Box-Muller Gaussian noise generator (ES2017-compatible xorshift32). */
function makeNoiseRng(seed: number): () => number {
  let state = seed >>> 0 || 1;
  const nextU = (): number => {
    let x = state;
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    state = x >>> 0;
    return state / 4294967296;
  };
  return () => {
    const u1 = Math.max(nextU(), 1e-12);
    const u2 = nextU();
    return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
  };
}

/** Synthesise a delayed + noisy mono capture using fractional linear interpolation. */
function simulateCapture(
  samples: Float32Array,
  totalCaptureSamples: number,
  sampleRateHz: number,
  delayMs: number | readonly number[],
  opts: { gain?: number; noiseStd?: number; seed?: number; probeKind?: "golay_pair_2048" | "mls_2047" } = {},
): Float32Array {
  const gain = opts.gain ?? 0.8;
  const noiseStd = opts.noiseStd ?? 0.02;
  const rng = makeNoiseRng(opts.seed ?? 0xa11ce);
  const out = new Float32Array(totalCaptureSamples);
  for (let i = 0; i < out.length; i += 1) {
    out[i] = noiseStd * rng();
  }
  if (gain === 0) return out;

  if (typeof delayMs === "number") {
    const delaySamples = delayMs * 1e-3 * sampleRateHz;
    const whole = Math.floor(delaySamples);
    const frac = delaySamples - whole;
    for (let i = 0; i < samples.length; i += 1) {
      const s = samples[i] * gain;
      const idx0 = i + whole;
      if (idx0 < out.length) out[idx0] += s * (1 - frac);
      if (idx0 + 1 < out.length) out[idx0 + 1] += s * frac;
    }
    return out;
  }

  // Per-run varying delays to exercise multi-run jitter > 5 ms deterministically.
  const leadIn = Math.round(0.1 * sampleRateHz);
  const guard = Math.round((opts.probeKind === "mls_2047" ? 1.15 : 0.45) * sampleRateHz);
  const seqLen = opts.probeKind === "mls_2047" ? 2047 : 2048;
  const stride = opts.probeKind === "mls_2047" ? seqLen + guard : 2 * seqLen + 2 * guard;
  for (let r = 0; r < delayMs.length; r += 1) {
    const d = delayMs[r] * 1e-3 * sampleRateHz;
    const whole = Math.floor(d);
    const frac = d - whole;
    const runStart = leadIn + r * stride;
    const inject = (start: number) => {
      for (let k = 0; k < seqLen; k += 1) {
        const s = samples[start + k] * gain;
        const idx0 = start + k + whole;
        if (idx0 < out.length) out[idx0] += s * (1 - frac);
        if (idx0 + 1 < out.length) out[idx0 + 1] += s * frac;
      }
    };
    inject(runStart);
    if (opts.probeKind !== "mls_2047") {
      inject(runStart + seqLen + guard);
    }
  }
  return out;
}

afterEach(() => {
  clearCachedLoopbackWasmModule();
  vi.restoreAllMocks();
});

describe("loopback-calibration with real shipped WebAssembly binary", () => {
  it("builds bounded <= -20 dBFS Golay-2048 and MLS-2047 probes and rejects invalid configs", async () => {
    const golay = await buildLoopbackProbeStimulus({
      sampleRateHz: 48_000,
      probeKind: "golay_pair_2048",
      wasmModule: realWasmModule,
    });
    let peak = 0;
    for (let i = 0; i < golay.samples.length; i += 1) {
      peak = Math.max(peak, Math.abs(golay.samples[i]));
    }
    expect(peak).toBeLessThanOrEqual(LOOPBACK_DEFAULT_AMPLITUDE + 1e-5);
    expect(golay.durationS).toBeGreaterThan(2.5);
    expect(golay.durationS).toBeLessThan(3.2);

    const mls = await buildLoopbackProbeStimulus({
      sampleRateHz: 48_000,
      probeKind: "mls_2047",
      wasmModule: realWasmModule,
    });
    expect(mls.samples.length).toBeGreaterThan(0);

    await expect(
      buildLoopbackProbeStimulus({ sampleRateHz: 8_000, wasmModule: realWasmModule }),
    ).rejects.toThrow("Invalid acoustic loopback probe parameters");

    await expect(
      buildLoopbackProbeStimulus({ sampleRateHz: 48_000, amplitude: 0.5, wasmModule: realWasmModule }),
    ).rejects.toThrow("Invalid acoustic loopback probe parameters");
  });

  it("loads WASM via verified manifest fetcher, refuses tampered bytes, caches default fetch, and surfaces HTTP errors", async () => {
    const okFetcher = makeVerifiedIntegrityFetcher();
    const probe = await buildLoopbackProbeStimulus({ sampleRateHz: 48_000, fetcher: okFetcher });
    expect(probe.sampleRateHz).toBe(48_000);
    expect(okFetcher).toHaveBeenCalledWith("/runtime-module-integrity.json");
    expect(okFetcher).toHaveBeenCalledWith(wasmImmutableUrl);

    const tamperedFetcher = makeVerifiedIntegrityFetcher({ tamperWasm: true });
    await expect(
      buildLoopbackProbeStimulus({ sampleRateHz: 48_000, fetcher: tamperedFetcher }),
    ).rejects.toThrow(/integrity|digest|mismatch/i);

    const badFetcher = makeVerifiedIntegrityFetcher({ failStatus: 503 });
    await expect(
      buildLoopbackProbeStimulus({ sampleRateHz: 48_000, fetcher: badFetcher }),
    ).rejects.toThrow(/503|unavailable|load/i);

    const origFetch = globalThis.fetch;
    const defaultFetcher = makeVerifiedIntegrityFetcher();
    vi.stubGlobal("fetch", defaultFetcher);
    clearCachedLoopbackWasmModule();
    await buildLoopbackProbeStimulus({ sampleRateHz: 48_000 });
    const callsAfterFirst = defaultFetcher.mock.calls.length;
    await buildLoopbackProbeStimulus({ sampleRateHz: 48_000 });
    expect(defaultFetcher.mock.calls.length).toBe(callsAfterFirst);
    vi.stubGlobal("fetch", origFetch);
  });

  it("recovers 14.5 ms, 38.0 ms, refuses 185 ms A2DP, < 18 dB noise, and > 5 ms jitter, and wires into assessAudioRouteLatency", async () => {
    const stim = await buildLoopbackProbeStimulus({
      sampleRateHz: 48_000,
      probeKind: "golay_pair_2048",
      wasmModule: realWasmModule,
    });

    // 1) 14.5 ms wired -> < 0.5 ms error, admitted, unlocks unmeasured browser route!
    const cap14 = simulateCapture(stim.samples, stim.totalCaptureSamples, 48_000, 14.5, {
      gain: 0.8,
      noiseStd: 0.03,
    });
    const comp14 = await analyzeLoopbackCaptureWithWasm({
      recorded: cap14,
      sampleRateHz: 48_000,
      outputDeviceLabel: "Wired Studio Headphones",
      outputSinkId: "usb-dac-wired-1",
      observedAt: OBSERVED,
      wasmModule: realWasmModule,
    });
    expect(comp14.upper_bound_admitted).toBe(true);
    expect(comp14.refusal_reason).toBe("none");
    expect(Math.abs(comp14.round_trip_latency_ms - 14.5)).toBeLessThan(0.5);
    expect(comp14.peak_to_sidelobe_db).toBeGreaterThanOrEqual(18);
    expect(comp14.provenance).toBe("user_attested_loopback");
    expect(comp14.timing_report.phase).toBe("loopback");
    expect(comp14.timing_report.report_sha256).toMatch(/^[0-9a-f]{64}$/);

    // Round-trip through strict CalibrationPassport contract parser!
    const passport = parsePassport({
      ...fullPassport({ calibrated_anchors: false }),
      components: {
        ...(fullPassport().components as Record<string, unknown>),
        iaf: null,
        breath_resonance: null,
        audio_loopback: comp14,
      },
    });
    expect(passport.calibrated_anchors).toBe(false);
    expect(passport.components.audio_loopback?.upper_bound_admitted).toBe(true);

    // Without loopback, unmeasured browser route fails closed.
    const unmeasured = assessAudioRouteLatency({
      sampleRateHz: 48_000,
      baseLatencyS: 0,
      outputLatencyS: 0,
      sinkLabel: "Wired Studio Headphones",
      sensorLatencyMs: 4,
    });
    expect(unmeasured.tier1Admissible).toBe(false);
    expect(unmeasured.routeRefusal).toBe("route_latency_unmeasured");

    // Without a matching concrete sinkId, even a valid receipt fails closed.
    expect(
      assessAudioRouteLatency({
        sampleRateHz: 48_000,
        baseLatencyS: 0,
        outputLatencyS: 0,
        sinkLabel: "Wired Studio Headphones",
        sensorLatencyMs: 4,
        loopbackCalibration: passport.components.audio_loopback,
        nowMs: NOW_VALID_MS,
      }).tier1Admissible,
    ).toBe(false);

    // With qualified 14.5 ms loopback component pinned to the matching concrete sink, Tier-1 is admitted!
    const admitted14 = assessAudioRouteLatency({
      sampleRateHz: 48_000,
      baseLatencyS: 0,
      outputLatencyS: 0,
      sinkId: "usb-dac-wired-1",
      sinkLabel: "Wired Studio Headphones",
      sensorLatencyMs: 4,
      loopbackCalibration: passport.components.audio_loopback,
      nowMs: NOW_VALID_MS,
    });
    expect(admitted14.tier1Admissible).toBe(true);
    expect(admitted14.routeRefusal).toBe("none");
    expect(admitted14.outputLatencyMs).toBeCloseTo(comp14.max_round_trip_latency_ms, 1);

    // When browser reports a larger measured latency than loopback, conservative max wins.
    const browserHigher = assessAudioRouteLatency({
      sampleRateHz: 48_000,
      baseLatencyS: 0.015,
      outputLatencyS: 0.010,
      sinkId: "usb-dac-wired-1",
      sinkLabel: "Wired Studio Headphones",
      sensorLatencyMs: 4,
      loopbackCalibration: comp14,
      nowMs: NOW_VALID_MS,
    });
    expect(browserHigher.tier1Admissible).toBe(true);
    expect(browserHigher.outputLatencyMs).toBeGreaterThan(25);

    // 2) 38.0 ms boundary -> admitted on 0 ms sensor overhead, refused if sensor pushes total > 40 ms!
    const cap38 = simulateCapture(stim.samples, stim.totalCaptureSamples, 48_000, 38.0, {
      gain: -0.7,
      noiseStd: 0.03,
      seed: 0xb0b0,
    });
    const comp38 = await analyzeLoopbackCaptureWithWasm({
      recorded: cap38,
      sampleRateHz: 48_000,
      outputDeviceLabel: "USB DAC Headphones",
      outputSinkId: "usb-dac-38",
      observedAt: OBSERVED,
      wasmModule: realWasmModule,
    });
    expect(comp38.upper_bound_admitted).toBe(true);
    expect(Math.abs(comp38.round_trip_latency_ms - 38.0)).toBeLessThan(0.5);
    expect(
      assessAudioRouteLatency({
        sampleRateHz: 48_000,
        sinkId: "usb-dac-38",
        sinkLabel: "USB DAC Headphones",
        sensorLatencyMs: 0,
        loopbackCalibration: comp38,
        nowMs: NOW_VALID_MS,
      }).tier1Admissible,
    ).toBe(true);
    expect(
      assessAudioRouteLatency({
        sampleRateHz: 48_000,
        sinkId: "usb-dac-38",
        sinkLabel: "USB DAC Headphones",
        sensorLatencyMs: 4,
        loopbackCalibration: comp38,
        nowMs: NOW_VALID_MS,
      }).routeRefusal,
    ).toBe("total_latency_exceeded_40ms");

    // 3) 185.0 ms Bluetooth A2DP -> accurately measured AND deterministically refused!
    const cap185 = simulateCapture(stim.samples, stim.totalCaptureSamples, 48_000, 185.0, {
      gain: 0.8,
      noiseStd: 0.02,
      seed: 0xc0de,
    });
    const comp185 = await analyzeLoopbackCaptureWithWasm({
      recorded: cap185,
      sampleRateHz: 48_000,
      outputDeviceLabel: "Bluetooth A2DP Wireless Headphones",
      observedAt: OBSERVED,
      wasmModule: realWasmModule,
    });
    expect(comp185.upper_bound_admitted).toBe(false);
    expect(comp185.refusal_reason).toBe("round_trip_exceeded_40ms");
    expect(Math.abs(comp185.round_trip_latency_ms - 185.0)).toBeLessThan(0.5);

    const a2dpAssessed = assessAudioRouteLatency({
      sampleRateHz: 48_000,
      sinkLabel: "Bluetooth A2DP Wireless Headphones",
      loopbackCalibration: comp185,
      nowMs: NOW_VALID_MS,
    });
    expect(a2dpAssessed.tier1Admissible).toBe(false);
    expect(a2dpAssessed.routeRefusal).toBe("bluetooth_a2dp_refused");

    const wiredHighLatencyAssessed = assessAudioRouteLatency({
      sampleRateHz: 48_000,
      sinkId: "usb-buffered-1",
      sinkLabel: "Buffered External Output",
      loopbackCalibration: {
        ...comp185,
        output_sink_id: "usb-buffered-1",
        output_device_label: "Buffered External Output",
      },
      nowMs: NOW_VALID_MS,
    });
    expect(wiredHighLatencyAssessed.tier1Admissible).toBe(false);
    expect(wiredHighLatencyAssessed.routeRefusal).toBe("total_latency_exceeded_40ms");
    expect(wiredHighLatencyAssessed.outputLatencyMs).toBeGreaterThan(180);

    // 4) Pure noise (< 18 dB PSLR) -> refused with insufficient_snr, never grants admission.
    const capNoise = simulateCapture(stim.samples, stim.totalCaptureSamples, 48_000, 14.5, {
      gain: 0,
      noiseStd: 0.05,
      seed: 0xdead,
    });
    const compNoise = await analyzeLoopbackCaptureWithWasm({
      recorded: capNoise,
      sampleRateHz: 48_000,
      outputDeviceLabel: "Wired Studio Headphones",
      observedAt: OBSERVED,
      wasmModule: realWasmModule,
    });
    expect(compNoise.upper_bound_admitted).toBe(false);
    expect(compNoise.refusal_reason).toBe("insufficient_snr");
    expect(compNoise.peak_to_sidelobe_db).toBeLessThan(18);
    expect(
      assessAudioRouteLatency({
        sampleRateHz: 48_000,
        sinkLabel: "Wired Studio Headphones",
        loopbackCalibration: compNoise,
        nowMs: NOW_VALID_MS,
      }).tier1Admissible,
    ).toBe(false);

    // 5) Multi-run jitter > 5 ms -> refused with excessive_jitter.
    const capJitter = simulateCapture(stim.samples, stim.totalCaptureSamples, 48_000, [10.0, 22.0, 34.0], {
      gain: 0.8,
      noiseStd: 0.01,
      seed: 0xface,
    });
    const compJitter = await analyzeLoopbackCaptureWithWasm({
      recorded: capJitter,
      sampleRateHz: 48_000,
      outputDeviceLabel: "Wired Studio Headphones",
      observedAt: OBSERVED,
      wasmModule: realWasmModule,
    });
    expect(compJitter.upper_bound_admitted).toBe(false);
    expect(compJitter.refusal_reason).toBe("excessive_jitter");
    expect(compJitter.jitter_ms).toBeGreaterThan(5);

    // 5b) Conservative 39.98 ms capture is refused because alignment uncertainty pushes it over 40 ms.
    const capBoundary = simulateCapture(stim.samples, stim.totalCaptureSamples, 48_000, 39.98, {
      gain: 0.8,
      noiseStd: 0,
      seed: 0x3998,
    });
    const compBoundary = await analyzeLoopbackCaptureWithWasm({
      recorded: capBoundary,
      sampleRateHz: 48_000,
      outputDeviceLabel: "Wired Studio Headphones",
      observedAt: OBSERVED,
      wasmModule: realWasmModule,
    });
    expect(compBoundary.upper_bound_admitted).toBe(false);
    expect(compBoundary.refusal_reason).toBe("round_trip_exceeded_40ms");

    // 6) Both Golay-2048 and MLS-2047 default 3-repeat plans span exact 3.000 s (144,000 samples) at 48 kHz.
    expect(stim.totalCaptureSamples).toBe(144_000);
    expect(stim.durationS).toBeCloseTo(3.0, 6);
    const mlsStim = await buildLoopbackProbeStimulus({
      sampleRateHz: 48_000,
      probeKind: "mls_2047",
      wasmModule: realWasmModule,
    });
    expect(mlsStim.totalCaptureSamples).toBe(144_000);
    expect(mlsStim.durationS).toBeCloseTo(3.0, 6);
    const mlsCap = simulateCapture(mlsStim.samples, mlsStim.totalCaptureSamples, 48_000, 14.5, {
      probeKind: "mls_2047",
    });
    const compMls = await analyzeLoopbackCaptureWithWasm({
      recorded: mlsCap,
      sampleRateHz: 48_000,
      outputDeviceLabel: "Wired Studio Headphones",
      probeKind: "mls_2047",
      observedAt: OBSERVED,
      wasmModule: realWasmModule,
    });
    expect(compMls.upper_bound_admitted).toBe(true);
    expect(Math.abs(compMls.round_trip_latency_ms - 14.5)).toBeLessThan(0.5);
  });

  it("enforces every fail-closed check in isLoopbackUpperBoundQualified and analyzeLoopbackCaptureWithWasm", async () => {
    const stim = await buildLoopbackProbeStimulus({ sampleRateHz: 48_000, wasmModule: realWasmModule });
    const cap14 = simulateCapture(stim.samples, stim.totalCaptureSamples, 48_000, 14.5);
    const valid = await analyzeLoopbackCaptureWithWasm({
      recorded: cap14,
      sampleRateHz: 48_000,
      outputDeviceLabel: "Wired Studio Headphones",
      observedAt: OBSERVED,
      wasmModule: realWasmModule,
    });

    expect(isLoopbackUpperBoundQualified(null)).toBe(false);
    // Unpinned receipt (output_sink_id === null) MUST fail closed even if label matches!
    expect(isLoopbackUpperBoundQualified(valid, { sampleRateHz: 48_000, sinkLabel: "wired studio headphones", nowMs: NOW_VALID_MS })).toBe(false);
    const pinnedValid = { ...valid, output_sink_id: "usb-dac-wired-1" };
    expect(
      isLoopbackUpperBoundQualified(pinnedValid, {
        sampleRateHz: 48_000,
        sinkId: "usb-dac-wired-1",
        sinkLabel: "Wired Studio Headphones",
        nowMs: NOW_VALID_MS,
      }),
    ).toBe(true);
    // Concrete active sinkId fails closed when receipt is unpinned, default, or pinned to another sink.
    expect(isLoopbackReceiptMatchingRoute(valid, { sampleRateHz: 48_000, sinkId: "usb-dac-wired-1", nowMs: NOW_VALID_MS })).toBe(false);
    expect(isLoopbackReceiptMatchingRoute({ ...valid, output_sink_id: "default" }, { sampleRateHz: 48_000, sinkId: "usb-dac-wired-1", nowMs: NOW_VALID_MS })).toBe(false);
    expect(isLoopbackReceiptMatchingRoute(pinnedValid, { sampleRateHz: 48_000, sinkId: "other-sink-2", nowMs: NOW_VALID_MS })).toBe(false);
    expect(isLoopbackReceiptMatchingRoute(pinnedValid, { sampleRateHz: 48_000, sinkId: "default", nowMs: NOW_VALID_MS })).toBe(false);
    expect(isConcreteAudioSinkId("usb-dac-wired-1")).toBe(true);
    expect(isConcreteAudioSinkId("default")).toBe(false);
    expect(isConcreteAudioSinkId("communications")).toBe(false);
    expect(isConcreteAudioSinkId("   ")).toBe(false);

    // Slow-receipt refusal applies identical expiry, sample-rate, sinkId, and label scoping!
    const slowPinned = {
      ...pinnedValid,
      round_trip_latency_ms: 185,
      max_round_trip_latency_ms: 185.2,
      upper_bound_admitted: false,
      refusal_reason: "round_trip_exceeded_40ms" as const,
    };
    expect(
      isLoopbackSlowRefusalApplicable(slowPinned, {
        sampleRateHz: 48_000,
        sinkId: "usb-dac-wired-1",
        nowMs: NOW_VALID_MS,
      }),
    ).toBe(true);
    expect(
      isLoopbackSlowRefusalApplicable(slowPinned, {
        sampleRateHz: 48_000,
        sinkId: "different-wired-dac",
        nowMs: NOW_VALID_MS,
      }),
    ).toBe(false);
    expect(
      isLoopbackSlowRefusalApplicable(slowPinned, {
        sampleRateHz: 44_100,
        sinkId: "usb-dac-wired-1",
        nowMs: NOW_VALID_MS,
      }),
    ).toBe(false);
    expect(
      isLoopbackSlowRefusalApplicable(slowPinned, {
        sampleRateHz: 48_000,
        sinkId: "usb-dac-wired-1",
        nowMs: NOW_EXPIRED_MS,
      }),
    ).toBe(false);
    expect(isLoopbackUpperBoundQualified(valid, { nowMs: NOW_EXPIRED_MS })).toBe(false);
    expect(isLoopbackUpperBoundQualified(valid, { sampleRateHz: 44_100, nowMs: NOW_VALID_MS })).toBe(false);
    expect(isLoopbackUpperBoundQualified(valid, { sinkLabel: "AirPods Pro", nowMs: NOW_VALID_MS })).toBe(false);
    expect(isLoopbackUpperBoundQualified({ ...valid, provenance: "behavioral_check" as never }, { nowMs: NOW_VALID_MS })).toBe(false);
    expect(isLoopbackUpperBoundQualified({ ...valid, qualification_kind: "other" as never }, { nowMs: NOW_VALID_MS })).toBe(false);
    expect(isLoopbackUpperBoundQualified({ ...valid, upper_bound_admitted: false }, { nowMs: NOW_VALID_MS })).toBe(false);
    expect(isLoopbackUpperBoundQualified({ ...valid, peak_to_sidelobe_db: 12 }, { nowMs: NOW_VALID_MS })).toBe(false);
    expect(isLoopbackUpperBoundQualified({ ...valid, round_trip_latency_ms: 42 }, { nowMs: NOW_VALID_MS })).toBe(false);
    expect(isLoopbackUpperBoundQualified({ ...valid, jitter_ms: 8 }, { nowMs: NOW_VALID_MS })).toBe(false);
    expect(
      isLoopbackUpperBoundQualified(
        { ...valid, timing_report: { ...valid.timing_report, phase: "replay" as never } },
        { nowMs: NOW_VALID_MS },
      ),
    ).toBe(false);
    expect(
      isLoopbackUpperBoundQualified(
        {
          ...valid,
          timing_report: {
            ...valid.timing_report,
            stages: valid.timing_report.stages.map((s) =>
              s.stage === "actuator" ? { ...s, state: "exceeds_budget" as const } : s,
            ),
          },
        },
        { nowMs: NOW_VALID_MS },
      ),
    ).toBe(false);

    // Input error guards on analyzeLoopbackCaptureWithWasm
    await expect(
      analyzeLoopbackCaptureWithWasm({ recorded: cap14, sampleRateHz: 48_000, outputDeviceLabel: "   ", wasmModule: realWasmModule }),
    ).rejects.toThrow("Output device label");
    await expect(
      analyzeLoopbackCaptureWithWasm({ recorded: cap14, sampleRateHz: 8_000, outputDeviceLabel: "Wired", wasmModule: realWasmModule }),
    ).rejects.toThrow("Invalid acoustic loopback analysis parameters");
    await expect(
      analyzeLoopbackCaptureWithWasm({ recorded: new Float32Array(100), sampleRateHz: 48_000, outputDeviceLabel: "Wired", wasmModule: realWasmModule }),
    ).rejects.toThrow("shorter than required");
    const nanCapture = new Float32Array(cap14);
    nanCapture[50] = Number.NaN;
    await expect(
      analyzeLoopbackCaptureWithWasm({ recorded: nanCapture, sampleRateHz: 48_000, outputDeviceLabel: "Wired", observedAt: OBSERVED, wasmModule: realWasmModule }),
    ).rejects.toThrow("non-finite");
    await expect(
      analyzeLoopbackCaptureWithWasm({
        recorded: cap14,
        sampleRateHz: 48_000,
        outputDeviceLabel: "Wired",
        observedAt: OBSERVED,
        environmentTag: "x".repeat(5000),
        wasmModule: realWasmModule,
      }),
    ).rejects.toThrow("exceeds staging capacity");
  });

  it("locks playback and capture onto one 2-channel render timeline across start offsets, refuses 41 ms, and tears down cleanly", async () => {
    const makeMergedContext = (opts: {
      delayMs: number;
      startOffsetSamples: number;
      corruptOnset?: boolean;
      dropTailFrames?: boolean;
      omitMerger?: boolean;
      neverFire?: boolean;
      sinkBindingFails?: boolean;
      onState?: (s: { resumed: boolean; closed: boolean; gain: number; boundSink: string | null }) => void;
    }): (() => LoopbackAudioContextLike) => {
      const state = { resumed: false, closed: false, gain: -1, boundSink: null as string | null };
      return () => {
        let processorRef: LoopbackProcessorNodeLike | null = null;
        let ctxState = "suspended";
        let reportedSinkId: string | { type: "none" } | undefined = "";
        const sinkListeners: Array<() => void> = [];
        const ctx: LoopbackAudioContextLike = {
          get state() {
            return ctxState;
          },
          get sinkId() {
            return reportedSinkId;
          },
          sampleRate: 48_000,
          currentTime: 0,
          destination: {},
          setSinkId: async (sinkId: string | { type: "none" }) => {
            if (opts.sinkBindingFails) throw new Error("sink rejected");
            const idStr = typeof sinkId === "string" ? sinkId : "";
            reportedSinkId = idStr;
            state.boundSink = idStr;
            opts.onState?.(state);
          },
          addEventListener: (type: string, fn: () => void) => {
            if (type === "sinkchange") sinkListeners.push(fn);
          },
          removeEventListener: (type: string, fn: () => void) => {
            if (type === "sinkchange") {
              const idx = sinkListeners.indexOf(fn);
              if (idx >= 0) sinkListeners.splice(idx, 1);
            }
          },
          resume: async () => {
            state.resumed = true;
            ctxState = "running";
            opts.onState?.(state);
          },
          close: async () => {
            state.closed = true;
            ctxState = "closed";
            opts.onState?.(state);
          },
          createBuffer: (_ch, len) => {
            const data = new Float32Array(len);
            return { getChannelData: () => data } as unknown as AudioBuffer;
          },
          createBufferSource: () => ({
            buffer: null,
            connect: () => undefined,
            disconnect: () => undefined,
            start: function start() {
              if (opts.neverFire) return;
              const played = this.buffer!.getChannelData(0);
              const totalCapture = Math.max(144_000, Math.ceil(played.length + 0.45 * 48_000));
              const delayedMic = simulateCapture(played, totalCapture, 48_000, opts.delayMs, {
                gain: 0.8,
                noiseStd: 0.01,
              });
              const shift = opts.startOffsetSamples;
              const totalStreamLen = Math.max(0, shift) + totalCapture + 2048;
              const micStream = new Float32Array(totalStreamLen);
              const refStream = new Float32Array(totalStreamLen);
              if (shift >= 0) {
                micStream.set(delayedMic, shift);
                refStream.set(played, shift);
              } else {
                // Simulate probe playback starting before capture began (clipped start).
                micStream.set(delayedMic.subarray(-shift), 0);
                refStream.set(played.subarray(-shift), 0);
              }
              if (opts.corruptOnset) {
                const onset = Math.max(0, shift) + Math.round(0.1 * 48_000);
                refStream[onset + 4] *= -1;
              }
              if (opts.dropTailFrames) {
                refStream.fill(0, Math.max(0, shift) + played.length - 4096);
              }
              queueMicrotask(() => {
                for (let off = 0; off < totalStreamLen; off += 2048) {
                  const micSlice = micStream.subarray(off, Math.min(off + 2048, totalStreamLen));
                  const refSlice = refStream.subarray(off, Math.min(off + 2048, totalStreamLen));
                  processorRef?.onaudioprocess?.({
                    inputBuffer: {
                      getChannelData: (ch: number) => (ch === 1 ? refSlice : micSlice),
                    },
                  });
                }
              });
            },
            stop: () => {
              throw new Error("already stopped");
            },
          }),
          createMediaStreamSource: () => ({
            connect: () => undefined,
            disconnect: () => undefined,
          }),
          createScriptProcessor: () => {
            const proc: LoopbackProcessorNodeLike = {
              onaudioprocess: null,
              connect: () => undefined,
              disconnect: () => undefined,
            };
            processorRef = proc;
            return proc;
          },
          createGain: () => ({
            gain: {
              get value() {
                return state.gain;
              },
              set value(v: number) {
                state.gain = v;
                opts.onState?.(state);
              },
            },
            connect: () => undefined,
            disconnect: () => undefined,
          }),
        };
        if (!opts.omitMerger) {
          ctx.createChannelMerger = () => ({
            connect: () => undefined,
            disconnect: () => undefined,
          });
        }
        return ctx;
      };
    };

    const makeMic = () => {
      const stopTrack = vi.fn();
      const requestMic = vi.fn().mockResolvedValue({
        getTracks: () => [{ stop: stopTrack }],
      } as unknown as MediaStream);
      return { stopTrack, requestMic };
    };

    // Invariance across arbitrary non-quantum-aligned capture start offsets for BOTH 14.5 ms and 41.0 ms!
    for (const startOffsetSamples of [0, 512, 1024, 4736]) {
      const mic14 = makeMic();
      let st14 = { resumed: false, closed: false, gain: -1, boundSink: null as string | null };
      const measured14 = await runGuidedAcousticLoopback({
        outputDeviceLabel: "Wired Studio Headphones",
        outputSinkId: "usb-dac-wired-1",
        observedAt: OBSERVED,
        wasmModule: realWasmModule,
        createContext: makeMergedContext({
          delayMs: 14.5,
          startOffsetSamples,
          onState: (s) => {
            st14 = { ...s };
          },
        }),
        requestMic: mic14.requestMic,
      });
      expect(st14.resumed).toBe(true);
      expect(st14.closed).toBe(true);
      expect(st14.gain).toBe(0);
      expect(st14.boundSink).toBe("usb-dac-wired-1");
      expect(mic14.stopTrack).toHaveBeenCalledTimes(1);
      expect(measured14.upper_bound_admitted).toBe(true);
      expect(measured14.output_sink_id).toBe("usb-dac-wired-1");
      expect(Math.abs(measured14.round_trip_latency_ms - 14.5)).toBeLessThan(0.5);

      // 41.0 ms MUST NEVER be falsely admitted regardless of capture start offset!
      const mic41 = makeMic();
      const measured41 = await runGuidedAcousticLoopback({
        outputDeviceLabel: "Buffered USB DAC",
        outputSinkId: "usb-dac-buffered-2",
        observedAt: OBSERVED,
        wasmModule: realWasmModule,
        createContext: makeMergedContext({ delayMs: 41.0, startOffsetSamples }),
        requestMic: mic41.requestMic,
      });
      expect(mic41.stopTrack).toHaveBeenCalledTimes(1);
      expect(measured41.upper_bound_admitted).toBe(false);
      expect(measured41.refusal_reason).toBe("round_trip_exceeded_40ms");
      expect(Math.abs(measured41.round_trip_latency_ms - 41.0)).toBeLessThan(0.5);
    }

    // Probe starting before capture began, onset mismatch, tail dropout, and missing merger ALL fail closed!
    for (const [label, ctxOpts, errMatch] of [
      ["early start", { delayMs: 14.5, startOffsetSamples: -5120 }, "started before capture"],
      ["onset corrupt", { delayMs: 14.5, startOffsetSamples: 1024, corruptOnset: true }, "probe onset"],
      ["tail dropout", { delayMs: 14.5, startOffsetSamples: 1024, dropTailFrames: true }, "dropped frames"],
      ["missing merger", { delayMs: 14.5, startOffsetSamples: 0, omitMerger: true }, "ChannelMergerNode"],
      ["sink bind fail", { delayMs: 14.5, startOffsetSamples: 0, sinkBindingFails: true }, "sink rejected"],
    ] as const) {
      const { stopTrack, requestMic } = makeMic();
      await expect(
        runGuidedAcousticLoopback({
          outputDeviceLabel: `Case ${label}`,
          outputSinkId: "sinkBindingFails" in ctxOpts ? "usb-dac-wired-1" : undefined,
          observedAt: OBSERVED,
          wasmModule: realWasmModule,
          createContext: makeMergedContext(ctxOpts),
          requestMic,
        }),
      ).rejects.toThrow(errMatch);
      expect(stopTrack).toHaveBeenCalledTimes(1);
    }

    // Timeout and AbortController cancellation both tear down microphone tracks and AudioContext!
    {
      const { stopTrack, requestMic } = makeMic();
      let closedOnTimeout = false;
      await expect(
        runGuidedAcousticLoopback({
          outputDeviceLabel: "Wired Studio Headphones",
          observedAt: OBSERVED,
          timeoutMs: 25,
          wasmModule: realWasmModule,
          createContext: makeMergedContext({
            delayMs: 14.5,
            startOffsetSamples: 0,
            neverFire: true,
            onState: (s) => {
              closedOnTimeout = s.closed;
            },
          }),
          requestMic,
        }),
      ).rejects.toThrow("timed out");
      expect(stopTrack).toHaveBeenCalledTimes(1);
      expect(closedOnTimeout).toBe(true);
    }
    {
      const { stopTrack, requestMic } = makeMic();
      const ctrl = new AbortController();
      let closedOnAbort = false;
      const runPromise = runGuidedAcousticLoopback({
        outputDeviceLabel: "Wired Studio Headphones",
        observedAt: OBSERVED,
        signal: ctrl.signal,
        wasmModule: realWasmModule,
        createContext: makeMergedContext({
          delayMs: 14.5,
          startOffsetSamples: 0,
          neverFire: true,
          onState: (s) => {
            closedOnAbort = s.closed;
          },
        }),
        requestMic,
      });
      setTimeout(() => ctrl.abort(), 10);
      await expect(runPromise).rejects.toThrow("cancelled");
      expect(stopTrack).toHaveBeenCalledTimes(1);
      expect(closedOnAbort).toBe(true);
    }

    // createContext() throwing after getUserMedia STILL stops every microphone track (Finding 3)!
    {
      const { stopTrack, requestMic } = makeMic();
      await expect(
        runGuidedAcousticLoopback({
          outputDeviceLabel: "Wired Studio Headphones",
          observedAt: OBSERVED,
          wasmModule: realWasmModule,
          createContext: () => {
            throw new Error("AudioContext boom");
          },
          requestMic,
        }),
      ).rejects.toThrow("AudioContext boom");
      expect(stopTrack).toHaveBeenCalledTimes(1);
    }

    // Sink enumeration and bindContextOutputSink helpers
    const sinks = await listAudioOutputSinks({
      enumerateDevices: async () =>
        [
          { kind: "audioinput", deviceId: "mic-1", label: "Mic", groupId: "g0", toJSON: () => ({}) },
          { kind: "audiooutput", deviceId: "default", label: "Default", groupId: "g1", toJSON: () => ({}) },
          { kind: "audiooutput", deviceId: "usb-dac-1", label: "USB DAC", groupId: "g2", toJSON: () => ({}) },
          { kind: "audiooutput", deviceId: "usb-dac-1", label: "Duplicate", groupId: "g2", toJSON: () => ({}) },
          { kind: "audiooutput", deviceId: "usb-dac-2", label: "", groupId: "g3", toJSON: () => ({}) },
        ] as unknown as MediaDeviceInfo[],
    });
    expect(sinks).toEqual([
      { deviceId: "default", label: "Default", concrete: false },
      { deviceId: "usb-dac-1", label: "USB DAC", concrete: true },
      { deviceId: "usb-dac-2", label: "Audio output (usb-dac-)", concrete: true },
    ]);
    expect(await bindContextOutputSink({}, "usb-dac-1")).toMatchObject({ bound: false });
    expect(await bindContextOutputSink({ setSinkId: async () => undefined }, "default")).toMatchObject({ bound: false });
    // bindContextOutputSink fails closed unless context.sinkId confirms the exact concrete ID!
    expect(
      await bindContextOutputSink({ setSinkId: async () => undefined }, "usb-dac-1"),
    ).toMatchObject({ bound: false });
    expect(
      await bindContextOutputSink(
        { sinkId: { type: "none" }, setSinkId: async () => undefined },
        "usb-dac-1",
      ),
    ).toMatchObject({ bound: false });
    expect(
      await bindContextOutputSink(
        { sinkId: "different-sink", setSinkId: async () => undefined },
        "usb-dac-1",
      ),
    ).toMatchObject({ bound: false });
    const confirmable = {
      sinkId: "" as string | { type: "none" },
      async setSinkId(id: string | { type: "none" }) {
        this.sinkId = id;
      },
    };
    expect(await bindContextOutputSink(confirmable, "usb-dac-1")).toEqual({
      bound: true,
      sinkId: "usb-dac-1",
      reason: null,
    });

    // Mid-capture sinkchange, silent sink change, and invalid sinkId readback MUST all fail closed!
    for (const mode of ["sinkchange", "silent_change", "invalid_none"] as const) {
      const micRoute = makeMic();
      const createRouteShiftCtx = (): LoopbackAudioContextLike => {
        const base = makeMergedContext({ delayMs: 14.5, startOffsetSamples: 512 })();
        let currentSink: string | { type: "none" } = "";
        const listeners: Array<() => void> = [];
        return {
          ...base,
          get sinkId() {
            return currentSink;
          },
          setSinkId: async (id) => {
            currentSink = id;
          },
          addEventListener: (type, fn) => {
            if (type === "sinkchange") listeners.push(fn);
          },
          removeEventListener: (type, fn) => {
            if (type === "sinkchange") {
              const i = listeners.indexOf(fn);
              if (i >= 0) listeners.splice(i, 1);
            }
          },
          createBufferSource: () => {
            const src = base.createBufferSource();
            const origStart = src.start.bind(src);
            src.start = (when?: number) => {
              if (mode === "sinkchange") {
                currentSink = "replacement-sink";
                for (const fn of [...listeners]) fn();
              } else if (mode === "silent_change") {
                currentSink = "replacement-sink";
              } else {
                currentSink = { type: "none" };
              }
              origStart(when);
            };
            return src;
          },
        };
      };
      await expect(
        runGuidedAcousticLoopback({
          outputDeviceLabel: "Wired Studio Headphones",
          outputSinkId: "usb-dac-wired-1",
          observedAt: OBSERVED,
          wasmModule: realWasmModule,
          createContext: createRouteShiftCtx,
          requestMic: micRoute.requestMic,
        }),
      ).rejects.toThrow(mode === "invalid_none" ? "missing, non-concrete, or unpinned" : "changed during loopback");
      expect(micRoute.stopTrack).toHaveBeenCalledTimes(1);
    }

    await expect(runGuidedAcousticLoopback({ outputDeviceLabel: "  " })).rejects.toThrow(
      "Select or enter the output device label",
    );
    expect(supportsBrowserLoopbackCapture()).toBe(false);
    await expect(runGuidedAcousticLoopback({ outputDeviceLabel: "Wired" })).rejects.toThrow(
      "Microphone capture is unavailable",
    );
  });

  it("uses default browser AudioContext and getUserMedia when present, pauses active audio sessions, and stops tracks when AudioContext is missing", async () => {
    const pauseSpy = vi.fn();
    const claim = claimAudioSession(
      { title: "Test session", playing: true, durationS: 60, positionS: 5 },
      { pause: pauseSpy, stop: vi.fn() },
    );

    const stopTrack = vi.fn();
    const fakeStream = { getTracks: () => [{ stop: stopTrack }] } as unknown as MediaStream;
    const origMediaDevices = navigator.mediaDevices;
    const origAudioContext = (window as unknown as Record<string, unknown>).AudioContext;

    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: { getUserMedia: vi.fn().mockResolvedValue(fakeStream) },
    });
    delete (window as unknown as Record<string, unknown>).AudioContext;
    expect(supportsBrowserLoopbackCapture()).toBe(false);
    expect(supportsExplicitAudioSinkBinding()).toBe(false);

    // With mic available but no AudioContext, defaultCreateLoopbackContext throws AND STILL stops mic tracks!
    await expect(
      runGuidedAcousticLoopback({
        outputDeviceLabel: "Wired Studio Headphones",
        observedAt: OBSERVED,
        wasmModule: realWasmModule,
      }),
    ).rejects.toThrow("Web Audio API is unavailable");
    expect(pauseSpy).toHaveBeenCalledTimes(1);
    expect(stopTrack).toHaveBeenCalledTimes(1);

    // Now install default AudioContext with ChannelMergerNode and setSinkId.
    class DefaultFakeAudioContext implements LoopbackAudioContextLike {
      state = "running";
      sinkId = "";
      sampleRate = 48_000;
      currentTime = 0;
      destination = {};
      private processor: LoopbackProcessorNodeLike | null = null;
      async setSinkId(id: string | { type: "none" }) {
        this.sinkId = typeof id === "string" ? id : "";
      }
      async resume() {}
      async close() {
        this.state = "closed";
      }
      createBuffer(_ch: number, len: number) {
        const data = new Float32Array(len);
        return { getChannelData: () => data } as unknown as AudioBuffer;
      }
      createChannelMerger() {
        return { connect: () => undefined, disconnect: () => undefined };
      }
      createBufferSource() {
        const getProc = () => this.processor;
        const source = {
          buffer: null as AudioBuffer | null,
          connect: () => undefined,
          disconnect: () => undefined,
          start: () => {
            const played = source.buffer!.getChannelData(0);
            const totalLen = Math.max(144_000, Math.ceil(played.length + 0.45 * 48_000));
            const delayed = simulateCapture(played, totalLen, 48_000, 14.5, { gain: 0.8, noiseStd: 0.01 });
            const shift = 1024;
            const mic = new Float32Array(shift + totalLen + 2048);
            const ref = new Float32Array(shift + totalLen + 2048);
            mic.set(delayed, shift);
            ref.set(played, shift);
            queueMicrotask(() => {
              for (let off = 0; off < mic.length; off += 2048) {
                const m = mic.subarray(off, Math.min(off + 2048, mic.length));
                const r = ref.subarray(off, Math.min(off + 2048, ref.length));
                getProc()?.onaudioprocess?.({
                  inputBuffer: { getChannelData: (ch: number) => (ch === 1 ? r : m) },
                });
              }
            });
          },
          stop: () => undefined,
        };
        return source;
      }
      createMediaStreamSource() {
        return { connect: () => undefined, disconnect: () => undefined };
      }
      createScriptProcessor() {
        const proc: LoopbackProcessorNodeLike = {
          onaudioprocess: null,
          connect: () => undefined,
          disconnect: () => undefined,
        };
        this.processor = proc;
        return proc;
      }
      createGain() {
        return { gain: { value: 1 }, connect: () => undefined, disconnect: () => undefined };
      }
    }

    (window as unknown as Record<string, unknown>).AudioContext = DefaultFakeAudioContext;
    expect(supportsBrowserLoopbackCapture()).toBe(true);
    expect(supportsExplicitAudioSinkBinding()).toBe(true);
    const measured = await runGuidedAcousticLoopback({
      outputDeviceLabel: "Wired Studio Headphones",
      outputSinkId: "usb-dac-wired-1",
      observedAt: OBSERVED,
      wasmModule: realWasmModule,
    });
    expect(measured.upper_bound_admitted).toBe(true);
    expect(measured.output_sink_id).toBe("usb-dac-wired-1");
    expect(stopTrack).toHaveBeenCalledTimes(2);

    // Exercise the preferred real-time AudioWorklet capture path (clean transfer + frameGaps refusal).
    {
      const addModule = vi.fn().mockResolvedValue(undefined);
      let workletNodePort: {
        onmessage: ((e: { data: unknown }) => void) | null;
        postMessage: ReturnType<typeof vi.fn>;
      } | null = null;
      let emitFrameGaps = 0;
      const makeWorkletCtx = (): LoopbackAudioContextLike => {
        const base = new DefaultFakeAudioContext();
        return {
          get state() {
            return base.state;
          },
          get sinkId() {
            return base.sinkId;
          },
          sampleRate: 48_000,
          currentTime: 0,
          destination: {},
          audioWorklet: { addModule },
          setSinkId: async (id) => base.setSinkId(id),
          resume: async () => undefined,
          close: async () => base.close(),
          createBuffer: (ch, len) => base.createBuffer(ch, len),
          createChannelMerger: () => base.createChannelMerger(),
          createMediaStreamSource: () => base.createMediaStreamSource(),
          createScriptProcessor: () => base.createScriptProcessor(),
          createGain: () => base.createGain(),
          createBufferSource: () => {
            const src = {
              buffer: null as AudioBuffer | null,
              connect: () => undefined,
              disconnect: () => undefined,
              start: () => {
                const played = src.buffer!.getChannelData(0);
                const totalLen = Math.max(144_000, Math.ceil(played.length + 0.45 * 48_000));
                const delayed = simulateCapture(played, totalLen, 48_000, 14.5, { gain: 0.8, noiseStd: 0.01 });
                const shift = 768;
                const mic = new Float32Array(shift + totalLen + 512);
                const ref = new Float32Array(shift + totalLen + 512);
                mic.set(delayed, shift);
                ref.set(played, shift);
                queueMicrotask(() => {
                  workletNodePort?.onmessage?.({
                    data: { type: "complete", startIdx: shift, frameGaps: emitFrameGaps, mic, ref },
                  });
                });
              },
              stop: () => undefined,
            };
            return src;
          },
        };
      };
      class FakeLoopbackWorkletNode {
        port = { onmessage: null as ((e: { data: unknown }) => void) | null, postMessage: vi.fn() };
        constructor() {
          workletNodePort = this.port;
        }
        connect() {}
        disconnect() {}
      }
      const wlMeasured = await runGuidedAcousticLoopback({
        outputDeviceLabel: "Wired Studio Headphones",
        outputSinkId: "usb-dac-wired-1",
        observedAt: OBSERVED,
        wasmModule: realWasmModule,
        fetcher: makeVerifiedIntegrityFetcher(),
        createContext: makeWorkletCtx,
        WorkletNodeCtor: FakeLoopbackWorkletNode as never,
      });
      expect(addModule).toHaveBeenCalledWith(loopbackImmutableUrl);
      expect(wlMeasured.upper_bound_admitted).toBe(true);
      expect(Math.abs(wlMeasured.round_trip_latency_ms - 14.5)).toBeLessThan(0.5);

      // Non-zero render-thread frameGaps MUST fail closed!
      emitFrameGaps = 1;
      await expect(
        runGuidedAcousticLoopback({
          outputDeviceLabel: "Wired Studio Headphones",
          outputSinkId: "usb-dac-wired-1",
          observedAt: OBSERVED,
          wasmModule: realWasmModule,
          fetcher: makeVerifiedIntegrityFetcher(),
          createContext: makeWorkletCtx,
          WorkletNodeCtor: FakeLoopbackWorkletNode as never,
        }),
      ).rejects.toThrow("dropped frames");
    }

    claim.release();
    Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: origMediaDevices });
    if (origAudioContext === undefined) {
      delete (window as unknown as Record<string, unknown>).AudioContext;
    } else {
      (window as unknown as Record<string, unknown>).AudioContext = origAudioContext;
    }
  });
  it("blocks receipt resolution while a devicechange enumeration is still pending and discards if pinned sink vanishes", async () => {
    const wasm = realWasmModule;
    const sr = 48_000;
    const plan = await buildLoopbackProbeStimulus({
      sampleRateHz: sr,
      probeKind: "golay_pair_2048",
      repeats: 3,
      wasmModule: wasm,
    });
    const delaySamples = Math.round(0.0145 * sr);

    const dcListeners = new Set<() => void>();
    const pendingResolvers: Array<(list: Array<{ kind: string; deviceId: string; label: string }>) => void> = [];
    const origMediaDevices = navigator.mediaDevices;
    const fakeMediaDevices = {
      addEventListener: (ev: string, fn: () => void) => {
        if (ev === "devicechange") dcListeners.add(fn);
      },
      removeEventListener: (ev: string, fn: () => void) => {
        if (ev === "devicechange") dcListeners.delete(fn);
      },
      enumerateDevices: () =>
        new Promise<Array<{ kind: string; deviceId: string; label: string }>>((resolve) => {
          pendingResolvers.push(resolve);
        }),
      getUserMedia: async () =>
        ({
          getTracks: () => [{ stop: () => undefined }],
        }) as unknown as MediaStream,
    };
    Object.defineProperty(navigator, "mediaDevices", {
      value: fakeMediaDevices,
      configurable: true,
    });

    try {
      let currentSink = "sink-wired-deferred";
      const makeCtx = () => {
        const ctx: Record<string, unknown> = {
          sampleRate: sr,
          currentTime: 0,
          state: "running",
          destination: {},
          get sinkId() {
            return currentSink;
          },
          setSinkId: async (id: string) => {
            currentSink = id;
          },
          addEventListener: () => undefined,
          removeEventListener: () => undefined,
          resume: async () => undefined,
          close: async () => {
            ctx.state = "closed";
          },
          createBuffer: (ch: number, len: number, rate: number) => {
            const arr = new Float32Array(len);
            return {
              numberOfChannels: ch,
              length: len,
              sampleRate: rate,
              getChannelData: () => arr,
            };
          },
          createGain: () => ({
            gain: { value: 1 },
            connect: () => undefined,
            disconnect: () => undefined,
          }),
          createChannelMerger: () => ({
            connect: () => undefined,
            disconnect: () => undefined,
          }),
          createMediaStreamSource: () => ({
            connect: () => undefined,
            disconnect: () => undefined,
          }),
          createBufferSource: () => {
            const node: Record<string, unknown> = {
              buffer: null,
              connect: () => undefined,
              disconnect: () => undefined,
              stop: () => undefined,
              start: () => {
                // Emit devicechange right when playback starts; enumerateDevices stays pending!
                for (const fn of dcListeners) fn();
                queueMicrotask(() => {
                  const buf = (node.buffer as { getChannelData: (c: number) => Float32Array }).getChannelData(0);
                  const total = Math.max(144_000, Math.ceil(buf.length + 0.45 * sr));
                  const mic = new Float32Array(total);
                  const ref = new Float32Array(total);
                  ref.set(buf, 0);
                  for (let i = 0; i < buf.length && i + delaySamples < total; i += 1) {
                    mic[i + delaySamples] = buf[i] * 0.7;
                  }
                  const cb = proc.onaudioprocess as
                    | ((e: { inputBuffer: { getChannelData: (c: number) => Float32Array } }) => void)
                    | null;
                  if (cb) {
                    for (let off = 0; off < total; off += 2048) {
                      const end = Math.min(total, off + 2048);
                      const mChunk = mic.subarray(off, end);
                      const rChunk = ref.subarray(off, end);
                      cb({
                        inputBuffer: {
                          getChannelData: (ch: number) => (ch === 0 ? mChunk : rChunk),
                        },
                      });
                    }
                  }
                });
              },
            };
            return node;
          },
          createScriptProcessor: () => proc,
        };
        const proc: Record<string, unknown> = {
          onaudioprocess: null,
          connect: () => undefined,
          disconnect: () => undefined,
        };
        return ctx as unknown as LoopbackAudioContextLike;
      };

      let settledState: "pending" | "resolved" | "rejected" = "pending";
      const runPromise = runGuidedAcousticLoopback({
        outputDeviceLabel: "Wired USB Monitor",
        outputSinkId: "sink-wired-deferred",
        probeKind: "golay_pair_2048",
        repeats: 3,
        timeoutMs: 8_000,
        wasmModule: wasm,
        fetcher: makeVerifiedIntegrityFetcher(),
        createContext: makeCtx,
      }).then(
        () => {
          settledState = "resolved";
        },
        (err: Error) => {
          settledState = "rejected";
          return err;
        },
      );

      // Give capture microtasks ample time to finish rendering; promise MUST remain pending!
      await new Promise((r) => setTimeout(r, 80));
      expect(settledState).toBe("pending");
      expect(pendingResolvers.length).toBeGreaterThanOrEqual(1);

      // Now resolve all pending enumerations WITHOUT the pinned sink.
      while (pendingResolvers.length > 0) {
        const res = pendingResolvers.shift();
        res?.([{ kind: "audiooutput", deviceId: "sink-other", label: "Different Output" }]);
      }
      // Also drain any follow-up final verification enumeration.
      await new Promise((r) => setTimeout(r, 20));
      while (pendingResolvers.length > 0) {
        const res = pendingResolvers.shift();
        res?.([{ kind: "audiooutput", deviceId: "sink-other", label: "Different Output" }]);
      }

      const outcome = await runPromise;
      expect(settledState).toBe("rejected");
      expect(outcome).toBeInstanceOf(Error);
      expect((outcome as Error).message).toMatch(/disconnected/i);
      expect(plan.totalCaptureSamples).toBe(144_000);
    } finally {
      Object.defineProperty(navigator, "mediaDevices", {
        value: origMediaDevices,
        configurable: true,
      });
    }
  });

});
