// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Closed-loop worklet session and device lifecycle tests

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  CLOSEDLOOP_TELEMETRY_POLL_MS,
  CLOSEDLOOP_WASM_ASSET_PATH,
  CLOSEDLOOP_WORKLET_MODULE_PATH,
  CLOSEDLOOP_WORKLET_PROCESSOR_NAME,
  clearCachedClosedLoopWasmModule,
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

  it("keeps an unmeasured route closed when the host cannot bind the requested sink", async () => {
    vi.stubGlobal("navigator", undefined);
    const session = await startClosedLoopWorkletSession({
      wasmModule: realWasmModule,
      context: makeFakeContext({ baseLatency: 0, outputLatency: 0, withRamps: false }),
      WorkletNodeCtor: makeFakeWorkletCtor().Ctor,
      sinkId: "unavailable",
      calibratedLoopbackMs: 14,
    });
    try {
      expect(session.routeAssessment().routeRefusal).toBe("route_latency_unmeasured");
      expect(session.updateRouteProfile({ sinkId: "default" }).tier1Admissible).toBe(false);
    } finally {
      await session.dispose();
    }
  });

  it("revokes an inherited sink on enumeration failure and ignores pending work after disposal", async () => {
    const changes = vi.fn();
    const devices = new EventTarget();
    const enumerateDevices = vi.fn(async (): Promise<MediaDeviceInfo[]> => {
      throw new Error("permission denied");
    });
    vi.stubGlobal("navigator", { mediaDevices: Object.assign(devices, { enumerateDevices }) });
    const listeners = new Map<string, () => void>();
    const context = {
      ...makeFakeContext({ baseLatency: 0, outputLatency: 0, withRamps: false }),
      sinkId: "usb-dac-wired-1",
      setSinkId: async () => { throw new Error("sink unavailable"); },
      addEventListener: (name: string, fn: () => void) => listeners.set(name, fn),
      removeEventListener: (name: string) => listeners.delete(name),
    };
    const session = await startClosedLoopWorkletSession({
      wasmModule: realWasmModule,
      context,
      WorkletNodeCtor: makeFakeWorkletCtor().Ctor,
      loopbackCalibration: sessionLoopback(),
      sinkLabel: "Wired Studio Headphones",
      onRouteAssessmentChange: changes,
    });
    const sinkChanged = listeners.get("sinkchange")!;
    expect(session.routeAssessment().tier1Admissible).toBe(true);
    sinkChanged();
    expect(session.routeAssessment().tier1Admissible).toBe(true);
    devices.dispatchEvent(new Event("devicechange"));
    await vi.waitFor(() => expect(session.routeAssessment().tier1Admissible).toBe(false));
    devices.dispatchEvent(new Event("devicechange"));
    expect(enumerateDevices).toHaveBeenCalledTimes(1);

    sinkChanged();
    enumerateDevices.mockResolvedValueOnce([]);
    devices.dispatchEvent(new Event("devicechange"));
    devices.dispatchEvent(new Event("devicechange"));
    session.updateRouteProfile({ sinkId: "missing" });
    const count = changes.mock.calls.length;
    await session.dispose();
    sinkChanged();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(changes).toHaveBeenCalledTimes(count);
    expect(listeners.size).toBe(0);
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

describe("loopbackCalibration wiring in startClosedLoopWorkletSession", () => {
  it("requires fresh numeric calibration after changing or losing the output sink", async () => {
    const harness = makeFakeWorkletCtor();
    const events = new EventTarget();
    const devices = new EventTarget();
    vi.stubGlobal("navigator", { mediaDevices: Object.assign(devices, { enumerateDevices: async () => [] }) });
    let sinkId = "first";
    const session = await startClosedLoopWorkletSession({
      context: {
        ...makeFakeContext({ outputLatency: 0 }),
        get sinkId() { return sinkId; },
        setSinkId: async (id: string) => { sinkId = id; },
        addEventListener: events.addEventListener.bind(events),
        removeEventListener: events.removeEventListener.bind(events),
      },
      WorkletNodeCtor: harness.Ctor,
      wasmModule: realWasmModule,
      calibratedLoopbackMs: 14,
      outputLatencyOverrideMs: 12,
    });
    try {
      expect(session.routeAssessment().tier1Admissible).toBe(true);
      sinkId = "second";
      events.dispatchEvent(new Event("sinkchange"));
      expect(session.routeAssessment().routeRefusal).toBe("route_latency_unmeasured");
      expect(harness.sentMessages.at(-1)).toMatchObject({ type: "route", latencyMeasured: false });
      sinkId = "first";
      events.dispatchEvent(new Event("sinkchange"));
      expect(session.routeAssessment().tier1Admissible).toBe(false);
      expect(session.updateRouteProfile({ calibratedLoopbackMs: 15 }).tier1Admissible).toBe(true);
      expect(session.updateRouteProfile({ sinkId: "third" }).tier1Admissible).toBe(false);
      expect(session.updateRouteProfile({ calibratedLoopbackMs: 16 }).tier1Admissible).toBe(false);
      await vi.waitFor(() => expect(harness.sentMessages.filter(
        (message) => (message as { type: string }).type === "route",
      )).toHaveLength(6));
      expect(session.updateRouteProfile({ calibratedLoopbackMs: 16 }).tier1Admissible).toBe(true);
      devices.dispatchEvent(new Event("devicechange"));
      await vi.waitFor(() => expect(session.routeAssessment().tier1Admissible).toBe(false));
    } finally {
      await session.dispose();
    }
  });

  it("keeps measured latency on startup and reassessment despite a lower override and loopback", async () => {
    const harness = makeFakeWorkletCtor();
    const session = await startClosedLoopWorkletSession({
      context: makeFakeContext({ baseLatency: 0.004, outputLatency: 0.076 }),
      WorkletNodeCtor: harness.Ctor,
      wasmModule: realWasmModule,
      calibratedLoopbackMs: 14,
      outputLatencyOverrideMs: 12,
    });
    try {
      const measured = 80 + (128 / 48000) * 1000;
      expect(session.routeAssessment()).toMatchObject({
        outputLatencyMs: expect.closeTo(measured),
        totalLatencyMs: expect.closeTo(measured + 4),
        routeRefusal: "total_latency_exceeded_40ms",
        tier1Admissible: false,
      });
      expect(harness.getLastOptions()?.outputLatencyMs).toBeCloseTo(measured);
      expect(session.updateRouteProfile({ outputLatencyOverrideMs: 95 }).outputLatencyMs).toBe(95);
      const lowered = session.updateRouteProfile({ outputLatencyOverrideMs: 0 });
      expect(lowered.tier1Admissible).toBe(false);
      expect(harness.sentMessages.at(-1)).toMatchObject({
        type: "route",
        outputLatencyMs: expect.closeTo(measured),
        latencyMeasured: true,
      });
      expect(session.updateRouteProfile({ transportKind: "bluetooth_a2dp" }).routeRefusal)
        .toBe("bluetooth_a2dp_refused");
    } finally {
      await session.dispose();
    }
  });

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
      const host = session.multichannelHost!;
      expect(host.setDiscreteMultichannelRoute(route)).not.toBeNull();
      ctx.state = "closed";
      const connections = baseCtx.events.filter((event) => event.startsWith("connect:")).length;
      expect(host.setDiscreteMultichannelRoute(null)).toBeNull();
      expect(baseCtx.events.filter((event) => event.startsWith("connect:"))).toHaveLength(connections);
      await session.dispose();
      expect(() => host.setDiscreteMultichannelRoute(route)).toThrow("Start audio playback");
    } finally {
      Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: origMedia });
    }
  });
});
