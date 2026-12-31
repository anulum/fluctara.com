// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for the closed-loop biofeedback screen
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { settlePage } from "../../../tests/settle-page";
import userEvent from "@testing-library/user-event";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { startRuntime, stopRuntime, waitForRuntimeRequests } from "../../../tests/neuron-model-runtime";
import { endEveryAudioSession } from "@/lib/audio-session-bus";
import { resetClosedLoopStore, setClosedLoopOutputSinks, useClosedLoopStore } from "@/lib/closedloop-session-store";
import { clearLocalPresentationLens } from "@/lib/presentation-lens";

/** The store asks for a reading every 40 ms and draws the page at most 250 ms after a new one. */
const READING_SHOWN_MS = 290;

const router = vi.hoisted(() => ({ replace: vi.fn() }));
const authState = vi.hoisted(() => ({
  user: { id: "1", email: "a@b.c", display_name: "Tester" } as
    | { id: string; email: string; display_name: string }
    | null,
  hydrated: true,
}));
const apiMock = vi.hoisted(() => ({ token: "tok" as string | null, setPreferenceProfile: vi.fn().mockResolvedValue({}) }));
const toneMock = vi.hoisted(() => ({
  setBeat: vi.fn(),
  setCarrier: vi.fn(),
  start: vi.fn().mockResolvedValue(undefined),
  stop: vi.fn(),
  dispose: vi.fn(),
  created: 0,
}));
const workletMockState = vi.hoisted(() => ({
  failMessage: null as string | null,
  failNonError: false,
  usesSharedArrayBuffer: true,
  assessment: {
    outputLatencyMs: 8,
    totalLatencyMs: 12,
    latencyMeasured: true,
    isBluetoothA2dp: false,
    isMonoDestination: false,
    tier1Admissible: true,
    routeRefusal: "none" as import("@/lib/closedloop-worklet-engine").WorkletRouteRefusal,
    refusalReason: null as string | null,
  },
  telemetry: null as import("@/lib/closedloop-worklet-engine").ClosedLoopWorkletTelemetry | null,
  onTelemetryCb: null as
    | ((t: import("@/lib/closedloop-worklet-engine").ClosedLoopWorkletTelemetry) => void)
    | null,
  lastLoopbackCalibration: null as unknown,
  lastSinkId: undefined as unknown,
  onTrustFaultCb: null as
    | ((f: import("@/lib/closedloop-worklet-engine").WorkletTrustFault) => void)
    | null,
  onSafetyCb: null as
    | ((d: import("@/lib/closedloop-worklet-engine").ClosedLoopSafetyDecision) => void)
    | null,
  setMode: vi.fn(),
  updateRouteProfile: vi.fn(),
  ingestSamples: vi.fn(),
  ingestSignalFrame: vi.fn(),
  evaluateSafety: vi.fn(),
  manualSafetyStop: vi.fn(),
  confirmSafetyResume: vi.fn(),
  eraseSafetyFlight: vi.fn(),
  unplugSlot: vi.fn(),
  resetTrust: vi.fn(),
  dispose: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("@/lib/auth", () => ({
  useAuth: () => ({ user: authState.user, hydrated: authState.hydrated, logout: vi.fn() }),
}));
vi.mock("@/components/AppHeader", () => ({ AppHeader: () => null }));
vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>();
  return { ...actual, getToken: () => apiMock.token, api: { ...actual.api, setPreferenceProfile: apiMock.setPreferenceProfile } };
});
vi.mock("@/lib/entrainment-tone", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/entrainment-tone")>();
  return {
    ...actual,
    createEntrainmentTone: () => {
      toneMock.created += 1;
      return toneMock;
    },
  };
});
vi.mock("@/lib/closedloop-worklet-engine", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/closedloop-worklet-engine")>();
  return {
    ...actual,
    startClosedLoopWorkletSession: async (opts: {
      onTelemetry?: (t: import("@/lib/closedloop-worklet-engine").ClosedLoopWorkletTelemetry) => void;
      onTrustFault?: (f: import("@/lib/closedloop-worklet-engine").WorkletTrustFault) => void;
      onSafety?: (d: import("@/lib/closedloop-worklet-engine").ClosedLoopSafetyDecision) => void;
    }) => {
      if (workletMockState.failNonError) {
        throw "raw-worklet-error";
      }
      if (workletMockState.failMessage) {
        throw new Error(workletMockState.failMessage);
      }
      workletMockState.lastLoopbackCalibration = (opts as { loopbackCalibration?: unknown }).loopbackCalibration ?? null;
      workletMockState.lastSinkId = (opts as { sinkId?: unknown }).sinkId;
      workletMockState.onTelemetryCb = opts.onTelemetry ?? null;
      workletMockState.onTrustFaultCb = opts.onTrustFault ?? null;
      workletMockState.onSafetyCb = opts.onSafety ?? null;
      return {
        get usesSharedArrayBuffer() {
          return workletMockState.usesSharedArrayBuffer;
        },
        routeAssessment: () => workletMockState.assessment,
        setMode: workletMockState.setMode,
        updateRouteProfile: (u: unknown) => {
          workletMockState.updateRouteProfile(u);
          return workletMockState.assessment;
        },
        ingestSamples: workletMockState.ingestSamples,
        ingestSignalFrame: workletMockState.ingestSignalFrame,
        evaluateSafety: workletMockState.evaluateSafety,
        manualSafetyStop: workletMockState.manualSafetyStop,
        confirmSafetyResume: workletMockState.confirmSafetyResume,
        eraseSafetyFlight: workletMockState.eraseSafetyFlight,
        unplugSlot: workletMockState.unplugSlot,
        loadCompiledProgram: vi.fn(),
        resetTrust: workletMockState.resetTrust,
        readTelemetry: () => workletMockState.telemetry,
        dispose: workletMockState.dispose,
      };
    },
  };
});

class FakeWebSocket {
  static OPEN = 1;
  static instances: FakeWebSocket[] = [];
  readyState = FakeWebSocket.OPEN;
  onopen: (() => void) | null = null;
  onmessage: ((e: { data: string }) => void) | null = null;
  onerror: (() => void) | null = null;
  onclose: (() => void) | null = null;
  sent: string[] = [];
  constructor(public url: string) {
    FakeWebSocket.instances.push(this);
  }
  send(data: string) {
    this.sent.push(data);
  }
  close() {
    this.readyState = 3;
    this.onclose?.();
  }
  emit(obj: unknown) {
    this.onmessage?.({ data: JSON.stringify(obj) });
  }
}

import { calibrationPassportApi } from "@/lib/calibration-passport-api";
import { parsePassport } from "@/lib/calibration-passport-contracts";
import { audioLoopbackFixture, fullPassport } from "@/components/calibration/calibration-fixtures";
import ClosedLoopPage from "./page";

function lastWs() {
  return FakeWebSocket.instances.at(-1)!;
}

beforeAll(async () => { await startRuntime(); });
afterAll(stopRuntime);

beforeEach(() => {
  router.replace.mockReset();
  authState.user = { id: "1", email: "a@b.c", display_name: "Tester" };
  authState.hydrated = true;
  apiMock.token = "tok";
  apiMock.setPreferenceProfile.mockReset().mockResolvedValue({});
  clearLocalPresentationLens();
  toneMock.setBeat.mockReset();
  toneMock.start.mockClear();
  toneMock.dispose.mockReset();
  toneMock.created = 0;
  workletMockState.failMessage = null;
  workletMockState.lastLoopbackCalibration = null;
  workletMockState.lastSinkId = undefined;
  workletMockState.failNonError = false;
  workletMockState.usesSharedArrayBuffer = true;
  workletMockState.assessment = {
    outputLatencyMs: 8,
    totalLatencyMs: 12,
    latencyMeasured: true,
    isBluetoothA2dp: false,
    isMonoDestination: false,
    tier1Admissible: true,
    routeRefusal: "none",
    refusalReason: null,
  };
  workletMockState.telemetry = null;
  workletMockState.onTelemetryCb = null;
  workletMockState.onTrustFaultCb = null;
  workletMockState.setMode.mockReset();
  workletMockState.updateRouteProfile.mockReset();
  workletMockState.ingestSamples.mockReset();
  workletMockState.ingestSignalFrame.mockReset();
  workletMockState.unplugSlot.mockReset();
  workletMockState.resetTrust.mockReset();
  workletMockState.dispose.mockClear();
  FakeWebSocket.instances = [];
  vi.stubGlobal("WebSocket", FakeWebSocket);
});
afterEach(async () => {
  cleanup();
  await waitForRuntimeRequests();
  resetClosedLoopStore();
  vi.unstubAllGlobals();
});

