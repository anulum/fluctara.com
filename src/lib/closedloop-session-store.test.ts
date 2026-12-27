// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Persistent closed-loop session store, slot ownership, and chooser race tests

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { activeAudioSession, endEveryAudioSession } from "./audio-session-bus";
import type { BrowserSensorSession, SignalFrameV1 } from "./sensor-bus";
import { useActiveSharedAudioSource } from "./shared-audio-player";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";

const mockAnalyser = {
  fftSize: 2048,
  frequencyBinCount: 1024,
  context: { sampleRate: 48_000, currentTime: 1.5, outputLatency: 0.01 },
  connect: vi.fn(),
  disconnect: vi.fn(),
  getFloatFrequencyData: vi.fn(),
  getFloatTimeDomainData: vi.fn(),
} as unknown as AnalyserNode;

const workletSpies = vi.hoisted(() => ({
  lastOptions: null as Record<string, unknown> | null,
  multichannelHost: null as unknown,
  startGate: null as Promise<void> | null,
  failure: null as unknown,
  setMode: vi.fn(),
  updateRouteProfile: vi.fn(),
  ingestSamples: vi.fn(),
  ingestSignalFrame: vi.fn(() => []),
  evaluateSafety: vi.fn(),
  manualSafetyStop: vi.fn(),
  confirmSafetyResume: vi.fn(),
  eraseSafetyFlight: vi.fn(),
  unplugSlot: vi.fn(),
  resetTrust: vi.fn(),
  dispose: vi.fn().mockResolvedValue(undefined),
  startedCount: 0,
  clockless: false,
}));

const sensorMocks = vi.hoisted(() => ({
  bleImpl: null as ((opts: unknown) => Promise<BrowserSensorSession>) | null,
  serialImpl: null as ((opts: unknown) => Promise<BrowserSensorSession>) | null,
}));

const toneSpies = vi.hoisted(() => ({
  created: 0,
  disposed: 0,
  setBeat: vi.fn(),
  multichannelHost: null as unknown,
  startImpl: null as (() => Promise<void>) | null,
  clockless: false,
}));

vi.mock("./entrainment-tone", () => ({
  createEntrainmentTone: () => {
    toneSpies.created += 1;
    let alive = true;
    return {
      analyser: mockAnalyser,
      multichannelHost: toneSpies.multichannelHost,
      start: vi.fn(() => (toneSpies.startImpl ? toneSpies.startImpl() : Promise.resolve())),
      setBeat: toneSpies.setBeat,
      readAudioClock: toneSpies.clockless ? undefined : () => ({
        contextTimeS: 0.5,
        outputContextTimeS: 0.5,
        outputPerformanceTimeMs: 500,
        outputLatencyS: 0.01,
        sampleRateHz: 48_000,
        playing: alive,
      }),
      dispose: () => {
        if (alive) {
          alive = false;
          toneSpies.disposed += 1;
        }
      },
    };
  },
}));

vi.mock("./closedloop-worklet-engine", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./closedloop-worklet-engine")>();
  return {
    ...actual,
    startClosedLoopWorkletSession: async (opts: Record<string, unknown>) => {
      workletSpies.startedCount += 1;
      workletSpies.lastOptions = opts;
      if (workletSpies.startGate) await workletSpies.startGate;
      if (workletSpies.failure !== null) throw workletSpies.failure;
      return {
        usesSharedArrayBuffer: true,
        multichannelHost: workletSpies.multichannelHost,
        analyser: mockAnalyser,
        readAudioClock: workletSpies.clockless ? undefined : () => ({
          contextTimeS: 1.5,
          outputContextTimeS: 1.5,
          outputPerformanceTimeMs: 1_500,
          outputLatencyS: 0.01,
          sampleRateHz: 48_000,
          playing: true,
        }),
        routeAssessment: () => ({
          outputLatencyMs: 10,
          totalLatencyMs: 14,
          latencyMeasured: true,
          isBluetoothA2dp: false,
          isMonoDestination: false,
          tier1Admissible: true,
          routeRefusal: "none" as const,
          refusalReason: null,
        }),
        setMode: workletSpies.setMode,
        updateRouteProfile: workletSpies.updateRouteProfile,
        ingestSamples: workletSpies.ingestSamples,
        ingestSignalFrame: workletSpies.ingestSignalFrame,
        evaluateSafety: workletSpies.evaluateSafety,
        manualSafetyStop: workletSpies.manualSafetyStop,
        confirmSafetyResume: workletSpies.confirmSafetyResume,
        eraseSafetyFlight: workletSpies.eraseSafetyFlight,
        configureSspeSlot: vi.fn(),
        disableSspeSlot: vi.fn(),
        setMaxPhaseVarianceRad2: vi.fn(),
        unplugSlot: workletSpies.unplugSlot,
        loadCompiledProgram: vi.fn(),
        resetTrust: workletSpies.resetTrust,
        readTelemetry: () => null,
        dispose: workletSpies.dispose,
      };
    },
  };
});

vi.mock("./sensor-bus", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./sensor-bus")>();
  return {
    ...actual,
    connectBleHeartRateSensor: (opts: unknown) => {
      if (!sensorMocks.bleImpl) throw new Error("bleImpl not configured");
      return sensorMocks.bleImpl(opts);
    },
    connectSerialNdjsonSensor: (opts: unknown) => {
      if (!sensorMocks.serialImpl) throw new Error("serialImpl not configured");
      return sensorMocks.serialImpl(opts);
    },
  };
});

import {
  confirmClosedLoopSafetyResume,
  eraseClosedLoopSafetyFlight,
  manualClosedLoopSafetyStop,
  pairClosedLoopBleSensor,
  pairClosedLoopSerialSensor,
  registerClosedLoopPageMount,
  resetClosedLoopStore,
  selectClosedLoopParadigm,
  setClosedLoopSafetyHrBounds,
  startClosedLoopSession,
  stopClosedLoopSession,
  unplugClosedLoopBleSensor,
  unplugClosedLoopSerialSensor,
  unregisterClosedLoopPageMount,
  useClosedLoopStore,
} from "./closedloop-session-store";
import { announceWithdrawal, onWithdrawal } from "./privacy-choice";
import { SAFETY_SUPERVISOR_RAMP_MS, currentSafetyHapticScale } from "./safety-actuator";

