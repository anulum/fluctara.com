// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — 100% coverage unit and integration tests for closedloop-worklet-engine

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  CLOSEDLOOP_TELEMETRY_POLL_MS,
  CLOSEDLOOP_TELEMETRY_SAB_BYTES,
  CLOSEDLOOP_WASM_ASSET_PATH,
  CLOSEDLOOP_WORKLET_MODULE_PATH,
  CLOSEDLOOP_WORKLET_PROCESSOR_NAME,
  SENSOR_RING_CAPACITY,
  SENSOR_RING_SAB_BYTES,
  assessAudioRouteLatency,
  clearCachedClosedLoopWasmModule,
  createClosedLoopTelemetryReader,
  createSensorSampleRingBuffer,
  decodeClosedLoopTelemetry,
  loadClosedLoopWasmModule,
  inferWorkletSlotForMeasure,
  inferWorkletSlotsForFrame,
  startClosedLoopWorkletSession,
  type AudioWorkletNodeConstructorLike,
  type WorkletAudioContextLike,
  type WorkletAudioNodeLike,
  type WorkletGainNodeLike,
  type WorkletNodeLike,
} from "./closedloop-worklet-engine";
import { buildSignalFrame } from "./sensor-bus";
import { parsePassport } from "./calibration-passport-contracts";
import { audioLoopbackFixture, fullPassport } from "@/components/calibration/calibration-fixtures";

// The integrity check itself is tested against real digests in module-integrity.test.ts; here a
// double that fetches like the real one (without the digest) checks that the engine routes every
// module through it.
const integrity = vi.hoisted(() => ({
  verifiedModuleBytes: vi.fn(
    async (
      path: string,
      fetcher?: (url: string) => Promise<{ ok: boolean; status: number; arrayBuffer(): Promise<ArrayBuffer> }>,
    ): Promise<ArrayBuffer> => {
      const response = await (fetcher ?? ((url: string) => fetch(url)))(path);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return response.arrayBuffer();
    },
  ),
  verifyRuntimeModule: vi.fn(async (path: string) => path),
}));
vi.mock("./module-integrity", () => integrity);

const wasmBytes = readFileSync(resolve(process.cwd(), "public/fluctara_worklet_wasm_bg.wasm"));
const realWasmModule = new WebAssembly.Module(wasmBytes);

function makeFakeContext(opts: {
  state?: string;
  withRamps?: boolean;
  maxChannelCount?: number;
  withWorklet?: boolean;
  failAddModule?: boolean;
  baseLatency?: number;
  outputLatency?: number;
} = {}) {
  const events: string[] = [];
  const makeNode = (label: string): WorkletAudioNodeLike => ({
    connect: () => {
      events.push(`connect:${label}`);
    },
    disconnect: () => {
      events.push(`disconnect:${label}`);
    },
  });
  const makeGain = (label: string): WorkletGainNodeLike => ({
    ...makeNode(label),
    gain:
      opts.withRamps === false
        ? { value: 1 }
        : {
            value: 1,
            setValueAtTime: (v: number) => {
              events.push(`set:${label}:${v}`);
            },
            linearRampToValueAtTime: (v: number) => {
              events.push(`ramp:${label}:${v}`);
            },
          },
  });

  let closed = false;
  const ctx: WorkletAudioContextLike & { events: string[]; closed: () => boolean } = {
    events,
    closed: () => closed,
    state: opts.state ?? "running",
    sampleRate: 48_000,
    currentTime: 1.5,
    baseLatency: opts.baseLatency ?? 0.004,
    outputLatency: opts.outputLatency ?? 0.004,
    destination: {
      ...makeNode("destination"),
      maxChannelCount: opts.maxChannelCount ?? 2,
    },
    audioWorklet:
      opts.withWorklet === false
        ? undefined
        : {
            addModule: async (url: string) => {
              events.push(`addModule:${url}`);
              if (opts.failAddModule) throw new Error("module load failed");
            },
          },
    resume: async () => {
      ctx.state = "running";
      events.push("resume");
    },
    close: async () => {
      closed = true;
      ctx.state = "closed";
      events.push("close");
    },
    createGain: () => makeGain("gain"),
    createChannelSplitter: () => makeNode("splitter"),
    createChannelMerger: () => makeNode("merger"),
  };
  return ctx;
}

function makeFakeWorkletCtor() {
  const sentMessages: unknown[] = [];
  const ports: Array<WorkletNodeLike["port"]> = [];
  let lastOptions: Record<string, unknown> | undefined;

  const Ctor: AudioWorkletNodeConstructorLike = class {
    port: WorkletNodeLike["port"];
    constructor(
      _ctx: WorkletAudioContextLike,
      name: string,
      options?: { processorOptions?: Record<string, unknown> },
    ) {
      expect(name).toBe(CLOSEDLOOP_WORKLET_PROCESSOR_NAME);
      lastOptions = options?.processorOptions;
      const portObj: WorkletNodeLike["port"] = {
        postMessage: (msg: unknown) => {
          sentMessages.push(msg);
        },
        onmessage: null,
      };
      this.port = portObj;
      ports.push(portObj);
    }
    connect() {}
    disconnect() {}
  };

  return {
    Ctor,
    sentMessages,
    ports,
    getLastOptions: () => lastOptions,
  };
}

/** Start one millisecond before expiry without changing worklet scheduling. */
function sessionLoopback() {
  const loopback = parsePassport({
    ...fullPassport(),
    components: { ...(fullPassport().components as Record<string, unknown>), audio_loopback: audioLoopbackFixture() },
  }).components.audio_loopback!;
  vi.useFakeTimers({ toFake: ["Date"], now: Date.parse(loopback.timing_report.expires_at) - 1 });
  return loopback;
}

afterEach(() => {
  vi.useRealTimers();
  clearCachedClosedLoopWasmModule();
  vi.unstubAllGlobals();
});

