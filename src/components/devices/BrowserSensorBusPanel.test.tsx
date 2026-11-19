// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for the BrowserSensorBusPanel component
import { act, cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BrowserSensorBusPanel } from "./BrowserSensorBusPanel";

class MockWs {
  static CONNECTING = 0;
  static OPEN = 1;
  static CLOSED = 3;
  static instances: MockWs[] = [];
  readyState = MockWs.CONNECTING;
  onmessage: ((ev: { data: string }) => void) | null = null;
  onerror: (() => void) | null = null;
  sent: string[] = [];
  throwOnClose = false;
  private openListeners: Array<() => void> = [];

  constructor(public url: string) {
    MockWs.instances.push(this);
  }

  addEventListener(type: string, fn: () => void) {
    if (type === "open") this.openListeners.push(fn);
  }

  removeEventListener(type: string, fn: () => void) {
    if (type === "open") {
      this.openListeners = this.openListeners.filter((f) => f !== fn);
    }
  }

  triggerOpen() {
    this.readyState = MockWs.OPEN;
    for (const fn of [...this.openListeners]) fn();
  }

  send(payload: string) {
    this.sent.push(payload);
  }

  close() {
    this.readyState = MockWs.CLOSED;
    if (this.throwOnClose) throw new Error("close failed");
  }
}

beforeEach(() => {
  MockWs.instances = [];
  vi.stubGlobal("WebSocket", MockWs);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("BrowserSensorBusPanel", () => {
  it("disables pairing buttons when Web Bluetooth and Web Serial are unavailable", () => {
    vi.stubGlobal("navigator", {});
    render(<BrowserSensorBusPanel />);
    expect(
      screen.getByRole("button", { name: /Pair BLE Heart Rate & RR/ }),
    ).toBeDisabled();
    expect(
      screen.getByRole("button", { name: /Pair USB \/ Serial Biosignal/ }),
    ).toBeDisabled();
  });

  it("pairs a BLE 0x180D sensor, queues configure + ingest_frame, renders Tier 1 state, and hot-unplugs", async () => {
    let charListener: ((ev: Event) => void) | null = null;
    let stopCalled = 0;
    const btMock = {
      requestDevice: async () => ({
        id: "polar-1",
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
                  stopCalled += 1;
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
    const encoder = new TextEncoder();
    let serialReadCount = 0;
    const serialMock = {
      requestPort: async () => ({
        open: async () => undefined,
        close: async () => undefined,
        readable: {
          getReader: () => ({
            read: async () => {
              serialReadCount += 1;
              if (serialReadCount === 1) {
                return { value: encoder.encode('{"channels":[[10,20]]}\n{bad}\n'), done: false };
              }
              return { done: true };
            },
            releaseLock: () => undefined,
            cancel: async () => undefined,
          }),
        },
      }),
    };
    vi.stubGlobal("navigator", { bluetooth: btMock, serial: serialMock });

    const user = userEvent.setup();
    const { unmount } = render(<BrowserSensorBusPanel />);

    // Pair BLE while socket starts in CONNECTING state -> queued on open
    await user.click(screen.getByRole("button", { name: /Pair BLE Heart Rate & RR/ }));
    expect(MockWs.instances).toHaveLength(1);
    const ws = MockWs.instances[0];
    expect(ws.url).toMatch(/\/ws\/devices$/);
    expect(await screen.findByText(/Awaiting first admitted SignalFrame/)).toBeInTheDocument();

    act(() => ws.triggerOpen());
    expect(JSON.parse(ws.sent[0]).action).toBe("configure_sensor_bus");

    // Emit BLE notification while socket is OPEN
    act(() => {
      const dv = new DataView(new Uint8Array([0x10, 60, 0x00, 0x04]).buffer);
      charListener!({ target: { value: dv } } as unknown as Event);
    });
    expect(JSON.parse(ws.sent[1]).action).toBe("ingest_frame");

    // Server returns Tier 1 projection, then error, then unrelated message
    act(() => {
      ws.onmessage?.({
        data: JSON.stringify({
          type: "frame_ingested",
          stream_id: "ble.hr",
          admitted: true,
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
                phase_rad: 1.57,
                amplitude: 1000,
                omega_rad_s: 6.28,
                quality: 0.94,
                sigma_tau_s: 0.008,
                delta_phi_rad: 0.05,
                latency_s: 0,
                tier: "tier1_sub_cycle_phase_lock",
              },
            ],
          },
        }),
      });
    });
    expect(await screen.findByText(/Tier 1 · Sub-cycle phase lock · φ 1.57 rad · q 94%/)).toBeInTheDocument();

    act(() => {
      ws.onmessage?.({ data: JSON.stringify({ type: "status" }) });
      ws.onmessage?.({ data: JSON.stringify({ type: "error", msg: "Rate check notice" }) });
    });
    expect(await screen.findByText("Rate check notice")).toBeInTheDocument();

    act(() => ws.onerror?.());
    expect(await screen.findByText("Sensor bus WebSocket connection error")).toBeInTheDocument();

    // Pair Serial NDJSON on the existing OPEN socket (also triggers onError on {bad})
    await user.click(screen.getByRole("button", { name: /Pair USB \/ Serial Biosignal/ }));
    expect(screen.getAllByRole("button", { name: "Unplug stream" })).toHaveLength(2);

    // Hot-unplug BLE stream sends unplug_sensor_stream
    await user.click(screen.getAllByRole("button", { name: "Unplug stream" })[0]);
    expect(stopCalled).toBe(1);
    expect(
      ws.sent.some((s) => {
        const m = JSON.parse(s);
        return m.action === "unplug_sensor_stream" && m.stream_id === "ble.hr";
      }),
    ).toBe(true);

    // Teardown closes remaining session and swallows close fault
    ws.throwOnClose = true;
    unmount();
  });

  it("handles missing runtime navigator APIs and non-Error pairing failures", async () => {
    const navObj: Record<string, unknown> = { bluetooth: {}, serial: {} };
    vi.stubGlobal("navigator", navObj);
    const user = userEvent.setup();
    render(<BrowserSensorBusPanel />);

    // Remove APIs right before click to cover runtime guard branches
    delete navObj.bluetooth;
    await user.click(screen.getByRole("button", { name: /Pair BLE Heart Rate & RR/ }));
    expect(await screen.findByText("Web Bluetooth is not available in this browser")).toBeInTheDocument();

    delete navObj.serial;
    await user.click(screen.getByRole("button", { name: /Pair USB \/ Serial Biosignal/ }));
    expect(await screen.findByText("Web Serial is not available in this browser")).toBeInTheDocument();

    // Non-Error rejection fallback
    navObj.bluetooth = {
      requestDevice: async () => {
        throw "user_cancelled";
      },
    };
    await user.click(screen.getByRole("button", { name: /Pair BLE Heart Rate & RR/ }));
    expect(await screen.findByText("Could not connect browser sensor")).toBeInTheDocument();
  });
});