function makeFrame(channels: ReadonlyArray<{ id: string; measure: string; unit: string }>): SignalFrameV1 {
  return {
    schema: "fluctara.frame.v1",
    frame_type: "signal",
    frame_id: "frame-1",
    stream_id: "serial.biosignal",
    source: {
      source_id: "usb-serial-1",
      source_kind: "webserial",
      simulated: false,
    },
    time: {
      schema: "fluctara.scientific-time.v1",
      role: "host_receive",
      origin: "host_observed",
      domain_id: "browser",
      epoch_id: "e1",
      ticks: 1_000_000,
      sequence: 1,
      uncertainty_ns: 500_000,
    },
    privacy_class: "health",
    authorization_refs: [],
    quality: [],
    calibration_refs: [],
    transformation_refs: [],
    sampling_rate: { numerator_hz: 250, denominator: 1 },
    sample_count: 1,
    layout: "sample_major",
    channels: channels.map((c, index) => ({
      index,
      channel_id: c.id,
      measure_id: c.measure,
      unit_ucum: c.unit,
    })),
    samples: { encoding: "float64", values: channels.map(() => 1.0) },
    missing: [],
  };
}

/** Register a page inside a React update, because a mounted hook renders the change. */
function mountPage(): number {
  let token!: number;
  act(() => {
    token = registerClosedLoopPageMount();
  });
  return token;
}