describe("closedloop-worklet-engine", () => {
  it("compiles, caches, and clears the real WebAssembly module, handling HTTP failures", async () => {
    let calls = 0;
    const arrayBuf = wasmBytes.buffer.slice(
      wasmBytes.byteOffset,
      wasmBytes.byteOffset + wasmBytes.byteLength,
    );
    vi.stubGlobal("fetch", async (url: string) => {
      expect(url).toBe(CLOSEDLOOP_WASM_ASSET_PATH);
      calls += 1;
      return {
        ok: true,
        status: 200,
        arrayBuffer: async () => arrayBuf,
      };
    });

    const m1 = await loadClosedLoopWasmModule();
    const m2 = await loadClosedLoopWasmModule();
    expect(m1).toBeInstanceOf(WebAssembly.Module);
    expect(m2).toBe(m1);
    expect(calls).toBe(1);

    // Custom fetcher bypasses global cache
    const mCustom = await loadClosedLoopWasmModule(async () => ({
      ok: true,
      status: 200,
      arrayBuffer: async () => arrayBuf,
    }));
    expect(mCustom).toBeInstanceOf(WebAssembly.Module);

    clearCachedClosedLoopWasmModule();
    vi.stubGlobal("fetch", async () => ({
      ok: false,
      status: 503,
      arrayBuffer: async () => new ArrayBuffer(0),
    }));
    await expect(loadClosedLoopWasmModule()).rejects.toThrow(/HTTP 503/);
  });

  it("compiles WebAssembly only from bytes that passed the integrity check", async () => {
    const fetcher = async () => ({ ok: true, status: 200, arrayBuffer: async () => new ArrayBuffer(8) });
    integrity.verifiedModuleBytes.mockRejectedValueOnce(new Error("integrity refused"));
    const compile = vi.spyOn(WebAssembly, "compile");
    await expect(loadClosedLoopWasmModule(fetcher)).rejects.toThrow("integrity refused");
    expect(integrity.verifiedModuleBytes).toHaveBeenLastCalledWith(CLOSEDLOOP_WASM_ASSET_PATH, fetcher);
    expect(compile).not.toHaveBeenCalled();
    compile.mockRestore();
  });

  it("verifies the closed-loop worklet before registering it, and registers nothing it refuses", async () => {
    const ctx = makeFakeContext({ withRamps: true });
    const harness = makeFakeWorkletCtor();
    integrity.verifyRuntimeModule.mockRejectedValueOnce(new Error("integrity refused"));
    await expect(
      startClosedLoopWorkletSession({ wasmModule: realWasmModule, context: ctx, WorkletNodeCtor: harness.Ctor }),
    ).rejects.toThrow("integrity refused");
    expect(integrity.verifyRuntimeModule).toHaveBeenLastCalledWith(CLOSEDLOOP_WORKLET_MODULE_PATH, undefined);
    expect(ctx.events.filter((e) => e.startsWith("addModule:"))).toHaveLength(0);
    const fetcher = async () => ({ ok: true, status: 200, arrayBuffer: async () => new ArrayBuffer(0) });
    const session = await startClosedLoopWorkletSession({
      wasmModule: realWasmModule,
      context: ctx,
      WorkletNodeCtor: harness.Ctor,
      fetcher,
    });
    expect(integrity.verifyRuntimeModule).toHaveBeenLastCalledWith(CLOSEDLOOP_WORKLET_MODULE_PATH, fetcher);
    expect(ctx.events).toContain(`addModule:${CLOSEDLOOP_WORKLET_MODULE_PATH}`);
    await session.dispose();
  });

  it("manages lock-free SPSC SharedArrayBuffer packets, chunking, overflow drops, and missing SAB", () => {
    expect(() => createSensorSampleRingBuffer(new SharedArrayBuffer(16))).toThrow(RangeError);

    const ring = createSensorSampleRingBuffer()!;
    expect(ring).not.toBeNull();
    expect(ring.buffer.byteLength).toBe(SENSOR_RING_SAB_BYTES);
    expect(ring.pushSamples({ slotIdx: 0, samples: [], sampleRateHz: 250, enqueueMs: 0 })).toEqual({
      writtenSlots: 0,
      dropped: false,
    });

    // 130 samples chunks into 3 ring slots (64 + 64 + 2)
    const samples130 = Array.from({ length: 130 }, (_, i) => i * 0.5);
    const res = ring.pushSamples({
      slotIdx: 1,
      samples: samples130,
      sampleRateHz: 250,
      clockUncertaintyNs: 500_000,
      quality: "warning",
      enqueueMs: 12.5,
    });
    expect(res).toEqual({ writtenSlots: 3, dropped: false });
    expect(ring.pendingSlots()).toBe(3);

    // Fill until only 1 slot remains (63/64 used), then push a 2-slot packet (100 samples):
    // must reject atomically with 0 written slots instead of splitting a partial packet into the ring.
    for (let k = 0; k < SENSOR_RING_CAPACITY - 4; k += 1) {
      ring.pushSamples({ slotIdx: 0, samples: [1], sampleRateHz: 250, quality: "invalid", enqueueMs: k });
    }
    expect(ring.pendingSlots()).toBe(SENSOR_RING_CAPACITY - 1);
    const partialSplitAttempt = ring.pushSamples({
      slotIdx: 0,
      samples: Array.from({ length: 100 }, (_, i) => i),
      sampleRateHz: 250,
      enqueueMs: 98,
    });
    expect(partialSplitAttempt).toEqual({ writtenSlots: 0, dropped: true });
    expect(ring.pendingSlots()).toBe(SENSOR_RING_CAPACITY - 1);
    expect(ring.droppedCount()).toBe(1);

    // Fill the final free slot, then confirm a 1-slot overflow also drops cleanly.
    expect(
      ring.pushSamples({ slotIdx: 0, samples: [2], sampleRateHz: 250, quality: "invalid", enqueueMs: 98.5 }),
    ).toEqual({ writtenSlots: 1, dropped: false });
    const overflow = ring.pushSamples({ slotIdx: 0, samples: [99], sampleRateHz: 250, enqueueMs: 99 });
    expect(overflow).toEqual({ writtenSlots: 0, dropped: true });
    expect(ring.droppedCount()).toBe(2);

    ring.signalTrustReset();
    const header = new Int32Array(ring.buffer, 0, 8);
    expect(Atomics.load(header, 3)).toBe(1);

    // Reuse existing valid SharedArrayBuffer
    const preallocRing = createSensorSampleRingBuffer(new SharedArrayBuffer(SENSOR_RING_SAB_BYTES));
    expect(preallocRing).not.toBeNull();

    // Missing SharedArrayBuffer & throwing SharedArrayBuffer constructor
    vi.stubGlobal("SharedArrayBuffer", undefined);
    expect(createSensorSampleRingBuffer()).toBeNull();
    vi.stubGlobal(
      "SharedArrayBuffer",
      function () {
        throw new SecurityErrorMock();
      },
    );
    expect(createSensorSampleRingBuffer()).toBeNull();
  });

  it("decodes all telemetry combinations and enforces seqlock consistency", () => {
    const empty = decodeClosedLoopTelemetry([]);
    expect(empty.mode).toBe("sws_plas");
    expect(empty.trustState).toBe("hold");
    expect(empty.routingTier).toBe("inactive");
    expect(empty.routeRefusal).toBe("none");
    expect(empty.refusalReason).toBeNull();

    const pacA2dp = decodeClosedLoopTelemetry([
      1, 0, 1, 1, 1.2, 1.5, 0.9, 0.1, 0.8, 145, 2.7, 0, 0.6, 6.0, 512, 4,
    ]);
    expect(pacA2dp.mode).toBe("theta_gamma_pac");
    expect(pacA2dp.trustState).toBe("admit");
    expect(pacA2dp.routingTier).toBe("tier1_sub_cycle_phase_lock");
    expect(pacA2dp.routeRefusal).toBe("bluetooth_a2dp_refused");
    expect(pacA2dp.refusalReason).toMatch(/Bluetooth A2DP/);

    const rsaOffLat = decodeClosedLoopTelemetry([
      2, 2, 2, 2, 0.5, 0.6, 0.4, 0.7, 0.5, 55, 3.1, 2, 0, 0.1, 1024, 8,
    ]);
    expect(rsaOffLat.mode).toBe("rsa_baroreflex");
    expect(rsaOffLat.trustState).toBe("off");
    expect(rsaOffLat.routingTier).toBe("tier2_macro_control");
    expect(rsaOffLat.routeRefusal).toBe("total_latency_exceeded_40ms");
    expect(rsaOffLat.refusalReason).toMatch(/40 ms/);

    const tier2Ref = decodeClosedLoopTelemetry([0, 1, 2, 3, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
    expect(tier2Ref.routeRefusal).toBe("tier2_insufficient_for_sub_cycle");
    expect(tier2Ref.refusalReason).toMatch(/30 degrees/);

    const unmeasuredRef = decodeClosedLoopTelemetry([0, 1, 1, 4, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
    expect(unmeasuredRef.routeRefusal).toBe("route_latency_unmeasured");
    expect(unmeasuredRef.refusalReason).toMatch(/route_latency_unmeasured/);

    const missingRoleRef = decodeClosedLoopTelemetry([1, 0, 1, 5, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
    expect(missingRoleRef.routeRefusal).toBe("missing_oscillator_role");
    expect(missingRoleRef.refusalReason).toMatch(/rhythm node role/);

    expect(() => createClosedLoopTelemetryReader(new SharedArrayBuffer(16))).toThrow(RangeError);
    const preallocReader = createClosedLoopTelemetryReader(
      new SharedArrayBuffer(CLOSEDLOOP_TELEMETRY_SAB_BYTES),
    );
    expect(preallocReader).not.toBeNull();
    const reader = createClosedLoopTelemetryReader()!;
    expect(reader.buffer.byteLength).toBe(CLOSEDLOOP_TELEMETRY_SAB_BYTES);
    expect(reader.read()).toBeNull(); // seq === 0

    const seq = new Int32Array(reader.buffer, 0, 2);
    const data = new Float64Array(reader.buffer, 8, 16);
    Atomics.store(seq, 0, 1); // odd write in progress -> returns null immediately without tight spinning
    const oddSpy = vi.spyOn(
      Atomics as unknown as { load: (ta: Int32Array, index: number) => number },
      "load",
    );
    expect(reader.read()).toBeNull();
    expect(oddSpy).toHaveBeenCalledTimes(1);
    oddSpy.mockRestore();

    data[0] = 1;
    data[1] = 0;
    data[10] = 2.67;
    Atomics.store(seq, 0, 2); // committed even seq
    const snap = reader.read()!;
    expect(snap.mode).toBe("theta_gamma_pac");
    expect(snap.actuationLatencyMs).toBeCloseTo(2.67, 2);

    // Concurrent writer torn seqlock retry exhaustion returns null cleanly
    const loadSpy = vi.spyOn(
      Atomics as unknown as { load: (ta: Int32Array, index: number) => number },
      "load",
    );
    let flip = 2;
    loadSpy.mockImplementation(() => {
      flip += 2;
      return flip;
    });
    expect(reader.read()).toBeNull();
    loadSpy.mockRestore();

    vi.stubGlobal("SharedArrayBuffer", undefined);
    expect(createClosedLoopTelemetryReader()).toBeNull();
    vi.stubGlobal(
      "SharedArrayBuffer",
      function () {
        throw new Error("isolated context required");
      },
    );
    expect(createClosedLoopTelemetryReader()).toBeNull();
  });

  it("assesses audio output latency, unmeasured routes, Bluetooth A2DP sinks, calibrated overrides, and mono downmix", () => {
    const wired = assessAudioRouteLatency({
      baseLatencyS: 0.004,
      outputLatencyS: 0.00533,
      sampleRateHz: 48_000,
      maxChannelCount: 2,
      sinkLabel: "Studio USB DAC",
      sensorLatencyMs: 4,
    });
    expect(wired.latencyMeasured).toBe(true);
    expect(wired.tier1Admissible).toBe(true);
    expect(wired.routeRefusal).toBe("none");
    expect(wired.isBluetoothA2dp).toBe(false);
    expect(wired.isMonoDestination).toBe(false);
    expect(wired.refusalReason).toBeNull();
    expect(wired.outputLatencyMs).toBeCloseTo(12, 1);

    // Unmeasured routes (undefined, NaN, negative, or zero outputLatencyS without calibrated loopback) MUST be refused.
    for (const unmeasuredCase of [
      { sampleRateHz: 48_000 },
      { sampleRateHz: 48_000, baseLatencyS: 0.004, outputLatencyS: undefined },
      { sampleRateHz: 48_000, baseLatencyS: 0.004, outputLatencyS: NaN },
      { sampleRateHz: 48_000, baseLatencyS: 0.004, outputLatencyS: 0 },
      { sampleRateHz: 48_000, baseLatencyS: 0, outputLatencyS: 0 },
      { sampleRateHz: 48_000, baseLatencyS: NaN, outputLatencyS: 0.004 },
      { sampleRateHz: 48_000, baseLatencyS: -0.001, outputLatencyS: 0.004 },
      { sampleRateHz: 48_000, sinkLabel: "" },
    ]) {
      const assessed = assessAudioRouteLatency(unmeasuredCase);
      expect(assessed.latencyMeasured).toBe(false);
      expect(assessed.tier1Admissible).toBe(false);
      expect(assessed.routeRefusal).toBe("route_latency_unmeasured");
      expect(assessed.refusalReason).toMatch(/route_latency_unmeasured/);
    }

    const a2dpLabel = assessAudioRouteLatency({
      sampleRateHz: 48_000,
      maxChannelCount: 1,
      sinkLabel: "AirPods Pro Bluetooth",
    });
    expect(a2dpLabel.isBluetoothA2dp).toBe(true);
    expect(a2dpLabel.isMonoDestination).toBe(true);
    expect(a2dpLabel.tier1Admissible).toBe(false);
    expect(a2dpLabel.routeRefusal).toBe("bluetooth_a2dp_refused");
    expect(a2dpLabel.refusalReason).toMatch(/Bluetooth A2DP/);

    // Bare boolean calibratedLoopbackUnder40Ms without numeric calibratedLoopbackMs MUST fail closed
    // so Safari/Firefox (outputLatency === undefined) never collapse to one 2.67 ms quantum or bypass A2DP.
    const bareBooleanRefused = assessAudioRouteLatency({
      sampleRateHz: 48_000,
      baseLatencyS: undefined,
      outputLatencyS: undefined,
      sensorLatencyMs: 25,
      sinkLabel: "USB Studio Headphones",
      calibratedLoopbackUnder40Ms: true,
    });
    expect(bareBooleanRefused.latencyMeasured).toBe(false);
    expect(bareBooleanRefused.tier1Admissible).toBe(false);
    expect(bareBooleanRefused.routeRefusal).toBe("route_latency_unmeasured");

    const bareBooleanWirelessRefused = assessAudioRouteLatency({
      sampleRateHz: 48_000,
      baseLatencyS: undefined,
      outputLatencyS: undefined,
      sinkLabel: "Wireless Low-Latency Dongle",
      calibratedLoopbackUnder40Ms: true,
    });
    expect(bareBooleanWirelessRefused.latencyMeasured).toBe(false);
    expect(bareBooleanWirelessRefused.tier1Admissible).toBe(false);
    expect(bareBooleanWirelessRefused.routeRefusal).toBe("bluetooth_a2dp_refused");

    // Non-positive or non-finite calibratedLoopbackMs also fail closed.
    for (const badMs of [0, -4, Number.NaN, Number.POSITIVE_INFINITY, null]) {
      const rejected = assessAudioRouteLatency({
        sampleRateHz: 48_000,
        calibratedLoopbackMs: badMs,
      });
      expect(rejected.latencyMeasured).toBe(false);
      expect(rejected.routeRefusal).toBe("route_latency_unmeasured");
    }

    // Explicit numeric calibratedLoopbackMs preserves the true prediction horizon on Safari/Firefox
    // and enforces the 40 ms total-latency guard against output + sensor latency.
    const calibratedWireless = assessAudioRouteLatency({
      sampleRateHz: 0, // fallback to 48k
      baseLatencyS: -1, // unmeasured browser baseLatency
      outputLatencyS: NaN, // unmeasured browser outputLatency (Safari/Firefox)
      sensorLatencyMs: -5, // fallback to 0
      sinkLabel: "Wireless Low-Latency Dongle",
      calibratedLoopbackMs: 18.5,
    });
    expect(calibratedWireless.latencyMeasured).toBe(true);
    expect(calibratedWireless.outputLatencyMs).toBe(18.5);
    expect(calibratedWireless.totalLatencyMs).toBe(18.5);
    expect(calibratedWireless.tier1Admissible).toBe(true);
    expect(calibratedWireless.routeRefusal).toBe("none");

    const safariCombinedOver40 = assessAudioRouteLatency({
      sampleRateHz: 48_000,
      baseLatencyS: undefined,
      outputLatencyS: undefined,
      sensorLatencyMs: 25,
      calibratedLoopbackMs: 22,
    });
    expect(safariCombinedOver40.latencyMeasured).toBe(true);
    expect(safariCombinedOver40.outputLatencyMs).toBe(22);
    expect(safariCombinedOver40.totalLatencyMs).toBe(47);
    expect(safariCombinedOver40.tier1Admissible).toBe(false);
    expect(safariCombinedOver40.routeRefusal).toBe("total_latency_exceeded_40ms");

    const explicitAt40Refused = assessAudioRouteLatency({
      sampleRateHz: 48_000,
      calibratedLoopbackMs: 40,
    });
    expect(explicitAt40Refused.latencyMeasured).toBe(true);
    expect(explicitAt40Refused.tier1Admissible).toBe(false);
    expect(explicitAt40Refused.routeRefusal).toBe("total_latency_exceeded_40ms");

    // When both browser latency and numeric calibratedLoopbackMs are present, take conservative max.
    const conservativeMax = assessAudioRouteLatency({
      sampleRateHz: 48_000,
      baseLatencyS: 0.004,
      outputLatencyS: 0.005,
      sensorLatencyMs: 4,
      calibratedLoopbackMs: 21,
    });
    expect(conservativeMax.outputLatencyMs).toBe(21);
    expect(conservativeMax.totalLatencyMs).toBe(25);
    expect(conservativeMax.tier1Admissible).toBe(true);

    const highLat = assessAudioRouteLatency({
      baseLatencyS: 0.025,
      outputLatencyS: 0.025,
      sampleRateHz: 48_000,
    });
    expect(highLat.latencyMeasured).toBe(true);
    expect(highLat.tier1Admissible).toBe(false);
    expect(highLat.routeRefusal).toBe("total_latency_exceeded_40ms");
    expect(highLat.refusalReason).toMatch(/40 ms/);

    // Concrete sinkId matching + scoped slow-receipt refusal (Finding 2)
    const loopback = parsePassport({
      ...fullPassport(),
      components: { ...(fullPassport().components as Record<string, unknown>), audio_loopback: audioLoopbackFixture() },
    }).components.audio_loopback!;
    const pinnedOk = assessAudioRouteLatency({
      sampleRateHz: 48_000,
      sinkId: "usb-dac-wired-1",
      sinkLabel: "Wired Studio Headphones",
      loopbackCalibration: loopback,
      nowMs: Date.parse("2026-11-28T08:00:00Z"),
    });
    expect(pinnedOk.tier1Admissible).toBe(true);
    const wrongSink = assessAudioRouteLatency({
      sampleRateHz: 48_000,
      sinkId: "different-dac-2",
      sinkLabel: "Wired Studio Headphones",
      loopbackCalibration: loopback,
      nowMs: Date.parse("2026-11-28T08:00:00Z"),
    });
    expect(wrongSink.tier1Admissible).toBe(false);
    expect(wrongSink.routeRefusal).toBe("route_latency_unmeasured");

    // Slow loopback receipt on sink A must NOT refuse an unrelated measured wired sink B!
    const slowLoopback = {
      ...loopback,
      round_trip_latency_ms: 185,
      max_round_trip_latency_ms: 185.2,
      upper_bound_admitted: false,
      refusal_reason: "round_trip_exceeded_40ms" as const,
    };
    const sameSinkSlow = assessAudioRouteLatency({
      sampleRateHz: 48_000,
      baseLatencyS: 0.004,
      outputLatencyS: 0.006,
      sinkId: "usb-dac-wired-1",
      sinkLabel: "Wired Studio Headphones",
      loopbackCalibration: slowLoopback,
      nowMs: Date.parse("2026-11-28T08:00:00Z"),
    });
    expect(sameSinkSlow.tier1Admissible).toBe(false);
    expect(sameSinkSlow.routeRefusal).toBe("total_latency_exceeded_40ms");

    const otherSinkMeasured = assessAudioRouteLatency({
      sampleRateHz: 48_000,
      baseLatencyS: 0.004,
      outputLatencyS: 0.006,
      sinkId: "other-wired-dac",
      sinkLabel: "Other Wired DAC",
      loopbackCalibration: slowLoopback,
      nowMs: Date.parse("2026-11-28T08:00:00Z"),
    });
    expect(otherSinkMeasured.tier1Admissible).toBe(true);
  });

  it("pins concrete sinkId via setSinkId and re-assesses route live on sinkchange and devicechange", async () => {
    const baseCtx = makeFakeContext({ state: "running", baseLatency: 0, outputLatency: 0 });
    const sinkListeners: Array<() => void> = [];
    const deviceListeners: Array<() => void> = [];
    let currentSinkId = "";
    const ctx: WorkletAudioContextLike = {
      ...baseCtx,
      get sinkId() {
        return currentSinkId;
      },
      setSinkId: async (id: string) => {
        currentSinkId = id;
      },
      addEventListener: (type: string, fn: () => void) => {
        if (type === "sinkchange") sinkListeners.push(fn);
      },
      removeEventListener: (type: string, fn: () => void) => {
        if (type === "sinkchange") {
          const i = sinkListeners.indexOf(fn);
          if (i >= 0) sinkListeners.splice(i, 1);
        }
      },
    };
    let presentSinks = [
      { kind: "audiooutput", deviceId: "usb-dac-wired-1", label: "Wired Studio Headphones", groupId: "g1" },
    ];
    const origMediaDevices = navigator.mediaDevices;
    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: {
        enumerateDevices: async () => presentSinks,
        addEventListener: (type: string, fn: () => void) => {
          if (type === "devicechange") deviceListeners.push(fn);
        },
        removeEventListener: (type: string, fn: () => void) => {
          if (type === "devicechange") {
            const i = deviceListeners.indexOf(fn);
            if (i >= 0) deviceListeners.splice(i, 1);
          }
        },
      },
    });

    try {
      const harness = makeFakeWorkletCtor();
      const loopback = sessionLoopback();
      const updates: Array<{ tier1: boolean; refusal: string }> = [];

      const session = await startClosedLoopWorkletSession({
        wasmModule: realWasmModule,
        context: ctx,
        WorkletNodeCtor: harness.Ctor,
        sinkId: "usb-dac-wired-1",
        sinkLabel: "Wired Studio Headphones",
        loopbackCalibration: loopback,
        onRouteAssessmentChange: (a) => updates.push({ tier1: a.tier1Admissible, refusal: a.routeRefusal }),
      });

      expect(currentSinkId).toBe("usb-dac-wired-1");
      expect(session.routeAssessment().tier1Admissible).toBe(true);

      // Output switches unexpectedly to another sink -> live sinkchange revokes Tier-1 immediately!
      currentSinkId = "unqualified-bt-sink";
      for (const fn of [...sinkListeners]) fn();
      expect(session.routeAssessment().tier1Admissible).toBe(false);
      expect(updates.at(-1)).toEqual({ tier1: false, refusal: "route_latency_unmeasured" });

      // Switching back on sinkchange restores pinned admissibility
      currentSinkId = "usb-dac-wired-1";
      for (const fn of [...sinkListeners]) fn();
      expect(session.routeAssessment().tier1Admissible).toBe(true);

      // Unplugging the pinned USB DAC triggers devicechange and revokes Tier-1 immediately!
      presentSinks = [];
      for (const fn of [...deviceListeners]) fn();
      await Promise.resolve();
      await Promise.resolve();
      expect(session.routeAssessment().tier1Admissible).toBe(false);
      expect(session.routeAssessment().routeRefusal).toBe("route_latency_unmeasured");

      await session.dispose();
      expect(sinkListeners).toHaveLength(0);
      expect(deviceListeners).toHaveLength(0);
    } finally {
      Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: origMediaDevices });
    }
  });

  it("drives a full closed-loop worklet session over both SAB ring and MessagePort fallback", async () => {
    const ctx = makeFakeContext({ state: "suspended", withRamps: true });
    const harness = makeFakeWorkletCtor();
    const receivedTelemetry: number[] = [];
    const receivedFaults: Array<{ reason: string; droppedSlots: number; totalDroppedSlots: number }> = [];
    const receivedModeRefusals: Array<{ mode: string; reason: string; message: string }> = [];
    const stopped: string[] = [];

    const session = await startClosedLoopWorkletSession({
      mode: "theta_gamma_pac",
      volume: 0.5,
      leftGain: 0.9,
      rightGain: 0.85,
      compiledProgramJson: '{"schema":"fluctara.compiled-kuramoto-program.v1"}',
      wasmModule: realWasmModule,
      context: ctx,
      WorkletNodeCtor: harness.Ctor,
      onTelemetry: (t) => receivedTelemetry.push(t.renderedFrames),
      onTrustFault: (f) => receivedFaults.push(f),
      onModeRefused: (r) => receivedModeRefusals.push(r),
      onStopped: () => stopped.push("stopped"),
    });

    expect(ctx.events).toContain(`addModule:${CLOSEDLOOP_WORKLET_MODULE_PATH}`);
    expect(ctx.events).toContain("resume");
    expect(session.usesSharedArrayBuffer).toBe(true);
    expect(session.routeAssessment().tier1Admissible).toBe(true);

    // Second session on the SAME context skips duplicate addModule registration
    const sessionSameCtx = await startClosedLoopWorkletSession({
      wasmModule: realWasmModule,
      context: ctx,
      WorkletNodeCtor: harness.Ctor,
    });
    expect(ctx.events.filter((e) => e.startsWith("addModule:"))).toHaveLength(1);
    await sessionSameCtx.dispose();

    // Session without SharedArrayBuffer and without AudioParam ramp methods
    const session2 = await startClosedLoopWorkletSession({
      wasmModule: realWasmModule,
      context: makeFakeContext({ withRamps: false }),
      WorkletNodeCtor: harness.Ctor,
      disableSharedRing: true,
    });
    expect(session2.usesSharedArrayBuffer).toBe(false);
    expect(session2.readTelemetry()).toBeNull();
    session2.ingestSamples({ slotIdx: 0, samples: [1.5, 2.5], sampleRateHz: 250 });

    // Exercise SAB ring ingestion + SignalFrame routing across all modalities/layouts/qualities
    session.ingestSamples({ slotIdx: 1, samples: [], sampleRateHz: 250 });
    session.ingestSamples({ slotIdx: 1, samples: [10, 20], sampleRateHz: 250 });

    const swsFrame = buildSignalFrame({
      streamId: "eeg.so",
      sourceId: "sim",
      sourceKind: "neuro.eeg",
      epochId: "ep1",
      sequence: 1,
      numeratorHz: 250,
      channels: [
        { index: 0, channel_id: "fpz", measure_id: "eeg.slow_wave", unit_ucum: "uV" },
        { index: 1, channel_id: "fz", measure_id: "eeg.theta", unit_ucum: "uV" },
        { index: 2, channel_id: "cz", measure_id: "eeg.delta", unit_ucum: "uV" },
        { index: 3, channel_id: "ibi", measure_id: "cardiac.ibi", unit_ucum: "s" },
        { index: 4, channel_id: "hr", measure_id: "cardiac.interbeat", unit_ucum: "bpm" },
        { index: 5, channel_id: "br", measure_id: "breath.flow", unit_ucum: "au" },
      ],
      channelValues: [
        [45, 50],
        [20, 25],
        [30, 35],
        [0.9, 0.95],
        [65, 66],
        [0.1, 0.2],
      ],
      quality: [{ code: "drift", severity: "warning" }],
    });
    session.ingestSignalFrame(swsFrame);
    session.ingestSignalFrame({ ...swsFrame, quality: [] });

    const sampleMajorRespAndRr = {
      ...buildSignalFrame({
        streamId: "cardio.resp",
        sourceId: "sim",
        sourceKind: "cardio",
        epochId: "ep1",
        sequence: 2,
        numeratorHz: 1,
        channels: [
          { index: 0, channel_id: "rr", measure_id: "cardiac.rr", unit_ucum: "ms" },
          { index: 1, channel_id: "belt", measure_id: "respiration.effort", unit_ucum: "au" },
        ],
        channelValues: [[1000], [0.5]],
        quality: [{ code: "lead_off", severity: "invalid" }],
      }),
      layout: "sample_major" as const,
    };
    session2.ingestSignalFrame(sampleMajorRespAndRr);
    // Raw Polar ECG / ACC / Muse PPG frames must NEVER overwrite cortical EEG slot 1.
    session.ingestSignalFrame(
      buildSignalFrame({
        streamId: "aux.raw",
        sourceId: "polar",
        sourceKind: "wearable.ble.polar_pmd_acc",
        epochId: "ep1",
        sequence: 3,
        numeratorHz: 50,
        channels: [
          { index: 0, channel_id: "acc_x", measure_id: "motion.acc_x", unit_ucum: "m[g_0]" },
          { index: 1, channel_id: "ecg0", measure_id: "cardiac.ecg", unit_ucum: "uV" },
          { index: 2, channel_id: "ppg1", measure_id: "cardiac.ppg_ppg1", unit_ucum: "1" },
        ],
        channelValues: [[10], [500], [100000]],
      }),
    );
    session2.ingestSignalFrame({ ...swsFrame, channels: [], sample_count: 0 });

    // Update route overrides (uncalibrated or bare-boolean override refused; numeric calibratedLoopbackMs admitted; > 40 ms & A2DP refused)
    const uncalibratedLowOverride = session.updateRouteProfile({
      outputLatencyOverrideMs: 12,
      transportKind: "wired",
      calibratedLoopbackUnder40Ms: true,
      calibratedLoopbackMs: null,
    });
    expect(uncalibratedLowOverride.tier1Admissible).toBe(false);
    expect(uncalibratedLowOverride.latencyMeasured).toBe(false);
    expect(uncalibratedLowOverride.routeRefusal).toBe("route_latency_unmeasured");

    const calibratedLowOverride = session.updateRouteProfile({
      outputLatencyOverrideMs: 12,
      transportKind: "wired",
      calibratedLoopbackMs: 14,
    });
    expect(calibratedLowOverride.tier1Admissible).toBe(true);
    expect(calibratedLowOverride.outputLatencyMs).toBe(14);
    expect(calibratedLowOverride.totalLatencyMs).toBe(18);

    const zeroOverrideUnmeasured = session.updateRouteProfile({
      outputLatencyOverrideMs: 0,
      transportKind: "wired",
      calibratedLoopbackMs: null,
    });
    expect(zeroOverrideUnmeasured.tier1Admissible).toBe(false);
    expect(zeroOverrideUnmeasured.latencyMeasured).toBe(false);
    expect(zeroOverrideUnmeasured.routeRefusal).toBe("route_latency_unmeasured");

    const zeroOverrideWithNumericLoopback = session.updateRouteProfile({
      outputLatencyOverrideMs: 0,
      transportKind: "wired",
      calibratedLoopbackMs: 12,
    });
    expect(zeroOverrideWithNumericLoopback.tier1Admissible).toBe(true);
    expect(zeroOverrideWithNumericLoopback.outputLatencyMs).toBe(12);

    const slowNumericLoopback = session.updateRouteProfile({
      outputLatencyOverrideMs: 10,
      transportKind: "wired",
      calibratedLoopbackMs: 42,
    });
    expect(slowNumericLoopback.tier1Admissible).toBe(false);
    expect(slowNumericLoopback.routeRefusal).toBe("total_latency_exceeded_40ms");

    const slowOverride = session.updateRouteProfile({
      outputLatencyOverrideMs: 55,
      transportKind: "wired",
      calibratedLoopbackMs: null,
    });
    expect(slowOverride.tier1Admissible).toBe(false);
    expect(slowOverride.routeRefusal).toBe("total_latency_exceeded_40ms");
    expect(
      session.updateRouteProfile({
        sinkLabel: "Bluetooth Headset",
        transportKind: "bluetooth_a2dp",
        outputLatencyOverrideMs: 20,
      }).isBluetoothA2dp,
    ).toBe(true);
    expect(session.updateRouteProfile({ outputLatencyOverrideMs: null }).isBluetoothA2dp).toBe(
      true,
    );

    // Control messages + SAB telemetry read + port telemetry and trust_fault callbacks
    session.setMode("rsa_baroreflex");
    session.configureSspeSlot({
      slotIdx: 0,
      sampleRateHz: 256,
      centerHz: 0.85,
      dampingA: 0.996,
      processNoiseVar: 0.5,
      observationNoiseVar: 25,
      initialCov: 100,
    });
    session.setMaxPhaseVarianceRad2(0.25);
    session.disableSspeSlot(0);
    session.unplugSlot(1);
    session.loadCompiledProgram("");
    session.loadCompiledProgram('{"schema":"test"}');
    session.resetTrust();
    session2.resetTrust(); // MessagePort reset_trust branch

    const telSab = harness.getLastOptions();
    expect(telSab).toBeDefined();
    harness.ports[0]!.onmessage?.({ data: null });
    harness.ports[0]!.onmessage?.({ data: { type: "other" } });
    harness.ports[0]!.onmessage?.({
      data: { type: "trust_fault", reason: "ring_overflow", droppedSlots: 2, totalDroppedSlots: 5 },
    });
    harness.ports[0]!.onmessage?.({
      data: { type: "trust_fault", reason: "ring_overflow" },
    });
    harness.ports[2]!.onmessage?.({
      data: { type: "trust_fault", reason: "ring_overflow", droppedSlots: 1, totalDroppedSlots: 1 },
    });
    expect(receivedFaults).toEqual([
      { reason: "ring_overflow", droppedSlots: 2, totalDroppedSlots: 5 },
      { reason: "ring_overflow", droppedSlots: 1, totalDroppedSlots: 1 },
    ]);
    harness.ports[0]!.onmessage?.({
      data: { type: "mode_refused", mode: "theta_gamma_pac", reason: "missing_oscillator_role" },
    });
    harness.ports[0]!.onmessage?.({
      data: { type: "mode_refused", mode: 2, reason: "missing_oscillator_role" },
    });
    harness.ports[0]!.onmessage?.({
      data: { type: "mode_refused", mode: 0, reason: "missing_oscillator_role" },
    });
    harness.ports[0]!.onmessage?.({
      data: { type: "mode_refused", mode: 99, reason: "missing_oscillator_role" },
    });
    harness.ports[2]!.onmessage?.({
      data: { type: "mode_refused", mode: 1, reason: "missing_oscillator_role" },
    });
    expect(receivedModeRefusals.map((r) => [r.mode, r.reason])).toEqual([
      ["theta_gamma_pac", "missing_oscillator_role"],
      ["rsa_baroreflex", "missing_oscillator_role"],
      ["sws_plas", "missing_oscillator_role"],
      ["unknown", "missing_oscillator_role"],
    ]);
    expect(receivedModeRefusals[0]!.message).toMatch(/rhythm node role/);
    harness.ports[0]!.onmessage?.({
      data: { type: "telemetry", values: [2, 0, 1, 0, 1, 1, 0.9, 0.1, 0.7, 10, 2.5, 0, 0.8, 0.1, 256, 2] },
    });
    // Also exercise port telemetry when options.onTelemetry was omitted (session2 = ports[2])
    harness.ports[2]!.onmessage?.({
      data: { type: "telemetry", values: [0, 0, 1, 0, 0, 0, 1, 0, 0.5, 8, 2.6, 1, 0.5, 0.85, 128, 1] },
    });
    expect(session2.readTelemetry()?.renderedFrames).toBe(128);
    expect(receivedTelemetry).toEqual([256]);
    expect(session.readTelemetry()?.renderedFrames).toBe(256);
    harness.ports[0]!.onmessage?.({ data: { type: "stopped", frame: 128 } });
    expect(stopped).toEqual(["stopped"]);

    expect(harness.sentMessages.length).toBeGreaterThan(0);

    await session.dispose();
    await session.dispose(); // idempotent
    // Post-dispose calls are no-ops
    session.setMode("sws_plas");
    session.configureSspeSlot({ slotIdx: 0, sampleRateHz: 256, centerHz: 0.85 });
    session.disableSspeSlot(0);
    session.setMaxPhaseVarianceRad2(0.25);
    session.ingestSamples({ slotIdx: 0, samples: [1], sampleRateHz: 250 });
    session.unplugSlot(0);
    session.loadCompiledProgram('{"a":1}');
    session.resetTrust();
    session.updateRouteProfile({ sinkLabel: "ignored" });

    await session2.dispose();
    expect(ctx.closed()).toBe(false); // injected context is not closed by session
  });

  it("cleans up owned AudioContext on missing AudioWorklet or failed module registration", async () => {
    const harness = makeFakeWorkletCtor();
    await expect(startClosedLoopWorkletSession()).rejects.toThrow(
      /AudioWorkletNode is not available/,
    );
    vi.stubGlobal("AudioWorkletNode", harness.Ctor);
    await expect(startClosedLoopWorkletSession()).rejects.toThrow(/Web Audio API/);

    const ownedNoWorklet = makeFakeContext({ withWorklet: false });
    vi.stubGlobal("AudioContext", function () {
      return ownedNoWorklet;
    });
    await expect(startClosedLoopWorkletSession({ wasmModule: realWasmModule })).rejects.toThrow(
      /AudioWorklet is not supported/,
    );
    expect(ownedNoWorklet.closed()).toBe(true);

    const ownedFailMod = makeFakeContext({ failAddModule: true });
    vi.stubGlobal("webkitAudioContext", function () {
      return ownedFailMod;
    });
    vi.stubGlobal("AudioContext", undefined);
    await expect(startClosedLoopWorkletSession({ wasmModule: realWasmModule })).rejects.toThrow(
      /module load failed/,
    );
    expect(ownedFailMod.closed()).toBe(true);

    const ownedOk = makeFakeContext({ withRamps: false });
    vi.stubGlobal("AudioContext", function () {
      return ownedOk;
    });

    // Injected context without worklet or failing addModule does not close caller-owned context
    const injectedNoWorklet = makeFakeContext({ withWorklet: false });
    await expect(
      startClosedLoopWorkletSession({
        wasmModule: realWasmModule,
        context: injectedNoWorklet,
        WorkletNodeCtor: harness.Ctor,
      }),
    ).rejects.toThrow(/AudioWorklet is not supported/);
    expect(injectedNoWorklet.closed()).toBe(false);

    const injectedFailMod = makeFakeContext({ failAddModule: true });
    await expect(
      startClosedLoopWorkletSession({
        wasmModule: realWasmModule,
        context: injectedFailMod,
        WorkletNodeCtor: makeFakeWorkletCtor().Ctor,
      }),
    ).rejects.toThrow(/module load failed/);
    expect(injectedFailMod.closed()).toBe(false);

    // Owned context that is already closed skips redundant close() calls
    const ownedAlreadyClosed = makeFakeContext({ state: "closed", withWorklet: false });
    vi.stubGlobal("AudioContext", function () {
      return ownedAlreadyClosed;
    });
    vi.stubGlobal("AudioWorkletNode", makeFakeWorkletCtor().Ctor);
    await expect(startClosedLoopWorkletSession({ wasmModule: realWasmModule })).rejects.toThrow(
      /AudioWorklet is not supported/,
    );

    const ownedClosedFailMod = makeFakeContext({ state: "closed", failAddModule: true });
    vi.stubGlobal("AudioContext", function () {
      return ownedClosedFailMod;
    });
    await expect(startClosedLoopWorkletSession({ wasmModule: realWasmModule })).rejects.toThrow(
      /module load failed/,
    );

    vi.stubGlobal("AudioWorkletNode", harness.Ctor);
    vi.stubGlobal("AudioContext", function () {
      return ownedOk;
    });
    const ownedSession = await startClosedLoopWorkletSession({ wasmModule: realWasmModule });
    const opts = harness.getLastOptions()!;
    const telSab = opts.telemetrySab as SharedArrayBuffer;
    const seq = new Int32Array(telSab, 0, 2);
    const vals = new Float64Array(telSab, 8, 16);
    vals[14] = 128;
    Atomics.store(seq, 0, 2);
    expect(ownedSession.readTelemetry()?.renderedFrames).toBe(128);
    await ownedSession.dispose();
    expect(ownedOk.closed()).toBe(true);

    // Owned context closed externally prior to dispose(), loading WASM via fetcher fallback
    const ownedPreClosed = makeFakeContext({ withRamps: false });
    vi.stubGlobal("AudioContext", function () {
      return ownedPreClosed;
    });
    const rawBuf = wasmBytes.buffer.slice(
      wasmBytes.byteOffset,
      wasmBytes.byteOffset + wasmBytes.byteLength,
    );
    const preClosedSession = await startClosedLoopWorkletSession({
      fetcher: async () => ({
        ok: true,
        status: 200,
        arrayBuffer: async () => rawBuf,
      }),
    });
    ownedPreClosed.state = "closed";
    await preClosedSession.dispose();

    // Failing WASM fetch inside startClosedLoopWorkletSession closes the owned AudioContext
    const ownedFailWasm = makeFakeContext({ withRamps: false });
    vi.stubGlobal("AudioContext", function () {
      return ownedFailWasm;
    });
    await expect(
      startClosedLoopWorkletSession({
        fetcher: async () => ({
          ok: false,
          status: 502,
          arrayBuffer: async () => new ArrayBuffer(0),
        }),
      }),
    ).rejects.toThrow(/HTTP 502/);
    expect(ownedFailWasm.closed()).toBe(true);
  });

  it("maps delta/theta/rr/respiration channels onto slots 0..3 and taps a read-only analyser when supported", async () => {
    expect(inferWorkletSlotForMeasure("eeg.slow_wave", "uV")).toBe(0);
    expect(inferWorkletSlotForMeasure("eeg.theta", "uV")).toBe(1);
    expect(inferWorkletSlotForMeasure("cardiac.rr_interval", "ms")).toBe(2);
    expect(inferWorkletSlotForMeasure("respiration.belt", "au")).toBe(3);
    expect(
      inferWorkletSlotsForFrame({
        schema: "fluctara.frame.v1",
        frame_type: "signal",
        frame_id: "f-slots",
        stream_id: "serial.biosignal",
        source: { source_id: "s1", source_kind: "webserial", simulated: false },
        time: {
          schema: "fluctara.scientific-time.v1",
          role: "host_receive",
          origin: "host_observed",
          domain_id: "browser",
          epoch_id: "e1",
          ticks: 0,
          sequence: 1,
          uncertainty_ns: 0,
        },
        privacy_class: "health",
        authorization_refs: [],
        quality: [],
        calibration_refs: [],
        transformation_refs: [],
        sampling_rate: { numerator_hz: 250, denominator: 1 },
        sample_count: 1,
        layout: "sample_major",
        channels: [
          { index: 0, channel_id: "a", measure_id: "respiration.phase", unit_ucum: "rad" },
          { index: 1, channel_id: "b", measure_id: "cardiac.ibi", unit_ucum: "ms" },
          { index: 2, channel_id: "c", measure_id: "eeg.delta", unit_ucum: "uV" },
          { index: 3, channel_id: "d", measure_id: "eeg.gamma", unit_ucum: "uV" },
        ],
        samples: { encoding: "float64", values: [1, 800, 10, 5] },
        missing: [],
      }),
    ).toEqual([0, 1, 2, 3]);
  });

  it("gives motion, ECG and PPG channels no worklet slot, so a chest-strap ECG frame claims none", () => {
    expect(inferWorkletSlotForMeasure("cardiac.ecg", "uV")).toBeNull();
    expect(inferWorkletSlotForMeasure("motion.acc_x", "m/s2")).toBeNull();
    expect(inferWorkletSlotForMeasure("optical.ppg", "au")).toBeNull();
    const frame = (channels: Array<{ measure_id: string; unit_ucum: string }>) => ({
      schema: "fluctara.frame.v1" as const,
      frame_type: "signal" as const,
      frame_id: "f-h10",
      stream_id: "ble.polar_h10",
      source: { source_id: "h10", source_kind: "webbluetooth", simulated: false },
      time: {
        schema: "fluctara.scientific-time.v1" as const,
        role: "host_receive" as const,
        origin: "host_observed" as const,
        domain_id: "browser",
        epoch_id: "e1",
        ticks: 0,
        sequence: 1,
        uncertainty_ns: 0,
      },
      privacy_class: "health" as const,
      authorization_refs: [],
      quality: [],
      calibration_refs: [],
      transformation_refs: [],
      sampling_rate: { numerator_hz: 130, denominator: 1 },
      sample_count: 1,
      layout: "sample_major" as const,
      channels: channels.map((c, index) => ({ index, channel_id: `c${index}`, ...c })),
      samples: { encoding: "float64" as const, values: channels.map(() => 1) },
      missing: [],
    });
    expect(inferWorkletSlotsForFrame(frame([{ measure_id: "cardiac.ecg", unit_ucum: "uV" }]))).toEqual([]);
    expect(
      inferWorkletSlotsForFrame(
        frame([
          { measure_id: "motion.acc_z", unit_ucum: "m/s2" },
          { measure_id: "cardiac.rr_interval", unit_ucum: "ms" },
        ]),
      ),
    ).toEqual([2]);
    // A frame with no channels, or with no samples, occupies no slot.
    expect(inferWorkletSlotsForFrame(frame([]))).toEqual([]);
    expect(
      inferWorkletSlotsForFrame({ ...frame([{ measure_id: "cardiac.rr_interval", unit_ucum: "ms" }]), sample_count: 0 }),
    ).toEqual([]);
  });

  it("taps a read-only analyser where the context offers one and lends the live output clock until disposal", async () => {
    const harness = makeFakeWorkletCtor();
    const plain = await startClosedLoopWorkletSession({
      wasmModule: realWasmModule,
      context: makeFakeContext(),
      WorkletNodeCtor: harness.Ctor,
    });
    expect(plain.analyser).toBeNull();
    await plain.dispose();

    const analyser = { fftSize: 0, smoothingTimeConstant: 0, connect: vi.fn(), disconnect: vi.fn() };
    const ctx = Object.assign(makeFakeContext(), {
      createAnalyser: () => analyser as unknown as AnalyserNode,
    });
    const session = await startClosedLoopWorkletSession({
      wasmModule: realWasmModule,
      context: ctx,
      WorkletNodeCtor: harness.Ctor,
    });
    expect(session.analyser).toBe(analyser);
    expect(analyser.fftSize).toBe(2048);
    expect(analyser.smoothingTimeConstant).toBe(0.6);
    expect(session.readAudioClock?.()).toMatchObject({ playing: true, contextTimeS: 1.5, outputLatencyS: 0.004 });
    await session.dispose();
    expect(session.readAudioClock?.()).toBeNull();
  });
});

class SecurityErrorMock extends Error {
  constructor() {
    super("SharedArrayBuffer disabled");
  }
}

describe("loopbackCalibration wiring in startClosedLoopWorkletSession", () => {
  it("admits unmeasured context when passed a qualified loopbackCalibration and updates via updateRouteProfile", async () => {
    const loopback = sessionLoopback();

    const baseCtx = makeFakeContext({ baseLatency: 0, outputLatency: 0 });
    let boundSink = "";
    const ctx: WorkletAudioContextLike = {
      ...baseCtx,
      get sinkId() {
        return boundSink;
      },
      setSinkId: async (id: string) => {
        boundSink = id;
      },
    };
    const posted: unknown[] = [];
    class FakeWorkletNode {
      port = { postMessage: (msg: unknown) => { posted.push(msg); }, onmessage: null };
      connect() {}
      disconnect() {}
    }
    const session = await startClosedLoopWorkletSession({
      context: ctx,
      WorkletNodeCtor: FakeWorkletNode as unknown as AudioWorkletNodeConstructorLike,
      wasmModule: realWasmModule,
      sinkId: "usb-dac-wired-1",
      sinkLabel: "Wired Studio Headphones",
      loopbackCalibration: loopback,
      disableSharedRing: true,
    });
    expect(session.routeAssessment().tier1Admissible).toBe(true);
    const afterClear = session.updateRouteProfile({ loopbackCalibration: null });
    expect(afterClear.tier1Admissible).toBe(false);
    expect(session.updateRouteProfile({ loopbackCalibration: loopback }).tier1Admissible).toBe(true);
    vi.setSystemTime(Date.parse(loopback.timing_report.expires_at));
    expect(session.updateRouteProfile({}).tier1Admissible).toBe(false);
    expect(afterClear.routeRefusal).toBe("route_latency_unmeasured");
    await session.dispose();
  });
});

describe("telemetry stays off the audio thread when the shared seqlock carries it", () => {
  /** Publish one telemetry snapshot through the seqlock the way the worklet does. */
  function publish(telemetrySab: SharedArrayBuffer, renderedFrames: number): void {
    const seq = new Int32Array(telemetrySab, 0, 2);
    const values = new Float64Array(telemetrySab, 8, 16);
    const odd = (Atomics.load(seq, 0) + 1) | 1;
    Atomics.store(seq, 0, odd);
    values[14] = renderedFrames;
    Atomics.store(seq, 0, odd + 1);
  }

  it("posts port telemetry only without a SharedArrayBuffer", async () => {
    const harness = makeFakeWorkletCtor();
    const shared = await startClosedLoopWorkletSession({
      wasmModule: realWasmModule,
      context: makeFakeContext({ withRamps: false }),
      WorkletNodeCtor: harness.Ctor,
    });
    expect(harness.getLastOptions()?.postPortTelemetry).toBe(false);
    await shared.dispose();
    const fallback = await startClosedLoopWorkletSession({
      wasmModule: realWasmModule,
      context: makeFakeContext({ withRamps: false }),
      WorkletNodeCtor: harness.Ctor,
      disableSharedRing: true,
    });
    expect(harness.getLastOptions()?.postPortTelemetry).toBe(true);
    await fallback.dispose();
  });

  it("feeds onTelemetry from a main-thread poll of the seqlock, once per new snapshot", async () => {
    vi.useFakeTimers();
    try {
      const harness = makeFakeWorkletCtor();
      const seen: number[] = [];
      const session = await startClosedLoopWorkletSession({
        wasmModule: realWasmModule,
        context: makeFakeContext({ withRamps: false }),
        WorkletNodeCtor: harness.Ctor,
        onTelemetry: (telemetry) => seen.push(telemetry.renderedFrames),
      });
      const telemetrySab = harness.getLastOptions()?.telemetrySab as SharedArrayBuffer;

      vi.advanceTimersByTime(CLOSEDLOOP_TELEMETRY_POLL_MS);
      expect(seen).toEqual([]); // nothing published yet
      publish(telemetrySab, 2304);
      vi.advanceTimersByTime(CLOSEDLOOP_TELEMETRY_POLL_MS);
      vi.advanceTimersByTime(CLOSEDLOOP_TELEMETRY_POLL_MS);
      expect(seen).toEqual([2304]); // the same snapshot is not delivered twice
      publish(telemetrySab, 4608);
      vi.advanceTimersByTime(CLOSEDLOOP_TELEMETRY_POLL_MS);
      expect(seen).toEqual([2304, 4608]);
      expect(session.readTelemetry()?.renderedFrames).toBe(4608);

      const disposing = session.dispose();
      await vi.runAllTimersAsync();
      await disposing;
      publish(telemetrySab, 6912);
      vi.advanceTimersByTime(4 * CLOSEDLOOP_TELEMETRY_POLL_MS);
      expect(seen).toEqual([2304, 4608]); // the poll stops with the session
    } finally {
      vi.useRealTimers();
    }
  });

  it("propagates explicit numeric calibratedLoopbackMs on an unmeasured Safari/Firefox AudioContext", async () => {
    const harness = makeFakeWorkletCtor();
    const unmeasuredCtx = makeFakeContext({
      baseLatency: undefined,
      outputLatency: undefined,
      withRamps: false,
    });
    const session = await startClosedLoopWorkletSession({
      wasmModule: realWasmModule,
      context: unmeasuredCtx,
      WorkletNodeCtor: harness.Ctor,
      calibratedLoopbackMs: 19.5,
      disableSharedRing: true,
    });
    const assessed = session.routeAssessment();
    expect(assessed.latencyMeasured).toBe(true);
    expect(assessed.outputLatencyMs).toBe(19.5);
    expect(assessed.totalLatencyMs).toBe(23.5);
    expect(assessed.tier1Admissible).toBe(true);
    expect(harness.getLastOptions()?.outputLatencyMs).toBe(19.5);
    expect(harness.getLastOptions()?.latencyMeasured).toBe(true);
    await session.dispose();
  });

  it("posts safety commands while active, ignores them after dispose, and dispatches safety_decision, safety_fault, and stopped port events", async () => {
    const harness = makeFakeWorkletCtor();
    const onSafety = vi.fn();
    const onStopped = vi.fn();
    const session = await startClosedLoopWorkletSession({
      wasmModule: realWasmModule,
      context: makeFakeContext({ withRamps: false }),
      WorkletNodeCtor: harness.Ctor,
      disableSharedRing: true,
      onSafety,
      onStopped,
    });

    const obs = {
      nowMs: 120,
      hrBpm: 72,
      rmssdMs: 45,
      rmssdBaselineMs: 50,
      eegPeakUv: 18,
      signalQuality: 0.95,
      hrMinBpm: 42,
      hrMaxBpm: 115,
    };
    session.evaluateSafety(obs);
    session.manualSafetyStop(240);
    session.confirmSafetyResume(true, 3500);
    session.eraseSafetyFlight();

    expect(harness.sentMessages).toContainEqual({ type: "evaluate_safety", ...obs });
    expect(harness.sentMessages).toContainEqual({ type: "manual_safety_stop", nowMs: 240 });
    expect(harness.sentMessages).toContainEqual({
      type: "confirm_safety_resume",
      confirmed: true,
      nowMs: 3500,
    });
    expect(harness.sentMessages).toContainEqual({ type: "erase_safety_flight" });

    const port = harness.ports.at(-1)!;
    const flightEntry = {
      tsMs: 240,
      state: 1,
      reason: 6,
      optical: 0,
      audio: 0.5,
      haptic: 0.5,
      prevHash: "00".repeat(32),
      entryHash: "ab".repeat(32),
    };
    port.onmessage?.({
      data: {
        type: "safety_decision",
        optical: 0,
        audio: 0.5,
        haptic: 0.5,
        state: "grounding_ramp",
        resumed: false,
        flightEntry,
      },
    } as MessageEvent);
    expect(onSafety).toHaveBeenLastCalledWith({
      optical: 0,
      audio: 0.5,
      haptic: 0.5,
      state: "grounding_ramp",
      resumed: false,
      flightEntry,
    });

    port.onmessage?.({
      data: {
        type: "safety_decision",
        optical: 0,
        audio: 0,
        haptic: 0,
        state: "latched_idle",
        resumed: false,
      },
    } as MessageEvent);
    expect(onSafety).toHaveBeenLastCalledWith({
      optical: 0,
      audio: 0,
      haptic: 0,
      state: "latched_idle",
      resumed: false,
      flightEntry: null,
    });

    port.onmessage?.({
      data: {
        type: "safety_decision",
        optical: 1,
        audio: 1,
        haptic: 1,
        state: "monitoring",
        resumed: true,
      },
    } as MessageEvent);
    expect(onSafety).toHaveBeenLastCalledWith({
      optical: 1,
      audio: 1,
      haptic: 1,
      state: "monitoring",
      resumed: true,
      flightEntry: null,
    });

    port.onmessage?.({
      data: {
        type: "safety_fault",
        optical: 0,
        audio: 0,
        haptic: 0,
        state: "latched_idle",
        call: "manual_stop",
      },
    } as MessageEvent);
    expect(onSafety).toHaveBeenLastCalledWith({
      optical: 0,
      audio: 0,
      haptic: 0,
      state: "latched_idle",
      resumed: false,
      flightEntry: null,
      faultCall: "manual_stop",
    });

    port.onmessage?.({
      data: {
        type: "safety_fault",
        optical: 0,
        audio: 0,
        haptic: 0,
        state: "unexpected",
        call: "",
      },
    } as MessageEvent);
    expect(onSafety).toHaveBeenLastCalledWith({
      optical: 0,
      audio: 0,
      haptic: 0,
      state: "monitoring",
      resumed: false,
      flightEntry: null,
    });

    port.onmessage?.({ data: { type: "stopped" } } as MessageEvent);
    expect(onStopped).toHaveBeenCalledTimes(1);

    await session.dispose();
    const countAfterDispose = harness.sentMessages.length;
    session.evaluateSafety(obs);
    session.manualSafetyStop(4000);
    session.confirmSafetyResume(true, 4100);
    session.eraseSafetyFlight();
    expect(harness.sentMessages.length).toBe(countAfterDispose);
  });

  it("handles sinkchange, devicechange unplug/refusal, sink bind failure, and discrete multichannel tap lifecycle", async () => {
    const harness = makeFakeWorkletCtor();
    const ctxListeners = new Map<string, () => void>();
    const devListeners = new Map<string, () => void>();
    let sinkIdValue = "usb-dac-1";
    let failSetSink = false;
    let listedDevices: Array<{ kind: string; deviceId: string; label: string }> = [
      { kind: "audiooutput", deviceId: "usb-dac-1", label: "USB DAC" },
    ];
    let failEnumerate = false;

    const baseCtx = makeFakeContext({ withRamps: false, maxChannelCount: 4 });
    const ctx: WorkletAudioContextLike = {
      ...baseCtx,
      get sinkId() {
        return sinkIdValue;
      },
      setSinkId: async (id: string) => {
        if (failSetSink) throw new Error("sink rejected");
        sinkIdValue = id;
      },
      addEventListener: (type: string, fn: () => void) => {
        ctxListeners.set(type, fn);
      },
      removeEventListener: (type: string) => {
        ctxListeners.delete(type);
      },
    };
    const origMedia = navigator.mediaDevices;
    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: {
        enumerateDevices: vi.fn(async () => {
          if (failEnumerate) throw new Error("permission denied");
          return listedDevices;
        }),
        addEventListener: (type: string, fn: () => void) => devListeners.set(type, fn),
        removeEventListener: (type: string) => devListeners.delete(type),
      },
    });

    const reassessments: number[] = [];
    try {
      const session = await startClosedLoopWorkletSession({
        wasmModule: realWasmModule,
        context: ctx,
        WorkletNodeCtor: harness.Ctor,
        sinkId: "usb-dac-1",
        sinkLabel: "USB DAC",
        disableSharedRing: true,
        onRouteAssessmentChange: () => reassessments.push(1),
      });

      // Exercise multichannelHost tap creation, reuse, stereo disconnect/reconnect, and tap cleanup.
      expect(session.multichannelHost).not.toBeNull();
      const route = {
        version: "fluctara.multichannel-route.v1" as const,
        totalChannels: 4,
        headphoneChannels: [0, 1] as const,
        tactileChannels: [2, 3] as const,
        pan: 0,
      };
      expect(session.multichannelHost!.setDiscreteMultichannelRoute(route)).not.toBeNull();
      expect(session.multichannelHost!.setDiscreteMultichannelRoute(route)).not.toBeNull();
      expect(session.multichannelHost!.setDiscreteMultichannelRoute(null)).toBeNull();

      // sinkchange with a new concrete sink and then default sink
      sinkIdValue = "usb-dac-2";
      ctxListeners.get("sinkchange")?.();
      sinkIdValue = "default";
      ctxListeners.get("sinkchange")?.();

      // Re-bind concrete sink, then test devicechange (still present -> unplugged -> enumerate error)
      session.updateRouteProfile({ sinkId: "usb-dac-1" });
      await Promise.resolve();
      await Promise.resolve();

      devListeners.get("devicechange")?.();
      await Promise.resolve();
      await Promise.resolve();

      listedDevices = [];
      devListeners.get("devicechange")?.();
      await Promise.resolve();
      await Promise.resolve();

      // Re-bind and fail setSinkId -> clears activeSinkId and reassesses
      failSetSink = true;
      session.updateRouteProfile({ sinkId: "usb-dac-9" });
      await Promise.resolve();
      await Promise.resolve();
      failSetSink = false;

      // Re-bind and fail enumerateDevices on devicechange -> clears activeSinkId and reassesses
      session.updateRouteProfile({ sinkId: "usb-dac-1" });
      await Promise.resolve();
      await Promise.resolve();
      failEnumerate = true;
      devListeners.get("devicechange")?.();
      await Promise.resolve();
      await Promise.resolve();

      expect(reassessments.length).toBeGreaterThanOrEqual(4);
      await session.dispose();
    } finally {
      Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: origMedia });
    }
  });
});
