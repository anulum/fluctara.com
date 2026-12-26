// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Closed-loop store: server-macro protocol, socket lifecycle, sensors in a macro run and output routing

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { activeAudioSession, commandAudioSession, endEveryAudioSession } from "./audio-session-bus";
import type { BrowserSensorSession, SignalFrameV1 } from "./sensor-bus";
import { useActiveSharedAudioSource } from "./shared-audio-player";
import { act, cleanup, renderHook } from "@testing-library/react";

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
      readAudioClock: () => ({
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
        readAudioClock: () => ({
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
  pairClosedLoopBleSensor,
  pairClosedLoopSerialSensor,
  registerClosedLoopPageMount,
  resetClosedLoopStore,
  selectClosedLoopOutputSink,
  selectClosedLoopParadigm,
  selectClosedLoopRoutePreset,
  setClosedLoopLoopbackCalibration,
  setClosedLoopOutputSinks,
  startClosedLoopSession,
  stopClosedLoopSession,
  unplugClosedLoopBleSensor,
  unplugClosedLoopSerialSensor,
  unregisterClosedLoopPageMount,
  useClosedLoopStore,
} from "./closedloop-session-store";
import { parsePassport, type AudioLoopbackComponent } from "./calibration-passport-contracts";
import { audioLoopbackFixture, fullPassport } from "@/components/calibration/calibration-fixtures";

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

/** A socket the test opens, feeds and inspects; `close()` fires `onclose` like a browser does. */
class ScriptedSocket {
  static readonly OPEN = 1;
  static instances: ScriptedSocket[] = [];
  readyState = 0;
  onopen: (() => void) | null = null;
  onmessage: ((e: MessageEvent) => void) | null = null;
  onerror: (() => void) | null = null;
  onclose: (() => void) | null = null;
  readonly sent: Array<Record<string, unknown>> = [];
  constructor(readonly url: string) {
    ScriptedSocket.instances.push(this);
  }
  send(data: string): void {
    this.sent.push(JSON.parse(data) as Record<string, unknown>);
  }
  close(): void {
    this.readyState = 3;
    this.onclose?.();
  }
  open(): void {
    this.readyState = ScriptedSocket.OPEN;
    this.onopen?.();
  }
  emit(message: unknown): void {
    this.onmessage?.({ data: JSON.stringify(message) } as MessageEvent);
  }
}

function lastSocket(): ScriptedSocket {
  const socket = ScriptedSocket.instances.at(-1);
  if (!socket) throw new Error("no socket was opened");
  return socket;
}

function calibrationFor(sinkId: string): AudioLoopbackComponent {
  const passport = parsePassport({
    ...fullPassport(),
    components: {
      ...(fullPassport().components as Record<string, unknown>),
      audio_loopback: audioLoopbackFixture({ output_sink_id: sinkId }),
    },
  });
  const calibration = passport?.components.audio_loopback;
  if (!calibration) throw new Error("fixture passport has no loopback component");
  return calibration;
}

const USB = { deviceId: "usb-1", label: "USB DAC", concrete: true };
const HDMI = { deviceId: "hdmi-2", label: "HDMI Monitor", concrete: true };
const DEFAULT_ALIAS = { deviceId: "default", label: "System default", concrete: false };

/** Register a page inside a React update, because a mounted hook renders the change. */
function mountPage(): number {
  let token!: number;
  act(() => {
    token = registerClosedLoopPageMount();
  });
  return token;
}

describe("closedloop-session-store server protocol and output routing", () => {
  beforeEach(() => {
    ScriptedSocket.instances = [];
    vi.stubGlobal("WebSocket", ScriptedSocket);
    vi.stubGlobal("navigator", { bluetooth: {}, serial: {} });
    workletSpies.updateRouteProfile.mockReset();
    workletSpies.dispose.mockClear();
    workletSpies.lastOptions = null;
    workletSpies.multichannelHost = null;
    workletSpies.startGate = null;
    workletSpies.failure = null;
    toneSpies.created = 0;
    toneSpies.disposed = 0;
    toneSpies.setBeat.mockClear();
    toneSpies.multichannelHost = null;
    toneSpies.startImpl = null;
    sensorMocks.bleImpl = null;
    sensorMocks.serialImpl = null;
    resetClosedLoopStore();
  });

  afterEach(() => {
    // Unmount first, so the reset does not update a mounted hook.
    cleanup();
    resetClosedLoopStore();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  async function startMacroRun(): Promise<ScriptedSocket> {
    act(() => selectClosedLoopParadigm("server_macro"));
    await act(async () => {
      await startClosedLoopSession();
    });
    const socket = lastSocket();
    act(() => socket.open());
    return socket;
  }

  it("takes a calibrated concrete sink only while none is chosen", () => {
    const { result } = renderHook(() => useClosedLoopStore());

    // No passport, or a passport without loopback, chooses nothing.
    act(() => setClosedLoopLoopbackCalibration(null));
    expect(result.current.selectedSinkId).toBe("");
    // A calibration recorded against the OS default alias names no concrete sink.
    act(() => setClosedLoopLoopbackCalibration(calibrationFor("default")));
    expect(result.current.selectedSinkId).toBe("");

    act(() => setClosedLoopLoopbackCalibration(calibrationFor("hdmi-2")));
    expect(result.current.selectedSinkId).toBe("hdmi-2");
    // Sign-out forgets the account's calibration and its sink.
    act(() => endEveryAudioSession());
    expect(result.current.loopbackCalibration).toBeNull();
    expect(result.current.selectedSinkId).toBe("");
  });

  it("pins the chosen sink on the wired route only, and re-assesses the running worklet on each change", async () => {
    const calibration = calibrationFor("usb-1");
    const host = { kind: "multichannel-host" };
    workletSpies.multichannelHost = host;
    const { result } = renderHook(() => useClosedLoopStore());
    act(() => {
      setClosedLoopOutputSinks([DEFAULT_ALIAS, USB, HDMI]);
      setClosedLoopLoopbackCalibration(calibration);
      selectClosedLoopParadigm("sws_plas");
    });

    // Before a run, choosing a sink only records it.
    act(() => selectClosedLoopOutputSink("usb-1"));
    expect(workletSpies.updateRouteProfile).not.toHaveBeenCalled();

    await act(async () => {
      await startClosedLoopSession();
    });
    expect(workletSpies.lastOptions).toMatchObject({
      mode: "sws_plas",
      sinkId: "usb-1",
      sinkLabel: "USB DAC",
      transportKind: "wired",
      outputLatencyOverrideMs: null,
      loopbackCalibration: calibration,
    });
    expect(result.current.multichannelHost).toBe(host);

    // A wireless preset keeps its own profile whatever sink is chosen.
    act(() => selectClosedLoopRoutePreset("bluetooth_a2dp"));
    expect(workletSpies.updateRouteProfile).toHaveBeenLastCalledWith({
      sinkId: null,
      sinkLabel: "Bluetooth A2DP Wireless Headphones",
      transportKind: "bluetooth_a2dp",
      outputLatencyOverrideMs: 140,
    });
    act(() => selectClosedLoopOutputSink("hdmi-2"));
    expect(workletSpies.updateRouteProfile).toHaveBeenLastCalledWith(
      expect.objectContaining({ sinkId: null, transportKind: "bluetooth_a2dp" }),
    );

    // Back on the wired route the newly chosen sink is pinned with its own label.
    act(() => selectClosedLoopRoutePreset("wired"));
    expect(workletSpies.updateRouteProfile).toHaveBeenLastCalledWith({
      sinkId: "hdmi-2",
      sinkLabel: "HDMI Monitor",
      transportKind: "wired",
      outputLatencyOverrideMs: null,
    });

    // The engine reports a re-measured route; a report from a stopped session is ignored.
    const report = workletSpies.lastOptions?.onRouteAssessmentChange as (a: unknown) => void;
    const remeasured = { ...result.current.routeAssessment, outputLatencyMs: 31 };
    act(() => report(remeasured));
    expect(result.current.routeAssessment).toEqual(remeasured);
    act(() => stopClosedLoopSession());
    expect(result.current.multichannelHost).toBeNull();
    act(() => report({ ...remeasured, outputLatencyMs: 99 }));
    expect(result.current.routeAssessment).toEqual(remeasured);
  });

  it("tags every start with command_generation and retunes only on an accepted acknowledgement", async () => {
    const host = { kind: "tone-host" };
    toneSpies.multichannelHost = host;
    const { result } = renderHook(() => useClosedLoopStore());
    const socket = await startMacroRun();
    expect(socket.sent[0]).toEqual({ action: "start", demo: true, command_generation: true });
    expect(result.current.multichannelHost).toBe(host);

    act(() => socket.emit({ type: "started", command_generation: 3 }));
    act(() => socket.emit({ type: "frequency_update", target_hz: 6.5, command_generation: 3 }));
    expect(toneSpies.setBeat).not.toHaveBeenCalled();
    expect(socket.sent.at(-1)).toEqual({
      action: "command_ack",
      command_generation: 3,
      command_id: 1,
      target_hz: 6.5,
    });

    act(() =>
      socket.emit({ type: "command_ack", accepted: true, command_generation: 3, command_id: 1 }),
    );
    expect(toneSpies.setBeat).toHaveBeenCalledWith(6.5);
    expect(result.current.targetHz).toBe(6.5);
    expect(result.current.log[0]).toEqual({ targetHz: 6.5, at: 1 });

    // A truthy but non-boolean `accepted` is a refusal: the proposal is dropped, fail-closed,
    // and a later "accepted" for the same command cannot revive it.
    toneSpies.setBeat.mockClear();
    act(() => socket.emit({ type: "frequency_update", target_hz: 7.25, command_generation: 3 }));
    act(() =>
      socket.emit({
        type: "command_ack",
        accepted: "yes",
        command_generation: 3,
        command_id: 2,
        target_hz: 7.25,
      }),
    );
    act(() =>
      socket.emit({ type: "command_ack", accepted: true, command_generation: 3, command_id: 2 }),
    );
    expect(toneSpies.setBeat).not.toHaveBeenCalled();
    expect(result.current.targetHz).toBe(6.5);

    // A started frame of a generation the server already refused is not adopted.
    act(() => socket.emit({ type: "command_ack", accepted: false, command_generation: 9 }));
    act(() => socket.emit({ type: "started", command_generation: 8 }));
    act(() => socket.emit({ type: "frequency_update", target_hz: 7, command_generation: 8 }));
    expect(socket.sent.filter((m) => m.action === "command_ack")).toHaveLength(2);
  });

  it("starts a fresh fence on every socket, so a refusal in one run never fences the next", async () => {
    const first = await startMacroRun();
    act(() => first.emit({ type: "started", command_generation: 9 }));
    act(() => first.emit({ type: "command_ack", accepted: false, command_generation: 12 }));
    // Generation 10 is at or below the refused 12 on this socket, so it is not even proposed.
    act(() => first.emit({ type: "frequency_update", target_hz: 5, command_generation: 10 }));
    expect(first.sent.filter((m) => m.action === "command_ack")).toHaveLength(0);
    act(() => stopClosedLoopSession());
    expect(first.sent.at(-1)).toEqual({ action: "stop" });

    // The next run's coordinator may count from a lower generation (another loop, a restart).
    const second = await startMacroRun();
    expect(second).not.toBe(first);
    act(() => second.emit({ type: "started", command_generation: 2 }));
    act(() => second.emit({ type: "frequency_update", target_hz: 4.5, command_generation: 2 }));
    expect(second.sent.at(-1)).toEqual({
      action: "command_ack",
      command_generation: 2,
      command_id: 1,
      target_hz: 4.5,
    });
    act(() =>
      second.emit({ type: "command_ack", accepted: true, command_generation: 2, command_id: 1 }),
    );
    expect(toneSpies.setBeat).toHaveBeenCalledWith(4.5);
  });

  it("starts a fresh fence on a reconnected socket too, without any Stop in between", async () => {
    vi.useFakeTimers();
    const first = await startMacroRun();
    act(() => first.emit({ type: "started", command_generation: 9 }));
    act(() => first.emit({ type: "command_ack", accepted: false, command_generation: 12 }));
    // The network drops; the run is still wanted, so a new socket replaces this one.
    act(() => first.close());
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    const second = lastSocket();
    expect(second).not.toBe(first);
    act(() => second.open());
    expect(second.sent[0]).toEqual({ action: "start", demo: true, command_generation: true });
    // A restarted coordinator counts from a lower generation than the refused 12.
    act(() => second.emit({ type: "started", command_generation: 2 }));
    act(() => second.emit({ type: "frequency_update", target_hz: 4.5, command_generation: 2 }));
    expect(second.sent.at(-1)).toEqual({
      action: "command_ack",
      command_generation: 2,
      command_id: 1,
      target_hz: 4.5,
    });
    act(() =>
      second.emit({ type: "command_ack", accepted: true, command_generation: 2, command_id: 1 }),
    );
    expect(toneSpies.setBeat).toHaveBeenCalledWith(4.5);
  });

  it("ends the run on a server stop without answering it, keeping sensors only while a page shows them", async () => {
    const bleDisconnect = vi.fn().mockResolvedValue(undefined);
    sensorMocks.bleImpl = async () => ({
      pluginId: "ble-hr",
      streamId: "ble.hr",
      label: "Polar H10",
      disconnect: bleDisconnect,
    });
    const { result } = renderHook(() => useClosedLoopStore());
    const mount = mountPage();
    const socket = await startMacroRun();
    await act(async () => {
      await pairClosedLoopBleSensor(mount);
    });
    // The paired sensor moves the connection to the account's own loop, still tagged.
    expect(socket.sent.at(-1)).toEqual({ action: "start", command_generation: true });

    act(() => socket.emit({ type: "stopped", command_generation: 4, reason: "remote_stop" }));
    expect(result.current.running).toBe(false);
    expect(result.current.starting).toBe(false);
    expect(result.current.multichannelHost).toBeNull();
    expect(toneSpies.disposed).toBe(1);
    expect(socket.readyState).toBe(3);
    expect(socket.sent.some((m) => m.action === "stop")).toBe(false);
    expect(activeAudioSession()).toBeNull();
    // The page still shows the sensor, so it stays paired for the next run.
    expect(result.current.bleSession?.label).toBe("Polar H10");
    expect(bleDisconnect).not.toHaveBeenCalled();

    // A run the user left running on another route ends with no page to show its sensor.
    const next = await startMacroRun();
    expect(next.sent[0]).toEqual({ action: "start", command_generation: true });
    act(() => unregisterClosedLoopPageMount(mount));
    act(() => next.emit({ type: "stopped" }));
    expect(result.current.running).toBe(false);
    expect(result.current.bleSession).toBeNull();
    expect(bleDisconnect).toHaveBeenCalledTimes(1);

    // Unplugging the sensor of a live run returns the connection to a tagged demonstration.
    const mount2 = mountPage();
    const third = await startMacroRun();
    await act(async () => {
      await pairClosedLoopBleSensor(mount2);
    });
    await act(async () => {
      await unplugClosedLoopBleSensor();
    });
    expect(third.sent.slice(-2)).toEqual([
      { action: "unplug_sensor", stream_id: "ble.hr" },
      { action: "start", demo: true, command_generation: true },
    ]);
  });

  it("ends a run that the plan refuses, and keeps one whose further sensor is refused", async () => {
    vi.useFakeTimers();
    let disconnects = 0;
    sensorMocks.bleImpl = async () => ({
      pluginId: "ble-hr", streamId: "ble.hr", label: "Polar H10", disconnect: async () => { disconnects += 1; },
    });
    const { result } = renderHook(() => useClosedLoopStore());
    const mount = mountPage();
    const socket = await startMacroRun();
    await act(async () => { await pairClosedLoopBleSensor(mount); });

    act(() => socket.emit({ type: "error", code: "device_limit_reached", feature: "device_integration", msg: "One sensor too many." }));
    expect(result.current.error).toBe("One sensor too many.");
    expect(result.current.running).toBe(true);

    act(() => socket.emit({ type: "error", code: "membership_required", feature: "tab:biofeedback", msg: "Part of the Premium plan." }));
    expect(result.current.error).toBe("Part of the Premium plan.");
    expect(result.current.running).toBe(false);
    expect(result.current.bleSession).toBeNull();
    expect(disconnects).toBe(1);
    act(() => { vi.advanceTimersByTime(5000); });
    expect(ScriptedSocket.instances).toHaveLength(1);
  });

  it("reports socket errors and reconnects a dropped socket while the run is wanted", async () => {
    vi.useFakeTimers();
    const { result } = renderHook(() => useClosedLoopStore());
    const first = await startMacroRun();
    act(() => first.onerror?.());
    expect(result.current.error).toBe("Connection error");

    act(() => first.close());
    expect(result.current.running).toBe(false);
    expect(result.current.starting).toBe(true);
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    const second = lastSocket();
    expect(second).not.toBe(first);
    // Events of the replaced socket no longer reach the run.
    act(() => first.onerror?.());
    act(() => first.onclose?.());
    act(() => first.onopen?.());
    act(() => first.emit({ type: "error", msg: "stale" }));
    expect(ScriptedSocket.instances).toHaveLength(2);
    expect(result.current.error).toBe("Connection error");
    // A frame that parses to no object is ignored.
    act(() => second.onmessage?.({ data: "42" } as MessageEvent));
    act(() => second.open());
    expect(result.current.running).toBe(true);
  });

  it("refuses to run when the tone cannot start, and drops a tone whose run was stopped meanwhile", async () => {
    const { result } = renderHook(() => useClosedLoopStore());
    act(() => selectClosedLoopParadigm("server_macro"));

    toneSpies.startImpl = () => Promise.reject(new Error("AudioContext blocked"));
    await act(async () => {
      await startClosedLoopSession();
    });
    expect(result.current.error).toBe("AudioContext blocked");
    expect(result.current.running).toBe(false);
    expect(toneSpies.disposed).toBe(1);

    toneSpies.startImpl = () => Promise.reject("not-an-error");
    await act(async () => {
      await startClosedLoopSession();
    });
    expect(result.current.error).toBe("Could not start entrainment audio");

    // Stop arrives while the tone is still starting: no socket opens and the tone is released.
    let release!: () => void;
    toneSpies.startImpl = () =>
      new Promise<void>((resolve) => {
        release = resolve;
      });
    let pending!: Promise<void>;
    act(() => {
      pending = startClosedLoopSession();
    });
    act(() => stopClosedLoopSession());
    release();
    await act(async () => {
      await pending;
    });
    expect(ScriptedSocket.instances).toHaveLength(0);
    expect(toneSpies.disposed).toBe(3);
    expect(result.current.multichannelHost).toBeNull();

    // A failure that lands after a newer stop belongs to a dead run and is not shown.
    let reject!: (e: unknown) => void;
    toneSpies.startImpl = () =>
      new Promise<void>((_resolve, rejectStart) => {
        reject = rejectStart;
      });
    let failing!: Promise<void>;
    act(() => {
      failing = startClosedLoopSession();
    });
    act(() => stopClosedLoopSession());
    reject(new Error("late failure"));
    await act(async () => {
      await failing;
    });
    expect(result.current.error).toBeNull();
  });

  it("disposes a worklet that finishes starting after Stop, and hides a failure of a dead run", async () => {
    const { result } = renderHook(() => useClosedLoopStore());
    act(() => selectClosedLoopParadigm("theta_gamma_pac"));

    let open!: () => void;
    workletSpies.startGate = new Promise<void>((resolve) => {
      open = resolve;
    });
    let pending!: Promise<void>;
    act(() => {
      pending = startClosedLoopSession();
    });
    act(() => stopClosedLoopSession());
    open();
    await act(async () => {
      await pending;
    });
    expect(workletSpies.dispose).toHaveBeenCalledTimes(1);
    expect(result.current.running).toBe(false);
    // Callbacks of the discarded session never reach the store.
    const onTelemetry = workletSpies.lastOptions?.onTelemetry as (t: unknown) => void;
    const onTrustFault = workletSpies.lastOptions?.onTrustFault as (f: unknown) => void;
    act(() => onTelemetry({ mode: "theta_gamma_pac" }));
    act(() => onTrustFault({ reason: "ring_overflow", droppedSlots: 1, totalDroppedSlots: 1 }));
    expect(result.current.workletTelemetry).toBeNull();
    expect(result.current.trustFault).toBeNull();

    workletSpies.startGate = new Promise<void>((resolve) => {
      open = resolve;
    });
    workletSpies.failure = new Error("late worklet failure");
    let failing!: Promise<void>;
    act(() => {
      failing = startClosedLoopSession();
    });
    act(() => stopClosedLoopSession());
    open();
    await act(async () => {
      await failing;
    });
    expect(result.current.error).toBeNull();
  });

  it("streams a WebSerial sensor into a live macro run and returns the connection to the demonstration on unplug", async () => {
    let onFrame!: (frame: SignalFrameV1) => void;
    let onError!: (err: Error) => void;
    const disconnect = vi.fn().mockResolvedValue(undefined);
    sensorMocks.serialImpl = async (opts) => {
      const o = opts as { onFrame: (frame: SignalFrameV1) => void; onError: (err: Error) => void };
      onFrame = o.onFrame;
      onError = o.onError;
      return { pluginId: "serial-ndjson", streamId: "serial.biosignal", label: "USB Serial", disconnect };
    };
    const { result } = renderHook(() => useClosedLoopStore());
    const mount = mountPage();
    const socket = await startMacroRun();
    await act(async () => {
      await pairClosedLoopSerialSensor(mount);
    });
    expect(socket.sent.at(-1)).toEqual({ action: "start", command_generation: true });

    const frame = makeFrame([{ id: "ch0", measure: "eeg.delta", unit: "uV" }]);
    act(() => onFrame(frame));
    expect(socket.sent.at(-1)).toEqual({ action: "ingest", frame });
    act(() => onError(new Error("framing error")));
    expect(result.current.error).toBe("framing error");

    await act(async () => {
      await unplugClosedLoopSerialSensor();
    });
    expect(disconnect).toHaveBeenCalledTimes(1);
    expect(socket.sent.slice(-2)).toEqual([
      { action: "unplug_sensor", stream_id: "serial.biosignal" },
      { action: "start", demo: true, command_generation: true },
    ]);
    // The unplugged sensor's late frames and errors change nothing.
    const sentBefore = socket.sent.length;
    act(() => onFrame(frame));
    act(() => onError(new Error("late")));
    expect(socket.sent).toHaveLength(sentBefore);
    expect(result.current.error).toBe("framing error");
  });

  it("explains a WebSerial pairing that cannot happen, unless the page that asked is gone", async () => {
    const { result } = renderHook(() => useClosedLoopStore());
    const mount = mountPage();
    const pair = async () => {
      await act(async () => {
        await pairClosedLoopSerialSensor(mount);
      });
    };

    vi.stubGlobal("navigator", {});
    await pair();
    expect(result.current.error).toBe("Web Serial is not available in this browser");

    vi.stubGlobal("navigator", { serial: {} });
    sensorMocks.serialImpl = () => Promise.reject(new Error("port busy"));
    await pair();
    expect(result.current.error).toBe("port busy");
    sensorMocks.serialImpl = () => Promise.reject("cancelled");
    await pair();
    expect(result.current.error).toBe("Could not connect WebSerial sensor");

    act(() => unregisterClosedLoopPageMount(mount));
    sensorMocks.serialImpl = () => Promise.reject(new Error("too late"));
    await pair();
    expect(result.current.error).toBeNull();
  });

  it("stops from the shared audio bar and lends the visualiser each engine's audio clock", async () => {
    const { result: shared } = renderHook(() => useActiveSharedAudioSource());
    const { result } = renderHook(() => useClosedLoopStore());

    await startMacroRun();
    expect(shared.current?.readClock()).toMatchObject({ contextTimeS: 0.5, playing: true });
    const macroClaim = activeAudioSession();
    if (!macroClaim) throw new Error("the macro run holds no audio bar claim");
    act(() => commandAudioSession(macroClaim.id, "pause"));
    expect(result.current.running).toBe(false);
    expect(activeAudioSession()).toBeNull();

    act(() => selectClosedLoopParadigm("rsa_baroreflex"));
    await act(async () => {
      await startClosedLoopSession();
    });
    expect(shared.current?.readClock()).toMatchObject({ contextTimeS: 1.5, playing: true });
    const workletClaim = activeAudioSession();
    if (!workletClaim) throw new Error("the worklet run holds no audio bar claim");
    act(() => commandAudioSession(workletClaim.id, "stop"));
    expect(result.current.running).toBe(false);
  });

  it("renders the server-macro fallback, with its reason, during server rendering", () => {
    function Probe() {
      const view = useClosedLoopStore();
      return createElement(
        "span",
        null,
        `${view.engineChoice}|${view.initialResolution.fallbackReason ?? ""}`,
      );
    }
    const html = renderToString(createElement(Probe));
    expect(html).toContain("server_macro|");
    expect(html).toContain("cross-origin isolation (COOP/COEP) is not active");
  });

  it("replaces a paired BLE sensor, releasing only the worklet slots WebSerial does not hold", async () => {
    type BleFrame = (frame: SignalFrameV1, parsed: { heartRateBpm: number; rrIntervalsMs: number[] }) => void;
    const bleFrames: BleFrame[] = [];
    const bleDisconnects = [vi.fn().mockResolvedValue(undefined), vi.fn().mockResolvedValue(undefined)];
    sensorMocks.bleImpl = async (opts) => {
      bleFrames.push((opts as { onFrame: BleFrame }).onFrame);
      return {
        pluginId: "ble-hr",
        streamId: "ble.hr",
        label: `Strap ${bleFrames.length}`,
        disconnect: bleDisconnects[bleFrames.length - 1],
      };
    };
    let serialFrame!: (frame: SignalFrameV1) => void;
    sensorMocks.serialImpl = async (opts) => {
      serialFrame = (opts as { onFrame: (frame: SignalFrameV1) => void }).onFrame;
      return {
        pluginId: "serial-ndjson",
        streamId: "serial.biosignal",
        label: "USB Serial",
        disconnect: vi.fn().mockResolvedValue(undefined),
      };
    };
    const { result } = renderHook(() => useClosedLoopStore());
    const mount = mountPage();
    act(() => selectClosedLoopParadigm("rsa_baroreflex"));
    await act(async () => {
      await startClosedLoopSession();
      await pairClosedLoopBleSensor(mount);
      await pairClosedLoopSerialSensor(mount);
    });
    // The strap feeds slots 2 (its interval) and 0; WebSerial also holds slot 2.
    act(() =>
      bleFrames[0](makeFrame([{ id: "d", measure: "eeg.delta", unit: "uV" }]), {
        heartRateBpm: 60,
        rrIntervalsMs: [1000],
      }),
    );
    act(() => serialFrame(makeFrame([{ id: "rr", measure: "cardiac.rr_interval", unit: "ms" }])));
    workletSpies.unplugSlot.mockClear();

    await act(async () => {
      await pairClosedLoopBleSensor(mount);
    });
    expect(bleDisconnects[0]).toHaveBeenCalledTimes(1);
    expect(workletSpies.unplugSlot.mock.calls.map((c) => c[0])).toEqual([0]);
    expect(result.current.bleSession?.label).toBe("Strap 2");
  });

  it("brings a worklet that finishes starting level with the route and paradigm chosen meanwhile", async () => {
    const { result } = renderHook(() => useClosedLoopStore());
    act(() => selectClosedLoopParadigm("sws_plas"));
    let open!: () => void;
    workletSpies.startGate = new Promise<void>((resolve) => {
      open = resolve;
    });
    let pending!: Promise<void>;
    act(() => {
      pending = startClosedLoopSession();
    });
    expect(result.current.starting).toBe(true);
    // The page already offers Stop and the route selector while the worklet is still starting.
    act(() => selectClosedLoopRoutePreset("bluetooth_a2dp"));
    act(() => selectClosedLoopParadigm("theta_gamma_pac"));
    expect(workletSpies.updateRouteProfile).not.toHaveBeenCalled();
    open();
    await act(async () => {
      await pending;
    });
    expect(workletSpies.lastOptions).toMatchObject({ mode: "sws_plas", transportKind: "wired" });
    expect(workletSpies.updateRouteProfile).toHaveBeenCalledWith({
      sinkId: null,
      sinkLabel: "Bluetooth A2DP Wireless Headphones",
      transportKind: "bluetooth_a2dp",
      outputLatencyOverrideMs: 140,
    });
    expect(workletSpies.setMode).toHaveBeenCalledWith("theta_gamma_pac");
    expect(activeAudioSession()?.view.title).toBe("Closed-loop · EEG θ–γ PAC (6→40 Hz)");
  });

  it("leaves a worklet that started unchanged when nothing was chosen meanwhile", async () => {
    act(() => selectClosedLoopParadigm("rsa_baroreflex"));
    await act(async () => {
      await startClosedLoopSession();
    });
    expect(workletSpies.updateRouteProfile).not.toHaveBeenCalled();
    expect(workletSpies.setMode).not.toHaveBeenCalled();
    expect(activeAudioSession()?.view.title).toBe("Closed-loop · 0.1 Hz RSA");
  });

  it("refuses to swap the server macro and the local worklet while a run is starting or running", async () => {
    const { result } = renderHook(() => useClosedLoopStore());
    // A macro run that has not opened its socket yet is already a wanted run.
    act(() => selectClosedLoopParadigm("server_macro"));
    await act(async () => {
      await startClosedLoopSession();
    });
    expect(result.current.starting).toBe(true);
    act(() => selectClosedLoopParadigm("sws_plas"));
    expect(result.current.engineChoice).toBe("server_macro");
    act(() => stopClosedLoopSession());
    act(() => selectClosedLoopParadigm("sws_plas"));
    expect(result.current.engineChoice).toBe("sws_plas");

    // A running worklet switches among its own paradigms, never to the server macro.
    await act(async () => {
      await startClosedLoopSession();
    });
    act(() => selectClosedLoopParadigm("server_macro"));
    expect(result.current.engineChoice).toBe("sws_plas");
    act(() => selectClosedLoopParadigm("rsa_baroreflex"));
    expect(result.current.engineChoice).toBe("rsa_baroreflex");
    expect(workletSpies.setMode).toHaveBeenLastCalledWith("rsa_baroreflex");
  });

  it("does nothing when asked to unplug a sensor that is not paired", async () => {
    const socket = await startMacroRun();
    const sentBefore = socket.sent.length;
    workletSpies.unplugSlot.mockClear();
    await act(async () => {
      await unplugClosedLoopBleSensor();
      await unplugClosedLoopSerialSensor();
    });
    expect(socket.sent).toHaveLength(sentBefore);
    expect(workletSpies.unplugSlot).not.toHaveBeenCalled();
  });

  it("returns a macro run to the demonstration only when neither transport still streams", async () => {
    sensorMocks.bleImpl = async () => ({ pluginId: "ble-hr", streamId: "ble.hr", label: "Strap", disconnect: vi.fn().mockResolvedValue(undefined) });
    sensorMocks.serialImpl = async () => ({ pluginId: "serial-ndjson", streamId: "serial.biosignal", label: "USB Serial", disconnect: vi.fn().mockResolvedValue(undefined) });
    const mount = mountPage();
    const socket = await startMacroRun();
    const pairBoth = async () => {
      await act(async () => {
        await pairClosedLoopBleSensor(mount);
        await pairClosedLoopSerialSensor(mount);
      });
      socket.sent.length = 0;
    };
    const demo = { action: "start", demo: true, command_generation: true };

    await pairBoth();
    await act(async () => {
      await unplugClosedLoopBleSensor();
    });
    expect(socket.sent).toEqual([{ action: "unplug_sensor", stream_id: "ble.hr" }]);
    await act(async () => {
      await unplugClosedLoopSerialSensor();
    });
    expect(socket.sent.slice(1)).toEqual([{ action: "unplug_sensor", stream_id: "serial.biosignal" }, demo]);

    await pairBoth();
    await act(async () => {
      await unplugClosedLoopSerialSensor();
    });
    expect(socket.sent).toEqual([{ action: "unplug_sensor", stream_id: "serial.biosignal" }]);
    await act(async () => {
      await unplugClosedLoopBleSensor();
    });
    expect(socket.sent.slice(1)).toEqual([{ action: "unplug_sensor", stream_id: "ble.hr" }, demo]);
  });
});
