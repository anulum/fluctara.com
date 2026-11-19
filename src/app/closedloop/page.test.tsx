// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for the closed-loop biofeedback screen
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const router = vi.hoisted(() => ({ replace: vi.fn() }));
const authState = vi.hoisted(() => ({
  user: { id: "1", email: "a@b.c", display_name: "Tester" } as
    | { id: string; email: string; display_name: string }
    | null,
  hydrated: true,
}));
const apiMock = vi.hoisted(() => ({ token: "tok" as string | null }));
const toneMock = vi.hoisted(() => ({
  setBeat: vi.fn(),
  setCarrier: vi.fn(),
  start: vi.fn().mockResolvedValue(undefined),
  stop: vi.fn(),
  dispose: vi.fn(),
  created: 0,
}));

vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("@/lib/auth", () => ({
  useAuth: () => ({ user: authState.user, hydrated: authState.hydrated, logout: vi.fn() }),
}));
vi.mock("@/components/AppHeader", () => ({ AppHeader: () => null }));
vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>();
  return { ...actual, getToken: () => apiMock.token };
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

import ClosedLoopPage from "./page";

function lastWs() {
  return FakeWebSocket.instances.at(-1)!;
}

beforeEach(() => {
  router.replace.mockReset();
  authState.user = { id: "1", email: "a@b.c", display_name: "Tester" };
  authState.hydrated = true;
  apiMock.token = "tok";
  toneMock.setBeat.mockReset();
  toneMock.start.mockClear();
  toneMock.dispose.mockReset();
  toneMock.created = 0;
  FakeWebSocket.instances = [];
  vi.stubGlobal("WebSocket", FakeWebSocket);
});
afterEach(() => {
  cleanup();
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
  it("redirects to /login when there is no user", () => {
    authState.user = null;
    render(<ClosedLoopPage />);
    expect(router.replace).toHaveBeenCalledWith("/login");
  });

  it("waits for hydration before redirecting", () => {
    authState.user = null;
    authState.hydrated = false;
    render(<ClosedLoopPage />);
    expect(router.replace).not.toHaveBeenCalled();
    expect(screen.getByText("Loading…")).toBeInTheDocument();
  });

  it("opens the cookie-authenticated socket with no token in the URL", async () => {
    const user = userEvent.setup();
    render(<ClosedLoopPage />);
    await startSession(user);
    expect(toneMock.created).toBe(1);
    expect(toneMock.start).toHaveBeenCalled();
    expect(lastWs().url).toMatch(/\/ws\/closedloop$/);
    expect(lastWs().url).not.toContain("token");
    expect(JSON.parse(lastWs().sent[0])).toEqual({ action: "start" });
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

  it("streams a simulated HRV ingest on each tick", async () => {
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
      const ingest = lastWs()
        .sent.map((s) => JSON.parse(s))
        .find((m) => m.action === "ingest");
      expect(ingest).toBeTruthy();
      expect(typeof ingest.data.hr_rr_ms).toBe("number");
      expect(ingest.data.eeg_channels[0]).toHaveLength(300);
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

  it("adjusts the coherence control", () => {
    render(<ClosedLoopPage />);
    fireEvent.change(screen.getByLabelText("Coherence"), { target: { value: "0.9" } });
    expect(screen.getByText("90%")).toBeInTheDocument();
  });

  it("disposes the engine on unmount", async () => {
    const user = userEvent.setup();
    const { unmount } = render(<ClosedLoopPage />);
    await startSession(user);
    unmount();
    expect(toneMock.dispose).toHaveBeenCalled();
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

    // Emit ingested message with live projection
    act(() => {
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

    await user.click(screen.getByRole("button", { name: "Unplug BLE sensor" }));
    expect(disconnectCount).toBe(1);
    expect(JSON.parse(lastWs().sent.at(-1)!)).toEqual({
      action: "unplug_sensor",
      stream_id: "ble.hr",
    });

    // Pair again and verify unmount cleans up bleSessionRef
    await user.click(screen.getByRole("button", { name: "Connect BLE heart rate" }));
    unmount();
    expect(disconnectCount).toBe(2);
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
});