describe("closedloop-session-store", () => {
  const createdSockets: string[] = [];

  beforeEach(() => {
    createdSockets.length = 0;
    workletSpies.setMode.mockReset();
    workletSpies.updateRouteProfile.mockReset();
    workletSpies.ingestSamples.mockReset();
    workletSpies.ingestSignalFrame.mockReset();
    workletSpies.evaluateSafety.mockReset();
    workletSpies.manualSafetyStop.mockReset();
    workletSpies.confirmSafetyResume.mockReset();
    workletSpies.eraseSafetyFlight.mockReset();
    workletSpies.unplugSlot.mockReset();
    workletSpies.resetTrust.mockReset();
    workletSpies.dispose.mockClear();
    workletSpies.startedCount = 0;
    workletSpies.lastOptions = null;
    workletSpies.multichannelHost = null;
    workletSpies.startGate = null;
    workletSpies.failure = null;
    workletSpies.clockless = false;
    toneSpies.clockless = false;
    toneSpies.created = 0;
    toneSpies.disposed = 0;
    toneSpies.setBeat.mockClear();
    toneSpies.multichannelHost = null;
    toneSpies.startImpl = null;
    sensorMocks.bleImpl = null;
    sensorMocks.serialImpl = null;

    vi.stubGlobal(
      "WebSocket",
      class TrackingWebSocket {
        static OPEN = 1;
        readyState = 0;
        constructor(url: string) {
          createdSockets.push(url);
        }
        send() {}
        close() {}
      },
    );
    vi.stubGlobal("navigator", {
      bluetooth: {},
      serial: {},
    });
    resetClosedLoopStore();
  });

  afterEach(() => {
    // Unmount first, so the reset does not update a mounted hook.
    cleanup();
    resetClosedLoopStore();
    vi.unstubAllGlobals();
  });

  it("runs local WASM with zero /ws/closedloop sockets, exposes live analyser across route unmount, and closes on Stop or logout", async () => {
    const mount = mountPage();
    act(() => selectClosedLoopParadigm("rsa_baroreflex"));

    const { result: sharedAudio } = renderHook(() => useActiveSharedAudioSource());
    const { result: storeView } = renderHook(() => useClosedLoopStore());

    await act(async () => {
      await startClosedLoopSession();
    });

    expect(createdSockets).toHaveLength(0);
    expect(storeView.current.running).toBe(true);
    expect(activeAudioSession()?.href).toBe("/closedloop");
    expect(activeAudioSession()?.view.title).toBe("Closed-loop · 0.1 Hz RSA");
    expect(sharedAudio.current).not.toBeNull();
    expect(sharedAudio.current?.slotId).toBe("closedloop-live");
    expect(sharedAudio.current?.analyser).toBe(mockAnalyser);

    // Navigating away from /closedloop (route unmount) MUST keep playback and analyser alive!
    act(() => {
      unregisterClosedLoopPageMount(mount);
    });
    expect(storeView.current.running).toBe(true);
    expect(workletSpies.dispose).not.toHaveBeenCalled();
    expect(sharedAudio.current?.analyser).toBe(mockAnalyser);
    expect(activeAudioSession()?.view.playing).toBe(true);

    // Sign-out (`endEveryAudioSession`) tears down everything cleanly
    act(() => {
      endEveryAudioSession();
    });
    expect(storeView.current.running).toBe(false);
    expect(workletSpies.dispose).toHaveBeenCalledTimes(1);
    expect(sharedAudio.current).toBeNull();
    expect(activeAudioSession()).toBeNull();
  });

  it("clears all four slots (0..3) on WebSerial unplug and protects shared slot 2 while BLE remains connected", async () => {
    const mount = mountPage();
    act(() => selectClosedLoopParadigm("rsa_baroreflex"));
    await act(() => startClosedLoopSession());

    let serialOnFrame: ((frame: SignalFrameV1) => void) | null = null;
    let bleOnFrame: ((frame: SignalFrameV1, parsed: { heartRateBpm: number; rrIntervalsMs: number[] }) => void) | null = null;
    const serialDisconnect = vi.fn().mockResolvedValue(undefined);
    const bleDisconnect = vi.fn().mockResolvedValue(undefined);

    sensorMocks.serialImpl = async (opts) => {
      const o = opts as { onFrame: (frame: SignalFrameV1) => void };
      serialOnFrame = o.onFrame;
      return { pluginId: "serial-ndjson", streamId: "serial.biosignal", label: "USB Serial", disconnect: serialDisconnect };
    };
    sensorMocks.bleImpl = async (opts) => {
      const o = opts as {
        onFrame: (frame: SignalFrameV1, parsed: { heartRateBpm: number; rrIntervalsMs: number[] }) => void;
      };
      bleOnFrame = o.onFrame;
      return { pluginId: "ble-hr", streamId: "ble.hr", label: "Polar H10", disconnect: bleDisconnect };
    };

    // Case 1: WebSerial alone occupies slots 0 (delta), 1 (theta), 2 (rr/ibi), 3 (respiration)
    await act(() => pairClosedLoopSerialSensor(mount));
    serialOnFrame!(
      makeFrame([
        { id: "ch0", measure: "eeg.delta", unit: "uV" },
        { id: "ch1", measure: "eeg.theta", unit: "uV" },
        { id: "ch2", measure: "cardiac.rr_interval", unit: "ms" },
        { id: "ch3", measure: "respiration.belt", unit: "au" },
      ]),
    );
    await act(() => unplugClosedLoopSerialSensor());
    expect(serialDisconnect).toHaveBeenCalledTimes(1);
    const unpluggedSolo = workletSpies.unplugSlot.mock.calls.map((c) => c[0]).sort((a, b) => a - b);
    expect(unpluggedSolo).toEqual([0, 1, 2, 3]);

    // Case 2: Concurrent BLE (slot 2) + WebSerial (slots 0, 1, 2, 3)
    workletSpies.unplugSlot.mockClear();
    await act(() => pairClosedLoopBleSensor(mount));
    await act(() => pairClosedLoopSerialSensor(mount));
    bleOnFrame!(makeFrame([{ id: "hr", measure: "cardiac.ibi", unit: "ms" }]), {
      heartRateBpm: 62,
      rrIntervalsMs: [960],
    });
    serialOnFrame!(
      makeFrame([
        { id: "ch0", measure: "eeg.sws", unit: "uV" },
        { id: "ch1", measure: "eeg.gamma", unit: "uV" },
        { id: "ch2", measure: "cardiac.rr", unit: "ms" },
        { id: "ch3", measure: "breath.rate", unit: "au" },
      ]),
    );

    // Unplugging Serial clears 0, 1, 3 ONLY — preserving slot 2 still owned by BLE!
    await act(() => unplugClosedLoopSerialSensor());
    const unpluggedWithBle = workletSpies.unplugSlot.mock.calls
      .map((c) => c[0])
      .sort((a, b) => a - b);
    expect(unpluggedWithBle).toEqual([0, 1, 3]);

    // Unplugging BLE then clears slot 2
    workletSpies.unplugSlot.mockClear();
    await act(() => unplugClosedLoopBleSensor());
    expect(workletSpies.unplugSlot.mock.calls.map((c) => c[0])).toEqual([2]);
    expect(bleDisconnect).toHaveBeenCalledTimes(1);

    // Case 3: Concurrent BLE + Serial both disconnect cleanly on explicit Stop
    await act(() => pairClosedLoopBleSensor(mount));
    await act(() => pairClosedLoopSerialSensor(mount));
    act(() => stopClosedLoopSession());
    expect(bleDisconnect).toHaveBeenCalledTimes(2);
    expect(serialDisconnect).toHaveBeenCalledTimes(3);
  });

  it("immediately disconnects late-resolving BLE and WebSerial choosers after Stop or route unmount", async () => {
    const mount1 = mountPage();
    act(() => selectClosedLoopParadigm("rsa_baroreflex"));
    await act(() => startClosedLoopSession());

    let resolveBle!: (s: BrowserSensorSession) => void;
    let resolveSerial!: (s: BrowserSensorSession) => void;
    const lateBleDisconnect = vi.fn().mockResolvedValue(undefined);
    const lateSerialDisconnect = vi.fn().mockResolvedValue(undefined);

    sensorMocks.bleImpl = () =>
      new Promise<BrowserSensorSession>((res) => {
        resolveBle = res;
      });
    sensorMocks.serialImpl = () =>
      new Promise<BrowserSensorSession>((res) => {
        resolveSerial = res;
      });

    // Pending choosers cancelled by Stop
    const blePromise1 = pairClosedLoopBleSensor(mount1);
    const serialPromise1 = pairClosedLoopSerialSensor(mount1);
    act(() => stopClosedLoopSession());

    resolveBle({ pluginId: "ble-hr", streamId: "ble.hr", label: "Late BLE", disconnect: lateBleDisconnect });
    resolveSerial({ pluginId: "serial-ndjson", streamId: "serial.biosignal", label: "Late Serial", disconnect: lateSerialDisconnect });
    await Promise.all([blePromise1, serialPromise1]);
    expect(lateBleDisconnect).toHaveBeenCalledTimes(1);
    expect(lateSerialDisconnect).toHaveBeenCalledTimes(1);

    // Pending choosers cancelled by route unmount even while session runs
    const mount2 = mountPage();
    act(() => selectClosedLoopParadigm("rsa_baroreflex"));
    await act(() => startClosedLoopSession());
    const lateBleDisconnect2 = vi.fn().mockResolvedValue(undefined);
    const lateSerialDisconnect2 = vi.fn().mockResolvedValue(undefined);
    const blePromise2 = pairClosedLoopBleSensor(mount2);
    const serialPromise2 = pairClosedLoopSerialSensor(mount2);
    act(() => unregisterClosedLoopPageMount(mount2));

    resolveBle({ pluginId: "ble-hr", streamId: "ble.hr", label: "Unmounted BLE", disconnect: lateBleDisconnect2 });
    resolveSerial({
      pluginId: "serial-ndjson",
      streamId: "serial.biosignal",
      label: "Unmounted Serial",
      disconnect: lateSerialDisconnect2,
    });
    await Promise.all([blePromise2, serialPromise2]);
    expect(lateBleDisconnect2).toHaveBeenCalledTimes(1);
    expect(lateSerialDisconnect2).toHaveBeenCalledTimes(1);
  });

  // C3 exercises an actual page receiving notifications during Bluetooth setup.
  // The existing transport fixtures also allow simultaneous serial errors and
  // replacement while the previous browser session is still disconnecting.
  it("rejects unowned frames and errors before either chooser has completed", async () => {
    const mount = mountPage();
    const { result } = renderHook(() => useClosedLoopStore());
    const ble = Promise.withResolvers<BrowserSensorSession>();
    const serial = Promise.withResolvers<BrowserSensorSession>();
    const sample = makeFrame([{ id: "rr", measure: "cardiac.rr_interval", unit: "ms" }]);
    sensorMocks.bleImpl = (opts) => {
      const stream = opts as { onFrame: (frame: SignalFrameV1, data: { heartRateBpm: number; rrIntervalsMs: number[] }) => void };
      stream.onFrame(sample, { heartRateBpm: 75, rrIntervalsMs: [800] });
      return ble.promise;
    };
    sensorMocks.serialImpl = (opts) => {
      const stream = opts as { onFrame: (frame: SignalFrameV1) => void; onError: (error: Error) => void };
      stream.onFrame(sample);
      stream.onError(new Error("unowned"));
      return serial.promise;
    };
    act(() => selectClosedLoopParadigm("rsa_baroreflex"));
    await act(async () => { await startClosedLoopSession(); });
    const before = workletSpies.ingestSignalFrame.mock.calls.length;
    await act(async () => {
      const pending = [pairClosedLoopBleSensor(mount), pairClosedLoopSerialSensor(mount)];
      ble.resolve({ pluginId: "ble-hr", streamId: "ble.hr", label: "HR", disconnect: async () => {} });
      serial.resolve({ pluginId: "serial-ndjson", streamId: "serial.biosignal", label: "USB", disconnect: async () => {} });
      await Promise.all(pending);
    });
    expect(result.current.lastRr).toBeNull();
    expect(result.current.error).toBeNull();
    expect(workletSpies.ingestSignalFrame).toHaveBeenCalledTimes(before);
  });

  it.each(["sign-out", "failed disconnect", "failure after sign-out"])(
    "disposes replacements while old transports drain on %s", async (scenario) => {
      const mount = mountPage();
      const { result } = renderHook(() => useClosedLoopStore());
      const release = Promise.withResolvers<void>();
      const previousBle = vi.fn(() => release.promise);
      const previousSerial = vi.fn(() => release.promise);
      const lateBle = vi.fn().mockResolvedValue(undefined);
      const lateSerial = vi.fn().mockResolvedValue(undefined);
      if (scenario === "failure after sign-out") lateBle.mockRejectedValue(new Error("gone"));
      const strap = { pluginId: "ble-hr", streamId: "ble.hr", label: "HR" };
      const port = { pluginId: "serial-ndjson", streamId: "serial.biosignal", label: "USB" };
      sensorMocks.bleImpl = async () => ({ ...strap, disconnect: previousBle });
      sensorMocks.serialImpl = async () => ({ ...port, disconnect: previousSerial });
      await act(async () => {
        await pairClosedLoopBleSensor(mount);
        await pairClosedLoopSerialSensor(mount);
      });
      sensorMocks.bleImpl = async () => ({ ...strap, disconnect: lateBle });
      sensorMocks.serialImpl = async () => ({ ...port, disconnect: lateSerial });
      await act(async () => {
        const replacements = [pairClosedLoopBleSensor(mount), pairClosedLoopSerialSensor(mount)];
        await Promise.resolve();
        expect(previousBle).toHaveBeenCalledOnce();
        expect(previousSerial).toHaveBeenCalledOnce();
        if (scenario !== "failed disconnect") endEveryAudioSession();
        if (scenario === "sign-out") release.resolve();
        else release.reject(new Error("lost radio"));
        await Promise.all(replacements);
      });
      expect(result.current.error).toBe(scenario === "failed disconnect" ? "lost radio" : null);
      expect(result.current.bleSession).toBeNull();
      expect(result.current.serialSession).toBeNull();
      expect(lateBle).toHaveBeenCalledOnce();
      expect(lateSerial).toHaveBeenCalledOnce();
      expect(previousBle).toHaveBeenCalledOnce();
      expect(previousSerial).toHaveBeenCalledOnce();
    },
  );

  it("keeps server_macro start idempotent before socket.onopen, exposes starting, ignores malformed frames, and disposes cleanly", async () => {
    const sockets: Array<{
      onopen: (() => void) | null;
      onmessage: ((e: MessageEvent) => void) | null;
      onerror: (() => void) | null;
      onclose: (() => void) | null;
      readyState: number;
      send: ReturnType<typeof vi.fn>;
      close: ReturnType<typeof vi.fn>;
    }> = [];
    class PendingSocket {
      static readonly OPEN = 1;
      readyState = 0;
      onopen: (() => void) | null = null;
      onmessage: ((e: MessageEvent) => void) | null = null;
      onerror: (() => void) | null = null;
      onclose: (() => void) | null = null;
      send = vi.fn();
      close = vi.fn();
      constructor() {
        sockets.push(this);
      }
    }
    const origWs = globalThis.WebSocket;
    (globalThis as unknown as { WebSocket: unknown }).WebSocket = PendingSocket;
    try {
      const { result } = renderHook(() => useClosedLoopStore());
      act(() => selectClosedLoopParadigm("server_macro"));

      // Trigger Start twice while WebSocket is still CONNECTING (never opened).
      await act(async () => {
        await startClosedLoopSession();
        await startClosedLoopSession();
      });

      expect(result.current.starting).toBe(true);
      expect(result.current.running).toBe(false);
      expect(toneSpies.created).toBe(1);
      expect(toneSpies.disposed).toBe(0);
      expect(sockets).toHaveLength(1);

      // Malformed JSON frame must not throw inside socket.onmessage.
      expect(() => {
        sockets[0].onmessage?.({ data: "{not-valid-json" } as MessageEvent);
      }).not.toThrow();

      // Socket opening transitions starting -> false, running -> true.
      act(() => {
        sockets[0].readyState = PendingSocket.OPEN;
        sockets[0].onopen?.();
      });
      expect(result.current.starting).toBe(false);
      expect(result.current.running).toBe(true);

      // Stop disposes the single created tone and clears both flags.
      act(() => {
        stopClosedLoopSession();
      });
      expect(toneSpies.created).toBe(1);
      expect(toneSpies.disposed).toBe(1);
      expect(result.current.starting).toBe(false);
      expect(result.current.running).toBe(false);
    } finally {
      (globalThis as unknown as { WebSocket: unknown }).WebSocket = origWs;
    }
  });

  it("clears measured lastRr, adaptation log, routeAssessment, targetHz, and sensors on sign-out while keeping mounted tab usable", async () => {
    const mount = mountPage();
    const bleDisconnect = vi.fn().mockResolvedValue(undefined);
    let emitBle:
      | ((frame: SignalFrameV1, parsed: { heartRateBpm: number; rrIntervalsMs: number[] }) => void)
      | null = null;
    sensorMocks.bleImpl = async (opts: unknown) => {
      const { onFrame } = opts as {
        onFrame: (
          frame: SignalFrameV1,
          parsed: { heartRateBpm: number; rrIntervalsMs: number[] },
        ) => void;
      };
      emitBle = onFrame;
      return {
        pluginId: "ble-hr",
        streamId: "ble.hr",
        label: "Polar H10",
        disconnect: bleDisconnect,
      };
    };

    const { result } = renderHook(() => useClosedLoopStore());
    await act(async () => {
      selectClosedLoopParadigm("rsa_baroreflex");
      await startClosedLoopSession();
      await pairClosedLoopBleSensor(mount);
    });
    expect(result.current.routeAssessment).not.toBeNull();

    act(() => {
      emitBle?.(makeFrame([{ id: "rr", measure: "rr_interval", unit: "ms" }]), {
        heartRateBpm: 74,
        rrIntervalsMs: [812],
      });
    });
    expect(result.current.lastRr).toBe(812);

    // Sign-out clears every previous account reading and sensor handle.
    act(() => {
      endEveryAudioSession();
    });
    expect(result.current.lastRr).toBeNull();
    expect(result.current.log).toEqual([]);
    expect(result.current.workletTelemetry).toBeNull();
    expect(result.current.routeAssessment).toBeNull();
    expect(result.current.targetHz).toBe(10);
    expect(result.current.running).toBe(false);
    expect(result.current.starting).toBe(false);
    expect(result.current.bleSession).toBeNull();
    expect(bleDisconnect).toHaveBeenCalledTimes(1);

    // Replacing an active WebSerial sensor unplugs its previous worklet slots not held by BLE.
    let emitSerial1: ((frame: SignalFrameV1) => void) | null = null;
    const serialDisconnect1 = vi.fn().mockResolvedValue(undefined);
    const serialDisconnect2 = vi.fn().mockResolvedValue(undefined);
    let serialCall = 0;
    sensorMocks.serialImpl = async (opts: unknown) => {
      serialCall += 1;
      const { onFrame } = opts as { onFrame: (frame: SignalFrameV1) => void };
      if (serialCall === 1) {
        emitSerial1 = onFrame;
        return {
          pluginId: "serial-ndjson",
          streamId: "serial.biosignal",
          label: "Serial #1",
          disconnect: serialDisconnect1,
        };
      }
      return {
        pluginId: "serial-ndjson",
        streamId: "serial.biosignal",
        label: "Serial #2",
        disconnect: serialDisconnect2,
      };
    };

    await act(async () => {
      selectClosedLoopParadigm("rsa_baroreflex");
      await startClosedLoopSession();
      await pairClosedLoopSerialSensor(mount);
    });
    act(() => {
      emitSerial1?.(makeFrame([{ id: "eeg1", measure: "eeg", unit: "uV" }]));
    });
    workletSpies.unplugSlot.mockClear();
    await act(async () => {
      await pairClosedLoopSerialSensor(mount);
    });
    expect(workletSpies.unplugSlot).toHaveBeenCalledWith(1);
    expect(serialDisconnect1).toHaveBeenCalledTimes(1);
    act(() => unregisterClosedLoopPageMount(mount));
  });
  it("keeps the engine of a run, or of paired sensors, when a page mounts meanwhile", async () => {
    const strap = { pluginId: "ble-hr", streamId: "ble.hr", label: "Strap", disconnect: vi.fn().mockResolvedValue(undefined) };
    sensorMocks.bleImpl = async () => strap;
    const { result } = renderHook(() => useClosedLoopStore());
    const first = mountPage();
    // jsdom is not cross-origin isolated, so a fresh resolution picks the server macro.
    expect(result.current.engineChoice).toBe("server_macro");
    act(() => selectClosedLoopParadigm("rsa_baroreflex"));
    await act(async () => {
      await startClosedLoopSession();
    });
    act(() => {
      registerClosedLoopPageMount();
    });
    expect(result.current.engineChoice).toBe("rsa_baroreflex");

    act(() => stopClosedLoopSession());
    await act(async () => {
      await pairClosedLoopBleSensor(first);
    });
    act(() => {
      registerClosedLoopPageMount();
    });
    expect(result.current.engineChoice).toBe("rsa_baroreflex");

    // With nothing running and nothing paired, a page that mounts resolves the engine afresh.
    await act(async () => {
      await unplugClosedLoopBleSensor();
    });
    act(() => {
      registerClosedLoopPageMount();
    });
    expect(result.current.engineChoice).toBe("server_macro");
  });

  it("lends the visualiser no clock when an engine has none", async () => {
    toneSpies.clockless = true;
    workletSpies.clockless = true;
    const { result: shared } = renderHook(() => useActiveSharedAudioSource());
    act(() => selectClosedLoopParadigm("server_macro"));
    await act(async () => {
      await startClosedLoopSession();
    });
    expect(shared.current?.readClock()).toBeNull();
    act(() => stopClosedLoopSession());

    act(() => selectClosedLoopParadigm("rsa_baroreflex"));
    await act(async () => {
      await startClosedLoopSession();
    });
    expect(shared.current?.slotId).toBe("closedloop-live");
    expect(shared.current?.readClock()).toBeNull();
  });

  it("ignores frames a BLE strap delivers after it is unplugged", async () => {
    type BleFrame = (frame: SignalFrameV1, parsed: { heartRateBpm: number; rrIntervalsMs: number[] }) => void;
    let onFrame!: BleFrame;
    sensorMocks.bleImpl = async (opts) => {
      onFrame = (opts as { onFrame: BleFrame }).onFrame;
      return { pluginId: "ble-hr", streamId: "ble.hr", label: "Strap", disconnect: vi.fn().mockResolvedValue(undefined) };
    };
    const { result } = renderHook(() => useClosedLoopStore());
    const mount = mountPage();
    act(() => selectClosedLoopParadigm("rsa_baroreflex"));
    await act(async () => {
      await startClosedLoopSession();
      await pairClosedLoopBleSensor(mount);
    });
    const ibi = makeFrame([{ id: "hr", measure: "cardiac.ibi", unit: "ms" }]);
    act(() => onFrame(ibi, { heartRateBpm: 60, rrIntervalsMs: [1000] }));
    expect(result.current.lastRr).toBe(1000);

    await act(async () => {
      await unplugClosedLoopBleSensor();
    });
    workletSpies.ingestSignalFrame.mockClear();
    act(() => onFrame(ibi, { heartRateBpm: 50, rrIntervalsMs: [1200] }));
    expect(result.current.lastRr).toBe(1000);
    expect(workletSpies.ingestSignalFrame).not.toHaveBeenCalled();
  });

  it("evaluates a missing heart rate as null on the worklet that ingested the tick", async () => {
    vi.useFakeTimers();
    try {
      act(() => selectClosedLoopParadigm("sws_plas"));
      await act(async () => {
        await startClosedLoopSession();
      });
      await act(async () => {
        await vi.advanceTimersByTimeAsync(40);
      });
      expect(workletSpies.evaluateSafety).toHaveBeenCalled();
      const observation = workletSpies.evaluateSafety.mock.calls.at(-1)?.[0] as {
        hrBpm: number | null;
        rmssdMs: number | null;
        signalQuality: number | null;
      };
      expect(observation.hrBpm).toBeNull();
      expect(observation.rmssdMs).toBeNull();
      expect(observation.signalQuality).toBeNull();
      expect(observation).not.toHaveProperty("hrBpm", Number.NaN);
    } finally {
      vi.useRealTimers();
    }
  });

  it("redraws a page a few times a second for readings and at once for a safety decision", async () => {
    vi.useFakeTimers();
    try {
      let redraws = 0;
      const { result } = renderHook(() => {
        redraws += 1;
        return useClosedLoopStore();
      });
      act(() => selectClosedLoopParadigm("rsa_baroreflex"));
      await act(async () => {
        await startClosedLoopSession();
      });
      const { onTelemetry, onSafety } = workletSpies.lastOptions as {
        onTelemetry: (reading: object) => void;
        onSafety: (decision: object) => void;
      };
      redraws = 0;
      // One second of readings, each in a turn of its own as the audio thread delivers them.
      for (let tick = 1; tick <= 25; tick += 1) {
        act(() => {
          onTelemetry({ tick });
          vi.advanceTimersByTime(40);
        });
      }
      expect(redraws).toBeGreaterThanOrEqual(3);
      expect(redraws).toBeLessThanOrEqual(6);
      act(() => vi.advanceTimersByTime(250));
      expect(result.current.lastRr).not.toBeNull();

      const clear = { optical: 0.8, audio: 1, haptic: 0.5, state: "monitoring" };
      act(() => onSafety(clear));
      expect(result.current.safety).toBe(clear);
      const reading = { ...clear, audio: 0.9 };
      act(() => onSafety(reading));
      expect(result.current.safety).toBe(clear);
      const trip = { ...clear, optical: 0, state: "tripped" };
      act(() => onSafety(trip));
      expect(result.current.safety).toBe(trip);
    } finally {
      vi.useRealTimers();
    }
  });

  it("ends the session when a latched manual stop stops the processor", async () => {
    const { result } = renderHook(() => useClosedLoopStore());
    act(() => selectClosedLoopParadigm("rsa_baroreflex"));
    await act(async () => {
      await startClosedLoopSession();
    });
    expect(result.current.running).toBe(true);
    const onStopped = workletSpies.lastOptions?.onStopped as (() => void) | undefined;
    expect(typeof onStopped).toBe("function");
    act(() => {
      onStopped?.();
    });
    expect(result.current.running).toBe(false);
  });

  it("keeps optical at 0 when the flight record is erased during a trip", async () => {
    const { result } = renderHook(() => useClosedLoopStore());
    act(() => selectClosedLoopParadigm("rsa_baroreflex"));
    await act(async () => {
      await startClosedLoopSession();
    });
    const onSafety = workletSpies.lastOptions?.onSafety as (decision: {
      optical: number;
      audio: number;
      haptic: number;
      state: "grounding_ramp";
      resumed: boolean;
      flightEntry: {
        tsMs: number;
        state: number;
        reason: number;
        optical: number;
        audio: number;
        haptic: number;
        prevHash: string;
        entryHash: string;
      };
    }) => void;
    act(() => {
      onSafety({
        optical: 0,
        audio: 0.5,
        haptic: 0.5,
        state: "grounding_ramp",
        resumed: false,
        flightEntry: {
          tsMs: 40,
          state: 1,
          reason: 6,
          optical: 0,
          audio: 0.5,
          haptic: 0.5,
          prevHash: "00".repeat(32),
          entryHash: "ab".repeat(32),
        },
      });
    });
    expect(result.current.safety?.optical).toBe(0);
    expect(currentSafetyHapticScale()).toBe(0.5);
    act(() => {
      eraseClosedLoopSafetyFlight();
    });
    expect(workletSpies.eraseSafetyFlight).toHaveBeenCalled();
    expect(result.current.safety?.optical).toBe(0);
    expect(result.current.safety?.state).toBe("grounding_ramp");
    const fetchMock = vi.fn(async () => ({ ok: true }));
    vi.stubGlobal("fetch", fetchMock);
    act(() => {
      stopClosedLoopSession();
    });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(currentSafetyHapticScale()).toBe(1);
  });

  it("holds haptics at pending until a decision and restores them only when the run ends", async () => {
    act(() => selectClosedLoopParadigm("rsa_baroreflex"));
    await act(async () => {
      await startClosedLoopSession();
    });
    expect(currentSafetyHapticScale()).toBe(0);
    const onSafety = workletSpies.lastOptions?.onSafety as (decision: {
      optical: number;
      audio: number;
      haptic: number;
      state: "grounding_ramp" | "monitoring";
      resumed: boolean;
      flightEntry: null;
    }) => void;
    act(() => {
      onSafety({
        optical: 0,
        audio: 0,
        haptic: 0.25,
        state: "grounding_ramp",
        resumed: false,
        flightEntry: null,
      });
    });
    expect(currentSafetyHapticScale()).toBe(0.25);
    const mount = mountPage();
    act(() => {
      unregisterClosedLoopPageMount(mount);
    });
    expect(currentSafetyHapticScale()).toBe(0.25);
    act(() => {
      onSafety({
        optical: 1,
        audio: 1,
        haptic: 1,
        state: "monitoring",
        resumed: true,
        flightEntry: null,
      });
    });
    expect(currentSafetyHapticScale()).toBeLessThan(0.01);
    act(() => {
      stopClosedLoopSession();
    });
    expect(currentSafetyHapticScale()).toBe(1);
  });

  it("seals a flight entry by calling remember on the closed-loop export", async () => {
    act(() => selectClosedLoopParadigm("rsa_baroreflex"));
    await act(async () => {
      await startClosedLoopSession();
    });
    const onSafety = workletSpies.lastOptions?.onSafety as (decision: {
      optical: number;
      audio: number;
      haptic: number;
      state: "monitoring";
      resumed: boolean;
      flightEntry: {
        tsMs: number;
        state: number;
        reason: number;
        optical: number;
        audio: number;
        haptic: number;
        prevHash: string;
        entryHash: string;
      };
    }) => void;
    act(() => {
      onSafety({
        optical: 1,
        audio: 1,
        haptic: 1,
        state: "monitoring",
        resumed: false,
        flightEntry: {
          tsMs: 0,
          state: 0,
          reason: 0,
          optical: 1,
          audio: 1,
          haptic: 1,
          prevHash: "00".repeat(32),
          entryHash: "cd".repeat(32),
        },
      });
    });
    const bodies: string[] = [];
    const headers: Array<Record<string, string>> = [];
    vi.stubGlobal("fetch", vi.fn(async (_url: string, init?: RequestInit) => {
      bodies.push(String(init?.body ?? ""));
      headers.push(init?.headers as Record<string, string>);
      return { ok: true };
    }));
    // A cookie session must echo its CSRF cookie, or the server refuses the export.
    document.cookie = "fl_csrf=c3-csrf-token; path=/";
    try {
      act(() => {
        stopClosedLoopSession();
      });
    } finally {
      document.cookie = "fl_csrf=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/";
    }
    expect(bodies).toHaveLength(1);
    expect(headers[0]?.["X-CSRF-Token"]).toBe("c3-csrf-token");
    const bundle = JSON.parse(bodies[0] ?? "{}") as {
      schema: string;
      entries: Array<{ entry_hash: string; prev_hash: string }>;
      chain_anchor_hash: string;
    };
    expect(bundle.schema).toBe("fluctara.safety-flight-record.v1");
    expect(bundle.entries[0]?.entry_hash).toBe("cd".repeat(32));
    expect(bundle.chain_anchor_hash).toBe("00".repeat(32));
  });

  it("erases the flight ring and ends the run when any tab withdraws the biometric choice", async () => {
    const { result } = renderHook(() => useClosedLoopStore());
    act(() => selectClosedLoopParadigm("rsa_baroreflex"));
    await act(async () => {
      await startClosedLoopSession();
    });
    const onSafety = workletSpies.lastOptions?.onSafety as (decision: unknown) => void;
    act(() => {
      onSafety({
        optical: 1,
        audio: 1,
        haptic: 1,
        state: "monitoring",
        resumed: false,
        flightEntry: {
          tsMs: 0,
          state: 0,
          reason: 0,
          optical: 1,
          audio: 1,
          haptic: 1,
          prevHash: "00".repeat(32),
          entryHash: "cd".repeat(32),
        },
      });
    });
    const posts = vi.fn(async () => ({ ok: true }));
    vi.stubGlobal("fetch", posts);
    expect(result.current.running).toBe(true);

    const otherPurpose = vi.fn();
    onWithdrawal("PUR-DEVICE", otherPurpose);
    announceWithdrawal("PUR-DEVICE");
    await waitFor(() => expect(otherPurpose).toHaveBeenCalled());
    expect(result.current.running).toBe(true);
    expect(workletSpies.eraseSafetyFlight).not.toHaveBeenCalled();

    announceWithdrawal("PUR-BIOMETRIC");
    await waitFor(() => expect(result.current.choiceNeeded).toBe(true));
    expect(result.current.running).toBe(false);
    expect(workletSpies.manualSafetyStop).toHaveBeenCalledTimes(1);
    expect(workletSpies.eraseSafetyFlight).toHaveBeenCalledTimes(1);
    expect(workletSpies.dispose).toHaveBeenCalled();
    expect(posts).not.toHaveBeenCalled();
  });

  it("supplies RMSSD and quality from a heart-rate frame", async () => {
    type BleFrame = (frame: SignalFrameV1, parsed: { heartRateBpm: number; rrIntervalsMs: number[] }) => void;
    let onFrame!: BleFrame;
    sensorMocks.bleImpl = async (opts) => {
      onFrame = (opts as { onFrame: BleFrame }).onFrame;
      return { pluginId: "ble-hr", streamId: "ble.hr", label: "Strap", disconnect: vi.fn().mockResolvedValue(undefined) };
    };
    const mount = mountPage();
    act(() => selectClosedLoopParadigm("rsa_baroreflex"));
    await act(async () => {
      await startClosedLoopSession();
      await pairClosedLoopBleSensor(mount);
    });
    const frame = makeFrame([{ id: "hr", measure: "cardiac.ibi", unit: "ms" }]);
    frame.quality = [{ code: "contact", severity: "warning" }];
    act(() => onFrame(frame, { heartRateBpm: 60, rrIntervalsMs: [800, 1000] }));
    const observation = workletSpies.evaluateSafety.mock.calls.at(-1)?.[0] as {
      hrBpm: number | null;
      rmssdMs: number | null;
      rmssdBaselineMs: number | null;
      signalQuality: number | null;
    };
    expect(observation.hrBpm).toBe(60);
    expect(observation.rmssdMs).toBe(200);
    expect(observation.rmssdBaselineMs).toBe(200);
    expect(observation.signalQuality).toBe(0.5);
  });

  it("explains a BLE pairing that fails, unless the page that asked is gone", async () => {
    const { result } = renderHook(() => useClosedLoopStore());
    sensorMocks.bleImpl = async () => {
      throw new Error("chooser cancelled");
    };
    const shown = mountPage();
    await act(async () => {
      await pairClosedLoopBleSensor(shown);
    });
    expect(result.current.error).toBe("chooser cancelled");

    let refuse!: (err: Error) => void;
    sensorMocks.bleImpl = () =>
      new Promise<BrowserSensorSession>((_resolve, reject) => {
        refuse = reject;
      });
    const gone = mountPage();
    let pairing!: Promise<void>;
    act(() => {
      pairing = pairClosedLoopBleSensor(gone);
    });
    expect(result.current.error).toBeNull();
    act(() => unregisterClosedLoopPageMount(gone));
    await act(() => pairClosedLoopBleSensor(gone));
    await act(() => pairClosedLoopSerialSensor(gone));
    await act(async () => {
      refuse(new Error("chooser cancelled"));
      await pairing;
    });
    expect(result.current.error).toBeNull();
    expect(result.current.bleSession).toBeNull();
  });

  it("keeps a worklet slot the other transport holds when a strap is unplugged or WebSerial is re-paired", async () => {
    type BleFrame = (frame: SignalFrameV1, parsed: { heartRateBpm: number; rrIntervalsMs: number[] }) => void;
    let bleFrame!: BleFrame;
    sensorMocks.bleImpl = async (opts) => {
      bleFrame = (opts as { onFrame: BleFrame }).onFrame;
      return { pluginId: "ble-hr", streamId: "ble.hr", label: "Strap", disconnect: vi.fn().mockResolvedValue(undefined) };
    };
    let serialFrame!: (frame: SignalFrameV1) => void;
    const serialDisconnect = vi.fn().mockResolvedValue(undefined);
    sensorMocks.serialImpl = async (opts) => {
      serialFrame = (opts as { onFrame: (frame: SignalFrameV1) => void }).onFrame;
      return { pluginId: "serial-ndjson", streamId: "serial.biosignal", label: "USB Serial", disconnect: serialDisconnect };
    };
    const mount = mountPage();
    act(() => selectClosedLoopParadigm("rsa_baroreflex"));
    await act(async () => {
      await startClosedLoopSession();
      await pairClosedLoopBleSensor(mount);
      await pairClosedLoopSerialSensor(mount);
    });
    // The strap feeds slots 2 (its interval) and 1; WebSerial feeds slots 0 and 2.
    act(() => bleFrame(makeFrame([{ id: "t", measure: "eeg.theta", unit: "uV" }]), { heartRateBpm: 60, rrIntervalsMs: [1000] }));
    act(() =>
      serialFrame(
        makeFrame([
          { id: "d", measure: "eeg.delta", unit: "uV" },
          { id: "rr", measure: "cardiac.rr_interval", unit: "ms" },
        ]),
      ),
    );

    workletSpies.unplugSlot.mockClear();
    await act(async () => {
      await unplugClosedLoopBleSensor();
    });
    expect(workletSpies.unplugSlot.mock.calls.map((c) => c[0])).toEqual([1]);

    // A new strap holds slot 2 again; re-pairing WebSerial releases only its slot 0.
    await act(async () => {
      await pairClosedLoopBleSensor(mount);
    });
    workletSpies.unplugSlot.mockClear();
    await act(async () => {
      await pairClosedLoopSerialSensor(mount);
    });
    expect(serialDisconnect).toHaveBeenCalledTimes(1);
    expect(workletSpies.unplugSlot.mock.calls.map((c) => c[0])).toEqual([0]);
  });

  it("forwards safety HR bounds, manual stop, confirm resume, ramps haptics on timers, and honours latched onStopped", async () => {
    vi.useFakeTimers();
    let now = 1000;
    vi.spyOn(performance, "now").mockImplementation(() => now);
    try {
      const { result } = renderHook(() => useClosedLoopStore());
      act(() => setClosedLoopSafetyHrBounds(48, 108));
      expect(result.current.safetyHrMinBpm).toBe(48);
      expect(result.current.safetyHrMaxBpm).toBe(108);

      act(() => selectClosedLoopParadigm("rsa_baroreflex"));
      await act(async () => {
        await startClosedLoopSession();
      });

      const firstOpts = workletSpies.lastOptions as {
        onSafety: (decision: {
          optical: number;
          audio: number;
          haptic: number;
          state: "monitoring" | "grounding_ramp" | "latched_idle";
          resumed: boolean;
          flightEntry: {
            tsMs?: number;
            state?: number;
            reason?: number;
            optical?: number;
            audio?: number;
            haptic?: number;
            prevHash?: string;
            entryHash?: string;
          } | null;
        }) => void;
        onStopped: () => void;
      };

      act(() => manualClosedLoopSafetyStop());
      expect(workletSpies.manualSafetyStop).toHaveBeenCalledWith(1000);
      act(() => confirmClosedLoopSafetyResume());
      expect(workletSpies.confirmSafetyResume).toHaveBeenCalledWith(true, 1000);

      // Positive decision starts the 50 ms ramp timer and rises smoothly to full haptic scale.
      act(() => {
        firstOpts.onSafety({
          optical: 1,
          audio: 1,
          haptic: 0.8,
          state: "monitoring",
          resumed: false,
          flightEntry: { tsMs: Number.NaN, prevHash: "00".repeat(32), entryHash: "aa".repeat(32) },
        });
      });
      expect(currentSafetyHapticScale()).toBe(0);

      now = 1000 + SAFETY_SUPERVISOR_RAMP_MS / 2;
      act(() => vi.advanceTimersByTime(50));
      expect(currentSafetyHapticScale()).toBeCloseTo(0.4, 5);

      // Non-finite haptic scale fails closed to 0 while ramping.
      act(() => {
        firstOpts.onSafety({
          optical: 1,
          audio: 1,
          haptic: Number.NaN,
          state: "monitoring",
          resumed: false,
          flightEntry: null,
        });
      });
      expect(currentSafetyHapticScale()).toBe(0);

      // Completing the ramp clears the timer.
      now = 1000 + SAFETY_SUPERVISOR_RAMP_MS + 100;
      act(() => {
        firstOpts.onSafety({
          optical: 1,
          audio: 1,
          haptic: 0.8,
          state: "monitoring",
          resumed: false,
          flightEntry: null,
        });
      });
      expect(currentSafetyHapticScale()).toBeCloseTo(0.8, 5);

      // Start a fresh ramp then trip (optical=0) mid-ramp with non-finite haptic -> clears timer & fails closed to 0.
      now = 10_000;
      act(() => {
        stopClosedLoopSession();
      });
      await act(async () => {
        await startClosedLoopSession();
      });
      const secondOpts = workletSpies.lastOptions as typeof firstOpts;
      // Stale callbacks from the disposed first session are ignored.
      act(() => {
        firstOpts.onStopped();
        firstOpts.onSafety({
          optical: 0,
          audio: 0,
          haptic: 0,
          state: "latched_idle",
          resumed: false,
          flightEntry: null,
        });
      });
      expect(result.current.running).toBe(true);

      act(() => {
        secondOpts.onSafety({
          optical: 1,
          audio: 1,
          haptic: 1,
          state: "monitoring",
          resumed: false,
          flightEntry: null,
        });
      });
      act(() => {
        secondOpts.onSafety({
          optical: 0,
          audio: 0,
          haptic: Number.NaN,
          state: "grounding_ramp",
          resumed: false,
          flightEntry: null,
        });
      });
      expect(currentSafetyHapticScale()).toBe(0);

      // Worklet-initiated `onStopped` (latched manual stop) stops the active session cleanly.
      act(() => {
        secondOpts.onStopped();
      });
      expect(result.current.running).toBe(false);
    } finally {
      vi.restoreAllMocks();
      vi.useRealTimers();
    }
  });

  it("prunes flight entries beyond 60 s and 1500 entries, smooths RMSSD EMA baseline, and swallows seal fetch failure", async () => {
    type BleFrame = (frame: SignalFrameV1, parsed: { heartRateBpm: number; rrIntervalsMs: number[] }) => void;
    let onFrame!: BleFrame;
    sensorMocks.bleImpl = async (opts) => {
      onFrame = (opts as { onFrame: BleFrame }).onFrame;
      return { pluginId: "ble-hr", streamId: "ble.hr", label: "Strap", disconnect: vi.fn().mockResolvedValue(undefined) };
    };
    const mount = mountPage();
    act(() => selectClosedLoopParadigm("rsa_baroreflex"));
    await act(async () => {
      await startClosedLoopSession();
      await pairClosedLoopBleSensor(mount);
    });
    const frame = makeFrame([{ id: "hr", measure: "cardiac.ibi", unit: "ms" }]);
    // Two BLE frames exercise the EMA branch of noteRmssdBaseline (initial 200 -> 200*0.9 + 100*0.1 = 190).
    act(() => onFrame(frame, { heartRateBpm: 60, rrIntervalsMs: [800, 1000] }));
    act(() => onFrame(frame, { heartRateBpm: 62, rrIntervalsMs: [900, 1000] }));
    const secondObs = workletSpies.evaluateSafety.mock.calls.at(-1)?.[0] as {
      rmssdMs: number | null;
      rmssdBaselineMs: number | null;
    };
    expect(secondObs.rmssdMs).toBe(100);
    expect(secondObs.rmssdBaselineMs).toBeCloseTo(190, 5);

    const onSafety = workletSpies.lastOptions?.onSafety as (decision: {
      optical: number;
      audio: number;
      haptic: number;
      state: "monitoring";
      resumed: boolean;
      flightEntry: {
        tsMs: number;
        state: number;
        reason: number;
        optical: number;
        audio: number;
        haptic: number;
        prevHash: string;
        entryHash: string;
      };
    }) => void;

    // Push 1501 entries within 60 s to exercise the 1500-entry ring shift, then one >60 s later to prune old entries.
    act(() => {
      for (let i = 0; i <= 1500; i += 1) {
        onSafety({
          optical: 1,
          audio: 1,
          haptic: 1,
          state: "monitoring",
          resumed: false,
          flightEntry: {
            tsMs: i * 10,
            state: 0,
            reason: 0,
            optical: 1,
            audio: 1,
            haptic: 1,
            prevHash: "00".repeat(32),
            entryHash: "ab".repeat(32),
          },
        });
      }
      onSafety({
        optical: 1,
        audio: 1,
        haptic: 1,
        state: "monitoring",
        resumed: false,
        flightEntry: {
          tsMs: 90_000,
          state: 0,
          reason: 0,
          optical: 1,
          audio: 1,
          haptic: 1,
          prevHash: "ab".repeat(32),
          entryHash: "cd".repeat(32),
        },
      });
    });

    const failingFetch = vi.fn(async () => {
      throw new Error("network unavailable");
    });
    vi.stubGlobal("fetch", failingFetch);
    act(() => {
      stopClosedLoopSession();
    });
    expect(failingFetch).toHaveBeenCalledTimes(1);
    await Promise.resolve();
  });
});