async function startSession(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole("button", { name: "Start session" }));
  await waitFor(() => expect(FakeWebSocket.instances).toHaveLength(1));
  await act(async () => {
    lastWs().onopen?.();
  });
}

describe("ClosedLoopPage", () => {
  it("redirects to /login when there is no user", async () => {
    authState.user = null;
    render(<ClosedLoopPage />);
    expect(router.replace).toHaveBeenCalledWith("/login");
    await settlePage();
  });

  it("waits for hydration before redirecting", async () => {
    authState.user = null;
    authState.hydrated = false;
    render(<ClosedLoopPage />);
    expect(router.replace).not.toHaveBeenCalled();
    expect(screen.getByText("Loading…")).toBeInTheDocument();
    await settlePage();
  });

  it("opens the cookie-authenticated socket with no token in the URL", async () => {
    const user = userEvent.setup();
    render(<ClosedLoopPage />);
    await startSession(user);
    expect(toneMock.created).toBe(1);
    expect(toneMock.start).toHaveBeenCalled();
    expect(lastWs().url).toMatch(/\/ws\/closedloop$/);
    expect(lastWs().url).not.toContain("token");
    // Without a paired sensor the connection drives the server's demonstration loop.
    expect(JSON.parse(lastWs().sent[0])).toEqual({ action: "start", demo: true, command_generation: true });
    expect(await screen.findByRole("button", { name: "Stop session" })).toBeInTheDocument();
  });

  it("retunes the tone and logs on a frequency_update", async () => {
    const user = userEvent.setup();
    render(<ClosedLoopPage />);
    await startSession(user);
    act(() => lastWs().emit({ type: "frequency_update", target_hz: 7.5 }));
    expect(toneMock.setBeat).toHaveBeenCalledWith(7.5);
    expect(await screen.findByText("7.50")).toBeInTheDocument();
    // The adaptation is recorded in the log with its band.
    expect(screen.getAllByText("Theta").length).toBeGreaterThan(0);
  });

  it("surfaces a server error message", async () => {
    const user = userEvent.setup();
    render(<ClosedLoopPage />);
    await startSession(user);
    act(() => lastWs().emit({ type: "error", msg: "Rust engine not available" }));
    expect(await screen.findByText("Rust engine not available")).toBeInTheDocument();
  });

  it("asks for the biometric choice when the socket refuses readings, until one is taken or a session starts", async () => {
    const user = userEvent.setup();
    render(<ClosedLoopPage />);
    await startSession(user);
    const refuse = () =>
      act(() =>
        lastWs().emit({ type: "error", code: "privacy_choice_required", purpose: "PUR-BIOMETRIC", reason: "missing_grant" }),
      );
    refuse();
    const notice = await screen.findByText(/readings need the biometric choice/);
    expect(notice).toHaveAttribute("role", "alert");
    expect(screen.getByRole("link", { name: "privacy page" })).toHaveAttribute("href", "/privacy");
    act(() => lastWs().emit({ type: "ingested", event: null, projection: null }));
    expect(screen.queryByText(/readings need the biometric choice/)).not.toBeInTheDocument();
    // A new session starts without the previous session's notice.
    refuse();
    expect(await screen.findByText(/readings need the biometric choice/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Stop session" }));
    await user.click(screen.getByRole("button", { name: "Start session" }));
    await waitFor(() => expect(FakeWebSocket.instances).toHaveLength(2));
    expect(screen.queryByText(/readings need the biometric choice/)).not.toBeInTheDocument();
  });

  it("ignores messages that are neither a frequency update nor an error", async () => {
    const user = userEvent.setup();
    render(<ClosedLoopPage />);
    await startSession(user);
    act(() => lastWs().emit({ type: "started" }));
    expect(toneMock.setBeat).not.toHaveBeenCalled();
    expect(screen.queryByText("No adaptations yet.")).toBeInTheDocument();
  });

  it("reports a socket error", async () => {
    const user = userEvent.setup();
    render(<ClosedLoopPage />);
    await startSession(user);
    act(() => lastWs().onerror?.());
    expect(await screen.findByText("Connection error")).toBeInTheDocument();
  });

  it("sends a demonstration step with the settings only on each tick", async () => {
    vi.useFakeTimers();
    try {
      render(<ClosedLoopPage />);
      fireEvent.click(screen.getByRole("button", { name: "Start session" }));
      // Flush the async start() (await tone.start) so the socket is created.
      await act(async () => {
        await Promise.resolve();
      });
      act(() => lastWs().onopen?.());
      act(() => vi.advanceTimersByTime(1000));
      const steps = lastWs()
        .sent.map((s) => JSON.parse(s))
        .filter((m) => m.action === "demo_ingest");
      expect(steps).toHaveLength(1);
      expect(Object.keys(steps[0]).sort()).toEqual(["action", "coherence", "step"]);
      expect(steps[0].step).toBe(1);
      // The server's answer names the interval it made, which drives the heart-rate readout.
      act(() => lastWs().emit({ type: "ingested", event: null, source: "synthetic", rr_ms: 1000 }));
      expect(screen.getByText("Sim. HR bpm").previousElementSibling?.textContent).toBe("60");
      // Closing readyState skips demonstration steps on subsequent ticks
      lastWs().readyState = 2;
      act(() => vi.advanceTimersByTime(1000));
      expect(lastWs().sent.filter((s) => JSON.parse(s).action === "demo_ingest")).toHaveLength(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it("reconnects transparently after a transient drop while running", async () => {
    vi.useFakeTimers();
    try {
      render(<ClosedLoopPage />);
      fireEvent.click(screen.getByRole("button", { name: "Start session" }));
      await act(async () => {
        await Promise.resolve();
      });
      act(() => lastWs().onopen?.());
      expect(FakeWebSocket.instances).toHaveLength(1);
      // The server drops the socket; the session should survive it.
      act(() => lastWs().onclose?.());
      expect(screen.getByRole("button", { name: "Stop session" })).toBeInTheDocument();
      act(() => vi.advanceTimersByTime(1000));
      expect(FakeWebSocket.instances).toHaveLength(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it("does not reconnect after an explicit stop", async () => {
    vi.useFakeTimers();
    try {
      render(<ClosedLoopPage />);
      fireEvent.click(screen.getByRole("button", { name: "Start session" }));
      await act(async () => {
        await Promise.resolve();
      });
      act(() => lastWs().onopen?.());
      act(() => fireEvent.click(screen.getByRole("button", { name: "Stop session" })));
      expect(screen.getByRole("button", { name: "Start session" })).toBeInTheDocument();
      act(() => vi.advanceTimersByTime(3000));
      expect(FakeWebSocket.instances).toHaveLength(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it("stops the session and tears the engine down", async () => {
    const user = userEvent.setup();
    render(<ClosedLoopPage />);
    await startSession(user);
    await user.click(screen.getByRole("button", { name: "Stop session" }));
    expect(JSON.parse(lastWs().sent.at(-1)!)).toEqual({ action: "stop" });
    expect(toneMock.dispose).toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Start session" })).toBeInTheDocument();
  });

  it("adjusts the coherence control", async () => {
    render(<ClosedLoopPage />);
    fireEvent.change(screen.getByLabelText("Coherence"), { target: { value: "0.9" } });
    expect(screen.getByText("90%")).toBeInTheDocument();
    await settlePage();
  });

  it("keeps running playback alive across route navigation and disposes on explicit stop or sign-out", async () => {
    const user = userEvent.setup();
    const { unmount } = render(<ClosedLoopPage />);
    await startSession(user);
    unmount();
    expect(toneMock.dispose).not.toHaveBeenCalled();
    act(() => {
      endEveryAudioSession();
    });
    expect(toneMock.dispose).toHaveBeenCalledTimes(1);
  });

  it("pairs a live BLE 0x180D sensor, streams canonical SignalFrames, shows tier, and hot-unplugs", async () => {
    let charListener: ((ev: Event) => void) | null = null;
    let disconnectCount = 0;
    const btMock = {
      requestDevice: async () => ({
        id: "h10",
        name: "Polar H10",
        gatt: {
          connected: true,
          connect: async () => ({
            getPrimaryService: async () => ({
              getCharacteristic: async () => ({
                startNotifications: async function () {
                  return this;
                },
                stopNotifications: async function () {
                  disconnectCount += 1;
                  return this;
                },
                addEventListener: (_t: string, fn: (ev: Event) => void) => {
                  charListener = fn;
                },
                removeEventListener: () => {
                  charListener = null;
                },
              }),
            }),
          }),
          disconnect: () => undefined,
        },
      }),
    };
    vi.stubGlobal("navigator", { bluetooth: btMock });

    const user = userEvent.setup();
    const { unmount } = render(<ClosedLoopPage />);
    await startSession(user);

    await user.click(screen.getByRole("button", { name: "Connect BLE heart rate" }));
    expect(await screen.findByText(/Live HR bpm \(Polar H10\)/)).toBeInTheDocument();
    // The paired sensor feeds the account's own loop, so the connection leaves the demonstration.
    expect(lastWs().sent.map((s) => JSON.parse(s))).toContainEqual({ action: "start", command_generation: true });

    // Send 8-bit BPM without RR, then 16-bit RR packet
    act(() => {
      charListener!({ target: { value: new DataView(new Uint8Array([0x00, 60]).buffer) } } as unknown as Event);
      charListener!({
        target: { value: new DataView(new Uint8Array([0x10, 60, 0x00, 0x04]).buffer) },
      } as unknown as Event);
    });
    const frameIngests = lastWs()
      .sent.map((s) => JSON.parse(s))
      .filter((m) => m.action === "ingest" && m.frame);
    expect(frameIngests).toHaveLength(2);
    expect(frameIngests[1].frame.schema).toBe("fluctara.frame.v1");

    // Emit adaptation without projection channels, then ingested message with live projection
    act(() => {
      lastWs().emit({ type: "adaptation", event: null, projection: null });
      lastWs().emit({
        type: "ingested",
        event: null,
        projection: {
          schema: "fluctara.sensor-projector.v1",
          frame_id: "ble.hr:1",
          stream_id: "ble.hr",
          sample_rate_hz: 1,
          channels: [
            {
              stream_id: "ble.hr",
              channel_index: 0,
              channel_id: "rr0",
              measure_id: "cardiac.rr",
              unit_ucum: "ms",
              resolved_mode: "interval_beat_to_phase",
              phase_rad: 2.1,
              amplitude: 1000,
              omega_rad_s: 6.28,
              quality: 0.91,
              sigma_tau_s: 0.008,
              delta_phi_rad: 0.05,
              latency_s: 0,
              tier: "tier1_sub_cycle_phase_lock",
            },
          ],
        },
      });
    });
    expect(
      await screen.findByText(/Sensor bus: tier1_sub_cycle_phase_lock · φ 2.10 rad · q 91%/),
    ).toBeInTheDocument();

    // A dropped socket reconnects with the sensor still paired, so it starts the account's own loop.
    act(() => lastWs().onclose?.());
    await waitFor(() => expect(FakeWebSocket.instances).toHaveLength(2));
    act(() => lastWs().onopen?.());
    expect(JSON.parse(lastWs().sent[0])).toEqual({
      action: "start",
      command_generation: true,
    });

    // Send 0 BPM packet without RR, and stop session first so offline unplug path is also exercised
    act(() => {
      charListener!({ target: { value: new DataView(new Uint8Array([0x00, 0]).buffer) } } as unknown as Event);
    });
    await user.click(screen.getByRole("button", { name: "Unplug BLE sensor" }));
    expect(disconnectCount).toBe(1);
    const afterUnplug = lastWs().sent.map((s) => JSON.parse(s));
    expect(afterUnplug.slice(-2)).toEqual([
      { action: "unplug_sensor", stream_id: "ble.hr" },
      { action: "start", demo: true, command_generation: true },
    ]);
    // Ticks resume on the demonstration loop the connection has just returned to.
    await waitFor(
      () => expect(lastWs().sent.slice(afterUnplug.length).map((s) => JSON.parse(s).action)).toContain("demo_ingest"),
    );

    // Pair while session is stopped (no active WS), emit packet, then unplug offline
    await user.click(screen.getByRole("button", { name: "Stop session" }));
    await user.click(screen.getByRole("button", { name: "Connect BLE heart rate" }));
    act(() => {
      charListener!({ target: { value: new DataView(new Uint8Array([0x00, 65]).buffer) } } as unknown as Event);
    });
    await user.click(screen.getByRole("button", { name: "Unplug BLE sensor" }));
    expect(disconnectCount).toBe(2);

    // Pair again while idle (stopped): route unmount disconnects idle sensor cleanly
    await user.click(screen.getByRole("button", { name: "Connect BLE heart rate" }));
    await screen.findByRole("button", { name: "Unplug BLE sensor" });
    unmount();
    expect(disconnectCount).toBe(3);
  });

  it("surfaces BLE pairing errors and unavailable navigator.bluetooth", async () => {
    const navObj: Record<string, unknown> = { bluetooth: {} };
    vi.stubGlobal("navigator", navObj);
    const user = userEvent.setup();
    render(<ClosedLoopPage />);

    delete navObj.bluetooth;
    await user.click(screen.getByRole("button", { name: "Connect BLE heart rate" }));
    expect(await screen.findByText("Web Bluetooth is not available in this browser")).toBeInTheDocument();

    navObj.bluetooth = {
      requestDevice: async () => {
        throw "cancelled";
      },
    };
    await user.click(screen.getByRole("button", { name: "Connect BLE heart rate" }));
    expect(await screen.findByText("Could not connect BLE sensor")).toBeInTheDocument();

    navObj.bluetooth = {
      requestDevice: async () => {
        throw new Error("Bluetooth permission denied");
      },
    };
    await user.click(screen.getByRole("button", { name: "Connect BLE heart rate" }));
    expect(await screen.findByText("Bluetooth permission denied")).toBeInTheDocument();
  });

  it("drives SWS PLAS, Theta-Gamma PAC, and 0.1 Hz RSA AudioWorklet modes, A2DP refusal, and trust reset", async () => {
    vi.useFakeTimers();
    try {
      vi.stubGlobal("navigator", {
        bluetooth: {
          requestDevice: async () => ({
            id: "h10-w",
            name: "Polar H10",
            gatt: {
              connected: true,
              connect: async () => ({
                getPrimaryService: async () => ({
                  getCharacteristic: async () => ({
                    startNotifications: async function () {
                      return this;
                    },
                    stopNotifications: async function () {
                      return this;
                    },
                    addEventListener: () => undefined,
                    removeEventListener: () => undefined,
                  }),
                }),
              }),
              disconnect: () => undefined,
            },
          }),
        },
      });
      const { unmount } = render(<ClosedLoopPage />);
      fireEvent.click(screen.getByRole("button", { name: "SWS PLAS (0.85 Hz)" }));
      fireEvent.change(screen.getByLabelText("Audio output route"), {
        target: { value: "bluetooth_a2dp" },
      });

      workletMockState.assessment = {
        outputLatencyMs: 140,
        totalLatencyMs: 144,
        latencyMeasured: true,
        isBluetoothA2dp: true,
        isMonoDestination: true,
        tier1Admissible: false,
        routeRefusal: "bluetooth_a2dp_refused",
        refusalReason:
          "Bluetooth A2DP wireless output introduces variable codec buffering above 40 ms.",
      };
      workletMockState.telemetry = {
        mode: "sws_plas",
        trustState: "off",
        routingTier: "tier1_sub_cycle_phase_lock",
        routeRefusal: "bluetooth_a2dp_refused",
        refusalReason:
          "Bluetooth A2DP wireless output introduces variable codec buffering above 40 ms.",
        sensorPhaseRad: 1.2,
        predictedEarPhaseRad: 1.4,
        sensorQuality: 0.92,
        phaseUncertaintyRad: 0.05,
        kuramotoOrderR: 0.78,
        totalLatencyMs: 144,
        actuationLatencyMs: 2.67,
        plasBurstCount: 3,
        envelopeGain: 0,
        effectiveRhythmHz: 0.85,
        renderedFrames: 1024,
        ingestedPackets: 8,
      };

      fireEvent.click(screen.getByRole("button", { name: "Start session" }));
      await act(async () => {
        await Promise.resolve();
      });
      // Local WebAssembly AudioWorklet runs with zero /ws/closedloop socket dependency
      expect(FakeWebSocket.instances).toHaveLength(0);
      // First pump with null telemetry (routeAssessment refusal fallback), then populated telemetry
      const initialTel = workletMockState.telemetry;
      workletMockState.telemetry = null;
      act(() => vi.advanceTimersByTime(40));
      expect(screen.getByRole("alert").textContent).toMatch(/Bluetooth A2DP/);
      // A delayed frame from the previous route must not obscure the active refusal.
      workletMockState.telemetry = {
        ...initialTel,
        routeRefusal: "route_latency_unmeasured",
        refusalReason: "Previous output latency unmeasured",
      };
      act(() => vi.advanceTimersByTime(READING_SHOWN_MS));

      expect(workletMockState.ingestSamples).toHaveBeenCalledWith(
        expect.objectContaining({ slotIdx: 0, sampleRateHz: 250 }),
      );
      expect(screen.getByRole("alert").textContent).toMatch(/Bluetooth A2DP/);
      expect(screen.getByText(/Mono audio destination detected/)).toBeInTheDocument();
      expect(screen.getByText("SAB ring", { exact: false })).toBeInTheDocument();
      expect(screen.getByText("3")).toBeInTheDocument();

      // Simulate ring-overflow trust fault alert (singular & plural wording), then reset latched OFF trust gate
      act(() =>
        workletMockState.onTrustFaultCb?.({
          reason: "ring_overflow",
          droppedSlots: 1,
          totalDroppedSlots: 1,
        }),
      );
      expect(screen.getByText(/dropped 1 packet \(ring_overflow\)/)).toBeInTheDocument();
      act(() =>
        workletMockState.onTrustFaultCb?.({
          reason: "ring_overflow",
          droppedSlots: 2,
          totalDroppedSlots: 3,
        }),
      );
      expect(screen.getByText(/dropped 3 packets \(ring_overflow\)/)).toBeInTheDocument();

      // Reset latched OFF trust gate
      fireEvent.click(screen.getByRole("button", { name: "Reset trust gate" }));
      expect(workletMockState.resetTrust).toHaveBeenCalledTimes(1);
      expect(screen.queryByText(/ring_overflow/)).not.toBeInTheDocument();

      // Switch live to Theta-Gamma PAC and Buffered 65 ms route, then Wired route
      fireEvent.click(screen.getByRole("button", { name: "EEG θ–γ PAC (6→40 Hz)" }));
      expect(workletMockState.setMode).toHaveBeenCalledWith("theta_gamma_pac");
      fireEvent.change(screen.getByLabelText("Audio output route"), {
        target: { value: "high_latency_wired" },
      });
      fireEvent.change(screen.getByLabelText("Audio output route"), {
        target: { value: "wired" },
      });
      expect(workletMockState.updateRouteProfile).toHaveBeenCalledTimes(2);

      workletMockState.telemetry = {
        ...workletMockState.telemetry!,
        mode: "theta_gamma_pac",
        trustState: "admit",
        routeRefusal: "none",
        refusalReason: null,
        envelopeGain: 0.65,
        effectiveRhythmHz: 6.0,
      };
      act(() => workletMockState.onTelemetryCb?.(workletMockState.telemetry!));
      act(() => vi.advanceTimersByTime(READING_SHOWN_MS));
      expect(workletMockState.ingestSamples).toHaveBeenCalledWith(
        expect.objectContaining({ slotIdx: 1, sampleRateHz: 250 }),
      );
      expect(screen.getByText("65%")).toBeInTheDocument();

      // Switch live to 0.1 Hz RSA baroreflex and pump RR interval
      fireEvent.click(screen.getByRole("button", { name: "0.1 Hz RSA" }));
      expect(workletMockState.setMode).toHaveBeenCalledWith("rsa_baroreflex");
      act(() => vi.advanceTimersByTime(1000));
      expect(workletMockState.ingestSamples).toHaveBeenCalledWith(
        expect.objectContaining({ slotIdx: 2, sampleRateHz: 1 }),
      );

      // Explicit Stop disposes local worklet cleanly
      fireEvent.click(screen.getByRole("button", { name: "Stop session" }));
      expect(workletMockState.dispose).toHaveBeenCalledTimes(1);

      // Restart with MessagePort fallback (usesSharedArrayBuffer = false) + paired BLE sensor (skips synthetic pump)
      workletMockState.usesSharedArrayBuffer = false;
      fireEvent.click(screen.getByRole("button", { name: "Start session" }));
      await act(async () => {
        await Promise.resolve();
      });
      expect(FakeWebSocket.instances).toHaveLength(0);
      fireEvent.click(screen.getByRole("button", { name: "Connect BLE heart rate" }));
      await act(async () => {
        for (let k = 0; k < 8; k += 1) await Promise.resolve();
      });
      expect(screen.getByRole("button", { name: "Unplug BLE sensor" })).toBeInTheDocument();
      workletMockState.ingestSamples.mockClear();
      act(() => vi.advanceTimersByTime(READING_SHOWN_MS));
      expect(workletMockState.ingestSamples).not.toHaveBeenCalled();
      expect(screen.getByText("Worklet (Port)")).toBeInTheDocument();

      // Navigating away keeps worklet active; sign-out disposes cleanly
      unmount();
      expect(workletMockState.dispose).toHaveBeenCalledTimes(1);
      act(() => endEveryAudioSession());
      expect(workletMockState.dispose).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it("handles AudioWorklet startup failures cleanly", async () => {
    const user = userEvent.setup();
    render(<ClosedLoopPage />);
    await user.click(screen.getByRole("button", { name: "EEG θ–γ PAC (6→40 Hz)" }));

    workletMockState.failMessage = "Could not load closed-loop WebAssembly module (HTTP 503)";
    await user.click(screen.getByRole("button", { name: "Start session" }));
    expect(await screen.findByText(/HTTP 503/)).toBeInTheDocument();
    expect(FakeWebSocket.instances).toHaveLength(0);

    workletMockState.failMessage = null;
    workletMockState.failNonError = true;
    await user.click(screen.getByRole("button", { name: "Start session" }));
    expect(
      await screen.findByText("Could not start WebAssembly AudioWorklet engine"),
    ).toBeInTheDocument();
  });

  it("loads saved CalibrationPassport audio_loopback and forwards it into startClosedLoopWorkletSession", async () => {
    const passport = parsePassport({
      ...fullPassport(),
      components: { ...(fullPassport().components as Record<string, unknown>), audio_loopback: audioLoopbackFixture() },
    });
    vi.spyOn(calibrationPassportApi, "read").mockResolvedValueOnce(passport);
    render(<ClosedLoopPage />);
    await waitFor(() => expect(calibrationPassportApi.read).toHaveBeenCalledTimes(1));
    await userEvent.click(screen.getByRole("button", { name: "SWS PLAS (0.85 Hz)" }));
    await userEvent.click(screen.getByRole("button", { name: "Start session" }));
    await waitFor(() =>
      expect(workletMockState.lastLoopbackCalibration).toEqual(passport.components.audio_loopback),
    );
  });


  it("ignores a calibration passport response arriving after unmount and handles null passports", async () => {
    let resolveLate!: (v: ReturnType<typeof parsePassport> | null) => void;
    vi.spyOn(calibrationPassportApi, "read").mockReturnValueOnce(
      new Promise((resolve) => {
        resolveLate = resolve;
      }),
    );
    const view = render(<ClosedLoopPage />);
    view.unmount();
    await act(async () => {
      resolveLate(null);
    });

    vi.spyOn(calibrationPassportApi, "read").mockResolvedValueOnce(null);
    render(<ClosedLoopPage />);
    await waitFor(() => expect(calibrationPassportApi.read).toHaveBeenCalledTimes(2));
  });

  it("gates instrumentation panel, reports Not running before start, and preserves active session across lens toggle", async () => {
    const user = userEvent.setup();
    render(<ClosedLoopPage />);

    // Contemplative default: EvidencePill visible, instrumentation panel hidden
    expect(document.querySelector("[data-evidence]")).toBeInTheDocument();
    expect(screen.queryByTestId("closedloop-instrumentation-panel")).not.toBeInTheDocument();

    // Switch to Instrumentation BEFORE running: Trust gate must say "Not running" (never "Nominal")
    await user.click(screen.getByRole("radio", { name: "Instrumentation" }));
    const panel = screen.getByTestId("closedloop-instrumentation-panel");
    expect(panel).toBeInTheDocument();
    expect(panel).toHaveTextContent("Standby");
    expect(panel).toHaveTextContent("Not running");
    expect(panel).toHaveTextContent("Wired default (no override)");
    expect(panel).toHaveTextContent("Sensor quality");
    expect(panel).toHaveTextContent("SNR");
    expect(panel).not.toHaveTextContent("Sensor quality / SNR");
    expect(panel).not.toHaveTextContent("Nominal");

    // Start live session and switch Contemplative <-> Instrumentation mid-session without stopping tone
    await user.click(screen.getByRole("button", { name: "Start session" }));
    act(() => lastWs().onopen?.());
    expect(panel).toHaveTextContent("Server macro active");
    expect(panel).toHaveTextContent("Macro rules only");
    await user.click(screen.getByRole("radio", { name: "Contemplative" }));
    expect(screen.queryByTestId("closedloop-instrumentation-panel")).not.toBeInTheDocument();
    expect(document.querySelector("[data-evidence]")).toBeInTheDocument();
    expect(toneMock.stop).not.toHaveBeenCalled();
    expect(toneMock.dispose).not.toHaveBeenCalled();

    await user.click(screen.getByRole("radio", { name: "Instrumentation" }));
    expect(screen.getByTestId("closedloop-instrumentation-panel")).toHaveTextContent("Server macro active");
    expect(toneMock.stop).not.toHaveBeenCalled();
  });

  it("reports worklet route refusal and sensor trust state independently without conflating configured presets", async () => {
    const { closedLoopRouteEligibilityLabel, closedLoopTrustGateLabel } = await import("@/lib/cockpit-readiness");
    const btRefusedTelemetry = {
      mode: "sws_plas" as const,
      trustState: "admit" as const,
      routingTier: "tier2_macro_control" as const,
      routeRefusal: "bluetooth_a2dp_refused" as const,
      refusalReason: "Bluetooth A2DP refused for SWS PLAS",
      sensorPhaseRad: 0,
      predictedEarPhaseRad: 0,
      sensorQuality: 0.92,
      phaseUncertaintyRad: 0.1,
      kuramotoOrderR: 0.78,
      totalLatencyMs: 140,
      actuationLatencyMs: 2.67,
      plasBurstCount: 0,
      envelopeGain: 0,
      effectiveRhythmHz: 0.85,
      renderedFrames: 128,
      ingestedPackets: 10,
    };
    expect(
      closedLoopRouteEligibilityLabel({
        running: true,
        engineChoice: "sws_plas",
        error: null,
        workletTelemetry: btRefusedTelemetry,
        routeAssessment: null,
      }),
    ).toBe("Refused (bluetooth a2dp refused)");
    expect(
      closedLoopTrustGateLabel({
        running: true,
        engineChoice: "sws_plas",
        error: null,
        trustFault: null,
        workletTelemetry: btRefusedTelemetry,
      }),
    ).toBe("Admit");
    expect(
      closedLoopTrustGateLabel({
        running: true,
        engineChoice: "sws_plas",
        error: null,
        trustFault: null,
        workletTelemetry: { ...btRefusedTelemetry, trustState: "hold" },
      }),
    ).toBe("Hold (safety gate)");
    expect(
      closedLoopTrustGateLabel({
        running: true,
        engineChoice: "sws_plas",
        error: null,
        trustFault: null,
        workletTelemetry: { ...btRefusedTelemetry, trustState: "off" },
      }),
    ).toBe("Latched off");
  });

  it("mounts the globalised somatic tactile stem panel with per-session screening on /closedloop", async () => {
    const origMedia = navigator.mediaDevices;
    const origAC = globalThis.AudioContext;
    class FakeAudioContext {
      destination = { maxChannelCount: 4 };
      setSinkId() { return Promise.resolve(); }
      close = vi.fn().mockResolvedValue(undefined);
    }
    vi.stubGlobal("AudioContext", FakeAudioContext);
    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: {
        enumerateDevices: vi.fn().mockResolvedValue([
          { kind: "audiooutput", deviceId: "mat-1", label: "Vibroacoustic Mat" },
        ]),
      },
    });
    try {
      render(<ClosedLoopPage />);
      expect(screen.getByRole("heading", { name: /Body-worn tactile stem/i })).toBeVisible();
      expect(screen.getAllByRole("checkbox")).toHaveLength(4);
      expect(screen.getByRole("button", { name: "Start tactile stem" })).toBeDisabled();
      await settlePage();
    } finally {
      Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: origMedia });
      vi.stubGlobal("AudioContext", origAC);
    }
  });

  it("negotiates command_generation on start and applies frequency_update only after accepted command_ack", async () => {
    const user = userEvent.setup();
    render(<ClosedLoopPage />);
    await startSession(user);

    // Shipped page negotiates command_generation: true on its real start path.
    expect(lastWs().sent.map((s) => JSON.parse(s))).toContainEqual({
      action: "start",
      demo: true,
      command_generation: true,
    });

    act(() => lastWs().emit({ type: "started", command_generation: 3 }));
    toneMock.setBeat.mockClear();

    // Tagged frequency_update does NOT apply setBeat before server confirms command_ack.
    act(() =>
      lastWs().emit({ type: "frequency_update", target_hz: 11.25, command_generation: 3 }),
    );
    expect(toneMock.setBeat).not.toHaveBeenCalled();
    expect(lastWs().sent.map((s) => JSON.parse(s))).toContainEqual({
      action: "command_ack",
      command_generation: 3,
      command_id: 1,
      target_hz: 11.25,
    });

    // Server confirms active generation -> NOW setBeat applies.
    act(() =>
      lastWs().emit({
        type: "command_ack",
        accepted: true,
        command_generation: 3,
        target_hz: 11.25,
      }),
    );
    expect(toneMock.setBeat).toHaveBeenCalledTimes(1);
    expect(toneMock.setBeat).toHaveBeenCalledWith(11.25);
  });

  it("never applies setBeat when remote stop races in-flight frequency_update before ack commit", async () => {
    const user = userEvent.setup();
    render(<ClosedLoopPage />);
    await startSession(user);

    act(() => lastWs().emit({ type: "started", command_generation: 7 }));
    toneMock.setBeat.mockClear();
    toneMock.dispose.mockClear();

    // Exact BE boundary order: frequency_update arrives first, then revoking stopped + rejected ack.
    act(() =>
      lastWs().emit({ type: "frequency_update", target_hz: 12.5, command_generation: 7 }),
    );
    expect(toneMock.setBeat).not.toHaveBeenCalled();
    expect(lastWs().sent.map((s) => JSON.parse(s))).toContainEqual({
      action: "command_ack",
      command_generation: 7,
      command_id: 1,
      target_hz: 12.5,
    });

    act(() =>
      lastWs().emit({
        type: "stopped",
        command_generation: 8,
        revoked_generation: 7,
        reason: "stopped_during_dispatch",
      }),
    );
    act(() =>
      lastWs().emit({
        type: "command_ack",
        accepted: false,
        command_generation: 8,
      }),
    );

    // Zero stale retunes ever reached WebAudio; tone was disposed and session halted.
    expect(toneMock.setBeat).not.toHaveBeenCalled();
    expect(toneMock.dispose).toHaveBeenCalledTimes(1);
    expect(await screen.findByRole("button", { name: "Start session" })).toBeInTheDocument();

    // Subsequent stale frame after stop is also ignored with no ack emitted.
    const sentBefore = lastWs().sent.length;
    act(() =>
      lastWs().emit({ type: "frequency_update", target_hz: 14.0, command_generation: 7 }),
    );
    expect(toneMock.setBeat).not.toHaveBeenCalled();
    expect(lastWs().sent.length).toBe(sentBefore);
  });

  it("ignores mismatched-generation frequency_update while another generation is active", async () => {
    const user = userEvent.setup();
    render(<ClosedLoopPage />);
    await startSession(user);

    act(() => lastWs().emit({ type: "started", command_generation: 5 }));
    toneMock.setBeat.mockClear();
    act(() =>
      lastWs().emit({ type: "frequency_update", target_hz: 14.0, command_generation: 4 }),
    );
    expect(toneMock.setBeat).not.toHaveBeenCalled();
  });

  it("correlates overlapping proposals in the same generation so an older ack never erases a newer pending target", async () => {
    const user = userEvent.setup();
    render(<ClosedLoopPage />);
    await startSession(user);

    act(() => lastWs().emit({ type: "started", command_generation: 3 }));
    toneMock.setBeat.mockClear();

    // Deliver two overlapping frequency proposals in generation 3 before either ack returns.
    act(() =>
      lastWs().emit({ type: "frequency_update", target_hz: 8.0, command_generation: 3 }),
    );
    act(() =>
      lastWs().emit({ type: "frequency_update", target_hz: 9.0, command_generation: 3 }),
    );

    // Zero early retunes before server confirmation; both proposals queued distinct command_ids.
    expect(toneMock.setBeat).not.toHaveBeenCalled();
    const ackRequests = lastWs()
      .sent.map((raw) => JSON.parse(raw) as { action?: string; command_generation?: number; command_id?: number; target_hz?: number })
      .filter((m) => m.action === "command_ack");
    expect(ackRequests).toHaveLength(2);
    expect(ackRequests[0].target_hz).toBe(8.0);
    expect(ackRequests[1].target_hz).toBe(9.0);
    expect(typeof ackRequests[0].command_id).toBe("number");
    expect(typeof ackRequests[1].command_id).toBe("number");
    expect(ackRequests[1].command_id!).toBeGreaterThan(ackRequests[0].command_id!);

    // Deliver accepted replies in FIFO order (both with explicit command_id echo).
    act(() =>
      lastWs().emit({
        type: "command_ack",
        accepted: true,
        command_generation: 3,
        command_id: ackRequests[0].command_id,
        target_hz: 8.0,
      }),
    );
    act(() =>
      lastWs().emit({
        type: "command_ack",
        accepted: true,
        command_generation: 3,
        command_id: ackRequests[1].command_id,
        target_hz: 9.0,
      }),
    );
    expect(toneMock.setBeat).toHaveBeenNthCalledWith(1, 8.0);
    expect(toneMock.setBeat).toHaveBeenNthCalledWith(2, 9.0);
    expect(toneMock.setBeat).toHaveBeenLastCalledWith(9.0);
  });

  it("correlates overlapping proposals even without command_id echo and ignores late out-of-order acks", async () => {
    const user = userEvent.setup();
    render(<ClosedLoopPage />);
    await startSession(user);

    act(() => lastWs().emit({ type: "started", command_generation: 4 }));
    toneMock.setBeat.mockClear();

    // Case A: server replies omit command_id (target_hz fallback correlation).
    act(() =>
      lastWs().emit({ type: "frequency_update", target_hz: 8.0, command_generation: 4 }),
    );
    act(() =>
      lastWs().emit({ type: "frequency_update", target_hz: 9.0, command_generation: 4 }),
    );
    expect(toneMock.setBeat).not.toHaveBeenCalled();

    act(() =>
      lastWs().emit({ type: "command_ack", accepted: true, command_generation: 4, target_hz: 8.0 }),
    );
    act(() =>
      lastWs().emit({ type: "command_ack", accepted: true, command_generation: 4, target_hz: 9.0 }),
    );
    expect(toneMock.setBeat).toHaveBeenLastCalledWith(9.0);

    // Case B: newer command ack arrives first; late older ack must not regress the beat frequency.
    toneMock.setBeat.mockClear();
    act(() =>
      lastWs().emit({ type: "frequency_update", target_hz: 7.5, command_generation: 4 }),
    );
    act(() =>
      lastWs().emit({ type: "frequency_update", target_hz: 10.5, command_generation: 4 }),
    );
    const ackRequests = lastWs()
      .sent.map((raw) => JSON.parse(raw) as { action?: string; command_id?: number; target_hz?: number })
      .filter((m) => m.action === "command_ack")
      .slice(-2);

    act(() =>
      lastWs().emit({
        type: "command_ack",
        accepted: true,
        command_generation: 4,
        command_id: ackRequests[1].command_id,
        target_hz: 10.5,
      }),
    );
    act(() =>
      lastWs().emit({
        type: "command_ack",
        accepted: true,
        command_generation: 4,
        command_id: ackRequests[0].command_id,
        target_hz: 7.5,
      }),
    );
    expect(toneMock.setBeat).toHaveBeenCalledTimes(1);
    expect(toneMock.setBeat).toHaveBeenCalledWith(10.5);
  });

  it("halts on an untagged or suppressing stop frame and ignores acknowledgements that arrive after it", async () => {
    const user = userEvent.setup();
    render(<ClosedLoopPage />);
    await startSession(user);

    act(() => lastWs().emit({ type: "started", command_generation: 2 }));
    act(() =>
      lastWs().emit({ type: "frequency_update", target_hz: 8.5, command_generation: 2 }),
    );
    toneMock.setBeat.mockClear();
    toneMock.dispose.mockClear();

    // A stop frame without its own generation still records the suppressed one and halts.
    act(() => lastWs().emit({ type: "stopped", suppressed_generation: 5 }));
    expect(toneMock.dispose).toHaveBeenCalledTimes(1);
    expect(await screen.findByRole("button", { name: "Start session" })).toBeInTheDocument();

    // A repeated stop finds no demonstration timer left and stays harmless.
    act(() => lastWs().emit({ type: "stopped" }));

    // The pending proposal's acknowledgement arrives after the stop: nothing is retuned.
    act(() =>
      lastWs().emit({
        type: "command_ack",
        accepted: true,
        command_generation: 2,
        command_id: 1,
        target_hz: 8.5,
      }),
    );
    expect(toneMock.setBeat).not.toHaveBeenCalled();
  });

  it("applies only an acknowledgement that matches a pending proposal of the live generation", async () => {
    const user = userEvent.setup();
    render(<ClosedLoopPage />);
    await startSession(user);

    act(() => lastWs().emit({ type: "started", command_generation: 3 }));
    act(() =>
      lastWs().emit({ type: "frequency_update", target_hz: 9.0, command_generation: 3 }),
    );
    toneMock.setBeat.mockClear();

    // An acknowledgement for a command this page never sent changes nothing.
    act(() =>
      lastWs().emit({
        type: "command_ack",
        accepted: true,
        command_generation: 3,
        command_id: 99,
        target_hz: 9.0,
      }),
    );
    // Neither does one that names no generation at all.
    act(() => lastWs().emit({ type: "command_ack", accepted: true, command_id: 1 }));
    expect(toneMock.setBeat).not.toHaveBeenCalled();

    // The matching acknowledgement applies the proposal's own target when the reply omits it.
    act(() =>
      lastWs().emit({ type: "command_ack", accepted: true, command_generation: 3, command_id: 1 }),
    );
    expect(toneMock.setBeat).toHaveBeenCalledTimes(1);
    expect(toneMock.setBeat).toHaveBeenCalledWith(9.0);
    expect(screen.queryByText("No adaptations yet.")).not.toBeInTheDocument();
  });

  it("adopts the generation of an update that precedes the started frame and holds acks while the socket is closing", async () => {
    const user = userEvent.setup();
    render(<ClosedLoopPage />);
    await startSession(user);
    toneMock.setBeat.mockClear();

    // No started frame yet: the first tagged update fixes the live generation.
    act(() =>
      lastWs().emit({ type: "frequency_update", target_hz: 10.0, command_generation: 6 }),
    );
    expect(lastWs().sent.map((raw) => JSON.parse(raw))).toContainEqual({
      action: "command_ack",
      command_generation: 6,
      command_id: 1,
      target_hz: 10.0,
    });
    // An update for any other generation is now ignored.
    act(() =>
      lastWs().emit({ type: "frequency_update", target_hz: 11.0, command_generation: 7 }),
    );

    // While the socket is closing, a proposal is queued but no acknowledgement is sent.
    lastWs().readyState = 2;
    const sentBefore = lastWs().sent.length;
    act(() =>
      lastWs().emit({ type: "frequency_update", target_hz: 12.0, command_generation: 6 }),
    );
    expect(lastWs().sent.length).toBe(sentBefore);

    // A message of an unknown type is ignored without touching the tone.
    act(() => lastWs().emit({ type: "heartbeat" }));
    expect(toneMock.setBeat).not.toHaveBeenCalled();
  });

  it("drops the pending proposals of a rejected generation so its later acknowledgements never apply", async () => {
    const user = userEvent.setup();
    render(<ClosedLoopPage />);
    await startSession(user);

    act(() => lastWs().emit({ type: "started", command_generation: 4 }));
    act(() =>
      lastWs().emit({ type: "frequency_update", target_hz: 7.0, command_generation: 4 }),
    );
    toneMock.setBeat.mockClear();

    // The server refuses generation 4 while its proposal is still pending.
    act(() => lastWs().emit({ type: "command_ack", accepted: false, command_generation: 4 }));
    act(() =>
      lastWs().emit({
        type: "command_ack",
        accepted: true,
        command_generation: 4,
        command_id: 1,
        target_hz: 7.0,
      }),
    );
    expect(toneMock.setBeat).not.toHaveBeenCalled();
  });

  it("locks the switch between the server macro and the local engine while a session is starting", async () => {
    const user = userEvent.setup();
    render(<ClosedLoopPage />);
    await user.click(screen.getByRole("button", { name: "Server macro" }));
    await user.click(screen.getByRole("button", { name: "Start session" }));
    // The socket has not opened, so the session is starting, not yet running.
    expect(await screen.findByRole("button", { name: "Stop session" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "SWS PLAS (0.85 Hz)" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Server macro" })).toBeEnabled();
  });

  it("shows Stop session immediately while server_macro is connecting before socket open", async () => {
    const user = userEvent.setup();
    render(<ClosedLoopPage />);
    await user.click(screen.getByRole("button", { name: "Server macro" }));
    await user.click(screen.getByRole("button", { name: "Start session" }));

    // Even before FakeWebSocket opens, the page offers Stop session instead of Start session.
    const stopButton = await screen.findByRole("button", { name: "Stop session" });
    expect(stopButton).toBeInTheDocument();
    await user.click(stopButton);
    expect(await screen.findByRole("button", { name: "Start session" })).toBeInTheDocument();
  });

  it("defaults to the local worklet engine when cross-origin isolated and states the Tier-1 boundary", async () => {
    class IsolatedAudioContext {}
    class IsolatedAudioWorkletNode {}
    vi.stubGlobal("crossOriginIsolated", true);
    vi.stubGlobal("AudioContext", IsolatedAudioContext);
    vi.stubGlobal("AudioWorkletNode", IsolatedAudioWorkletNode);
    render(<ClosedLoopPage />);
    expect(screen.getByRole("status")).toHaveTextContent(
      "Local WebAssembly AudioWorklet default (cross-origin isolated)",
    );
    expect(screen.getByRole("button", { name: "0.1 Hz RSA" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText(/40 ms/, { selector: "p.mt-1\\.5" })).toBeInTheDocument();
    await settlePage();
  });

  it("names why it falls back to the server macro when the page is not cross-origin isolated", async () => {
    vi.stubGlobal("crossOriginIsolated", false);
    render(<ClosedLoopPage />);
    expect(screen.getByRole("status")).toHaveTextContent(
      "Server macro fallback: cross-origin isolation (COOP/COEP) is not active in this browser context.",
    );
    expect(screen.getByRole("button", { name: "Server macro" })).toHaveAttribute("aria-pressed", "true");
    await settlePage();
  });

  it("lists concrete output sinks, pins the chosen one for the worklet, and re-lists on devicechange", async () => {
    let devices: Array<{ kind: string; deviceId: string; label: string }> = [
      { kind: "audiooutput", deviceId: "default", label: "System default" },
      { kind: "audiooutput", deviceId: "usb-1", label: "USB DAC" },
      { kind: "audiooutput", deviceId: "hdmi-2", label: "HDMI Monitor" },
      { kind: "audioinput", deviceId: "mic-1", label: "Microphone" },
    ];
    let failListing = false;
    const listeners = new Set<() => void>();
    const mediaDevices = {
      enumerateDevices: vi.fn(async () => {
        if (failListing) throw new Error("permission revoked");
        return devices;
      }),
      addEventListener: vi.fn((_type: string, fn: () => void) => listeners.add(fn)),
      removeEventListener: vi.fn((_type: string, fn: () => void) => listeners.delete(fn)),
    };
    vi.stubGlobal("navigator", { mediaDevices });
    const user = userEvent.setup();
    const view = render(<ClosedLoopPage />);

    // The server macro needs no pinned sink, so the selector shows only for worklet engines.
    expect(screen.queryByLabelText("Pinned audio output sink")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "SWS PLAS (0.85 Hz)" }));
    const select = await screen.findByLabelText("Pinned audio output sink");
    expect([...select.querySelectorAll("option")].map((o) => o.textContent)).toEqual([
      "USB DAC",
      "HDMI Monitor",
    ]);
    expect(select).toHaveValue("usb-1");

    await user.selectOptions(select, "hdmi-2");
    await user.click(screen.getByRole("button", { name: "Start session" }));
    await waitFor(() => expect(workletMockState.lastSinkId).toBe("hdmi-2"));
    // A running worklet re-assesses its route when the sink changes.
    await user.selectOptions(screen.getByLabelText("Pinned audio output sink"), "usb-1");
    expect(workletMockState.updateRouteProfile).toHaveBeenLastCalledWith(
      expect.objectContaining({ sinkId: "usb-1", sinkLabel: "USB DAC" }),
    );

    // Unplugging the chosen sink moves the choice to a listed one.
    devices = devices.filter((d) => d.deviceId !== "usb-1");
    await act(async () => {
      for (const fn of listeners) fn();
    });
    expect(screen.getByLabelText("Pinned audio output sink")).toHaveValue("hdmi-2");

    // A listing the browser refuses leaves no sink to pin.
    failListing = true;
    await act(async () => {
      for (const fn of listeners) fn();
    });
    expect(screen.queryByLabelText("Pinned audio output sink")).not.toBeInTheDocument();

    view.unmount();
    expect(mediaDevices.removeEventListener).toHaveBeenCalledWith("devicechange", expect.any(Function));
    expect(listeners.size).toBe(0);
  });

  it("keeps output delay unmeasured when only the render quantum is known", async () => {
    const { assessAudioRouteLatency } = await import("@/lib/closedloop-worklet-engine");
    workletMockState.assessment = assessAudioRouteLatency({
      sampleRateHz: 48_000, baseLatencyS: 0, outputLatencyS: 0, sensorLatencyMs: 4,
    });
    expect(workletMockState.assessment.outputLatencyMs).toBeGreaterThan(0);
    const user = userEvent.setup();
    render(<ClosedLoopPage />);
    await user.click(screen.getByRole("radio", { name: "Instrumentation" }));
    await user.click(screen.getByRole("button", { name: "0.1 Hz RSA" }));
    await user.click(screen.getByRole("button", { name: "Start session" }));
    await screen.findByRole("button", { name: "Stop session" });
    await settlePage();
    const panel = screen.getByTestId("closedloop-instrumentation-panel");
    expect(panel).not.toHaveTextContent("2.7 ms");
    const reading = screen.getByText("Measured latency").nextElementSibling;
    expect(reading?.textContent).toBe("Unmeasured");
  });

  it("shows live worklet coherence and sensor quality in the instrumentation lens", async () => {
    vi.useFakeTimers();
    try {
      render(<ClosedLoopPage />);
      fireEvent.click(screen.getByRole("radio", { name: "Instrumentation" }));
      fireEvent.click(screen.getByRole("button", { name: "0.1 Hz RSA" }));
      workletMockState.telemetry = {
        mode: "rsa_baroreflex",
        trustState: "admit",
        routingTier: "tier2_macro_control",
        routeRefusal: "none",
        refusalReason: null,
        sensorPhaseRad: 0.4,
        predictedEarPhaseRad: 0.5,
        sensorQuality: 0.87,
        phaseUncertaintyRad: 0.05,
        kuramotoOrderR: 0.64,
        totalLatencyMs: 12,
        actuationLatencyMs: 1.25,
        plasBurstCount: 0,
        envelopeGain: 0.5,
        effectiveRhythmHz: 0.1,
        renderedFrames: 512,
        ingestedPackets: 4,
      };
      fireEvent.click(screen.getByRole("button", { name: "Start session" }));
      await act(async () => {
        await Promise.resolve();
      });
      act(() => vi.advanceTimersByTime(READING_SHOWN_MS));
      const panel = screen.getByTestId("closedloop-instrumentation-panel");
      expect(panel).toHaveTextContent("0.64");
      expect(panel).toHaveTextContent("87%");
      expect(panel).toHaveTextContent("8.0 ms (output)");
      expect(panel).toHaveTextContent("1.25 ms (worklet)");
      workletMockState.telemetry = null;
      act(() => vi.advanceTimersByTime(READING_SHOWN_MS));
      expect(panel).not.toHaveTextContent("1.25 ms (worklet)");
      expect(panel).not.toHaveTextContent("87%");
    } finally {
      vi.useRealTimers();
    }
  });

  it("pairs and unplugs a WebSerial sensor from the page", async () => {
    const close = vi.fn().mockResolvedValue(undefined);
    const port = {
      open: vi.fn().mockResolvedValue(undefined),
      close,
      readable: new ReadableStream<Uint8Array>(),
    };
    vi.stubGlobal("navigator", { serial: { requestPort: vi.fn().mockResolvedValue(port) } });
    const user = userEvent.setup();
    render(<ClosedLoopPage />);
    await user.click(screen.getByRole("button", { name: "Connect WebSerial sensor" }));
    const unplug = await screen.findByRole("button", { name: "Unplug WebSerial sensor" });
    await user.click(unplug);
    expect(await screen.findByRole("button", { name: "Connect WebSerial sensor" })).toBeEnabled();
    await waitFor(() => expect(close).toHaveBeenCalled());
  });
  it("drops an output-sink listing the browser refuses after the page is gone", async () => {
    let refuse!: (err: Error) => void;
    const mediaDevices = {
      enumerateDevices: vi.fn(
        () =>
          new Promise<never>((_resolve, reject) => {
            refuse = reject;
          }),
      ),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    };
    vi.stubGlobal("navigator", { mediaDevices });
    const listed = [{ deviceId: "usb-1", label: "USB DAC", concrete: true }];
    act(() => setClosedLoopOutputSinks(listed));
    const { result } = renderHook(() => useClosedLoopStore());
    const view = render(<ClosedLoopPage />);
    await waitFor(() => expect(mediaDevices.enumerateDevices).toHaveBeenCalled());
    view.unmount();
    await act(async () => {
      refuse(new Error("permission revoked"));
      await Promise.resolve();
    });
    // A mounted page would clear the list on a refusal; a page that is gone leaves it as it was.
    expect(result.current.outputSinks).toEqual(listed);
  });

  it("wires Safety stop, Confirm resume, Erase safety record and safety telemetry status on a local worklet run", async () => {
    const user = userEvent.setup();
    render(<ClosedLoopPage />);
    await user.click(screen.getByRole("button", { name: "0.1 Hz RSA" }));
    await user.click(screen.getByRole("button", { name: "Start session" }));

    expect(await screen.findByRole("button", { name: "Safety stop" })).toBeInTheDocument();
    expect(screen.getByTestId("safety-dose-status")).toHaveTextContent("waiting for sensor signal");
    expect(screen.queryByRole("button", { name: "Confirm resume" })).not.toBeInTheDocument();

    workletMockState.manualSafetyStop.mockClear();
    workletMockState.confirmSafetyResume.mockClear();
    workletMockState.eraseSafetyFlight.mockClear();

    await user.click(screen.getByRole("button", { name: "Safety stop" }));
    expect(workletMockState.manualSafetyStop).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole("button", { name: "Erase safety record" }));
    expect(workletMockState.eraseSafetyFlight).toHaveBeenCalledTimes(1);

    act(() => {
      workletMockState.onSafetyCb?.({
        optical: 0,
        audio: 0.5,
        haptic: 0.5,
        state: "grounding_ramp",
        resumed: false,
        flightEntry: null,
      });
    });
    expect(screen.getByTestId("safety-optical")).toHaveTextContent(
      "optical 0.00 audio 0.50 haptic 0.50 grounding_ramp",
    );
    const confirmBtn = screen.getByRole("button", { name: "Confirm resume" });
    await user.click(confirmBtn);
    expect(workletMockState.confirmSafetyResume).toHaveBeenCalledWith(true, expect.any(Number));

    act(() => {
      workletMockState.onSafetyCb?.({
        optical: 1,
        audio: 1,
        haptic: 1,
        state: "monitoring",
        resumed: true,
        flightEntry: null,
      });
    });
    expect(screen.queryByRole("button", { name: "Confirm resume" })).not.toBeInTheDocument();
    expect(screen.getByTestId("safety-optical")).toHaveTextContent("monitoring");
  });
});
