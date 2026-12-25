// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for the BrowserSensorBusPanel component
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { announceWithdrawal } from "@/lib/privacy-choice";
import { BrowserSensorBusPanel } from "./BrowserSensorBusPanel";
import { MUSE_EEG_CHAR_UUIDS } from "@/lib/sensors/muse-ble";
import { POLAR_PMD_DATA_UUID } from "@/lib/sensors/polar-pmd";

class MockWs {
  static CONNECTING = 0;
  static OPEN = 1;
  static CLOSED = 3;
  static instances: MockWs[] = [];
  readyState = MockWs.CONNECTING;
  onmessage: ((ev: { data: string }) => void) | null = null;
  onclose: (() => void) | null = null;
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

  function installStrap() {
    const listeners: Array<(ev: Event) => void> = [];
    let charListener: ((ev: Event) => void) | null = null;
    let stopCalled = 0;
    const pending = Promise.withResolvers<void>();
    let delayPairing = false;
    let delayStop = false;
    let radioFault: Error | null = null;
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
                  if (delayPairing) await pending.promise;
                  return this;
                },
                stopNotifications: async function () {
                  stopCalled += 1;
                  if (delayStop) await pending.promise;
                  return this;
                },
                addEventListener: (_t: string, fn: (ev: Event) => void) => {
                  charListener = fn;
                  listeners.push(fn);
                },
                removeEventListener: () => {
                  charListener = null;
                },
              }),
            }),
          }),
          disconnect: () => {
            if (radioFault) throw radioFault;
          },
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

    return {
      listeners,
      pending,
      get listener() { return charListener; },
      get stops() { return stopCalled; },
      delay() { delayPairing = true; },
      delayStop() { delayStop = true; },
      loseRadio() { radioFault = new Error("Radio lost"); },
    };
  }

  const beat = (listener: (ev: Event) => void) => act(() => {
    const value = new DataView(new Uint8Array([0x10, 60, 0, 4]).buffer);
    listener({ target: { value } } as unknown as Event);
  });
  const answer = (ws: MockWs, message: Record<string, unknown>) =>
    act(() => ws.onmessage?.({ data: JSON.stringify(message) }));
  const admitted = {
    type: "frame_ingested", stream_id: "ble.hr", admitted: true,
    projection: { channels: [{ tier: "tier2_macro_control", phase_rad: 1.5, quality: 0.92 }] },
  };
  const reading = () => screen.queryByText(/Tier 2 · Macro rate control/);

  /** Pair the strap, open its socket and send one beat. */
  async function streamStrap() {
    const strap = installStrap();
    const user = userEvent.setup();
    render(<BrowserSensorBusPanel />);
    const pair = screen.getByRole("button", { name: /Pair BLE Heart Rate & RR/ });
    await user.click(pair);
    beat(strap.listeners[0]);
    const ws = MockWs.instances[0];
    act(() => ws.triggerOpen());
    return { strap, user, pair, ws };
  }
  const unplugButton = () => screen.getByRole("button", { name: "Unplug stream" });

  it("waits for every outstanding unplug reply before it shows a strap again", async () => {
    const { strap, user, pair, ws } = await streamStrap();
    for (const next of [1, 2]) {
      await user.click(unplugButton());
      await user.click(pair);
      beat(strap.listeners[next]);
    }
    const unplugged = { type: "sensor_stream_unplugged", stream_id: "ble.hr" };
    for (let reply = 0; reply < 2; reply += 1) {
      answer(ws, admitted);
      expect(reading()).toBeNull();
      answer(ws, unplugged);
    }
    answer(ws, admitted);
    expect(reading()).toBeInTheDocument();
    answer(ws, unplugged);
    answer(ws, { ...admitted, stream_id: undefined, projection: null });
    expect(reading()).toBeInTheDocument();
    answer(ws, { ...admitted, projection: null });
    expect(reading()).toBeNull();
  });

  it("keeps a reading whose deadline moved while the shared timer ran", async () => {
    const { ws } = await streamStrap();
    vi.useFakeTimers();
    try {
      answer(ws, admitted);
      act(() => { vi.advanceTimersByTime(1000); });
      answer(ws, admitted);
      act(() => { vi.advanceTimersByTime(4499); });
      expect(reading()).toBeInTheDocument();
      act(() => { vi.advanceTimersByTime(1); });
      expect(reading()).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it("replaces a closed socket before its close event and detaches every handler", async () => {
    const { strap, ws } = await streamStrap();
    ws.close();
    beat(strap.listeners[0]);
    expect(MockWs.instances).toHaveLength(2);
    expect([ws.onmessage, ws.onclose, ws.onerror]).toEqual([null, null, null]);
    const replacement = MockWs.instances[1];
    act(() => replacement.triggerOpen());
    expect(replacement.sent.map(raw => JSON.parse(raw).action)).toEqual(["configure_sensor_bus", "ingest_frame"]);
  });

  it("unplugs a strap once when its button is pressed twice in one update", async () => {
    const { strap, ws } = await streamStrap();
    const button = unplugButton();
    await act(async () => {
      button.click();
      button.click();
    });
    expect(ws.sent.filter(raw => JSON.parse(raw).action === "unplug_sensor_stream")).toHaveLength(1);
    expect(strap.stops).toBe(1);
  });

  it("reports a failed disconnect unless consent was withdrawn meanwhile", async () => {
    const { strap, user, pair } = await streamStrap();
    strap.loseRadio();
    await user.click(unplugButton());
    expect(await screen.findByText("Radio lost")).toBeInTheDocument();
    await user.click(pair);
    strap.delayStop();
    await user.click(unplugButton());
    announceWithdrawal("PUR-BIOMETRIC");
    const refusal = await screen.findByText(/Biometric consent is required/);
    await act(async () => { strap.pending.resolve(); });
    expect(refusal).toBeInTheDocument();
    expect(screen.queryByText("Radio lost")).toBeNull();
  });

  it.each(["connecting", "open"])(
    "keeps delayed notifications and replies out of a new strap while %s",
    async phase => {
      const { listeners } = installStrap();
      const user = userEvent.setup();
      render(<BrowserSensorBusPanel />);
      const pair = screen.getByRole("button", { name: /Pair BLE Heart Rate & RR/ });
      await user.click(pair);
      const ws = MockWs.instances[0];
      if (phase === "open") act(() => ws.triggerOpen());
      const notify = (index: number) => act(() => {
        const value = new DataView(new Uint8Array([0x10, 60, 0, 4]).buffer);
        listeners[index]({ target: { value } } as unknown as Event);
      });
      notify(0);
      await user.click(screen.getByRole("button", { name: "Unplug stream" }));
      const reply = (type: string, admitted = true, socket = ws) => act(() => {
        const channels = [{ tier: "tier2_macro_control", phase_rad: 1.5, quality: 0.92 }];
        const message = { type, stream_id: "ble.hr", admitted, projection: { channels } };
        socket.onmessage?.({ data: JSON.stringify(message) });
      });
      reply("frame_ingested");
      await user.click(pair);
      expect(await screen.findByText(/Awaiting first admitted SignalFrame/)).toBeInTheDocument();
      if (phase === "connecting") {
        act(() => ws.triggerOpen());
        expect(ws.sent.map(raw => JSON.parse(raw).action)).toEqual(["configure_sensor_bus"]);
      } else {
        reply("frame_ingested");
        expect(screen.queryByText(/Tier 2 · Macro rate control/)).toBeNull();
        reply("sensor_stream_unplugged");
      }
      const before = ws.sent.length;
      notify(0);
      expect(ws.sent).toHaveLength(before);
      notify(1);
      expect(ws.sent).toHaveLength(before + 1);
      reply("frame_ingested");
      expect(await screen.findByText(/Tier 2 · Macro rate control/)).toBeInTheDocument();
      act(() => {
        ws.close();
        ws.onclose?.();
      });
      expect(screen.getByText(/Awaiting first admitted SignalFrame/)).toBeInTheDocument();
      notify(1);
      const replacement = MockWs.instances[1];
      act(() => replacement.triggerOpen());
      expect(replacement.sent.map(raw => JSON.parse(raw).action)).toEqual([
        "configure_sensor_bus",
        "ingest_frame",
      ]);
      reply("frame_ingested");
      act(() => ws.onerror?.());
      expect(screen.queryByText(/Sensor bus WebSocket connection error/)).toBeNull();
      expect(screen.queryByText(/Tier 2 · Macro rate control/)).toBeNull();
      reply("frame_ingested", true, replacement);
      expect(screen.getByText(/Tier 2 · Macro rate control/)).toBeInTheDocument();
      reply("frame_ingested", false, replacement);
      expect(screen.getByText(/Awaiting first admitted SignalFrame/)).toBeInTheDocument();
    },
  );

  it("pairs a BLE 0x180D sensor, queues configure + ingest_frame, renders Tier 1 state, and hot-unplugs", async () => {
    const strap = installStrap();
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
      strap.listener!({ target: { value: dv } } as unknown as Event);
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
    expect(strap.stops).toBe(1);
    expect(
      ws.sent.some((s) => {
        const m = JSON.parse(s);
        return m.action === "unplug_sensor_stream" && m.stream_id === "ble.hr";
      }),
    ).toBe(true);

    // Teardown closes remaining session and swallows close fault
    ws.throwOnClose = true;
    // A browser may deliver notifications while the previous account's
    // connection is still being established, even after the page unmounts.
    strap.delay();
    await user.click(screen.getByRole("button", { name: /Pair BLE Heart Rate & RR/ }));
    unmount();
    const dv = new DataView(new Uint8Array([0x10, 60, 0x00, 0x04]).buffer);
    strap.listener!({ target: { value: dv } } as unknown as Event);
    await act(async () => { strap.pending.resolve(); });
    expect(MockWs.instances).toHaveLength(1);
    expect(strap.stops).toBe(2);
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

  it("pairs OpenBCI Cyton (WebSerial), OpenBCI Cyton (WebUSB), and OpenBCI Ganglion (WebBLE)", async () => {
    const btMock = {
      requestDevice: async () => ({
        id: "ganglion-panel",
        name: "Ganglion Panel",
        gatt: {
          connected: true,
          connect: async () => ({
            getPrimaryService: async () => ({
              getCharacteristic: async () => ({
                startNotifications: async function () { return this; },
                stopNotifications: async function () { return this; },
                addEventListener: () => undefined,
                removeEventListener: () => undefined,
                writeValue: async () => undefined,
              }),
            }),
          }),
          disconnect: () => undefined,
        },
      }),
    };
    const serialMock = {
      requestPort: async () => ({
        open: async () => undefined,
        close: async () => undefined,
        readable: {
          getReader: () => {
            let bannerSent = false;
            let releaseRead: (() => void) | null = null;
            return {
              read: async () => {
                if (!bannerSent) {
                  bannerSent = true;
                  return { done: false, value: new TextEncoder().encode("OpenBCI V3\r\n$$$") };
                }
                await new Promise<void>((resolve) => {
                  releaseRead = resolve;
                });
                return { done: true };
              },
              releaseLock: () => undefined,
              cancel: async () => {
                releaseRead?.();
              },
            };
          },
        },
        writable: {
          getWriter: () => ({
            write: async () => undefined,
            releaseLock: () => undefined,
          }),
        },
      }),
    };
    const usbConfig = {
      configurationValue: 1,
      interfaces: [
        {
          interfaceNumber: 0,
          alternate: {
            alternateSetting: 0,
            interfaceClass: 0xff,
            endpoints: [
              { endpointNumber: 1, direction: "in", type: "bulk", packetSize: 64 },
              { endpointNumber: 2, direction: "out", type: "bulk", packetSize: 64 },
            ],
          },
        },
      ],
    };
    const usbMock = {
      requestDevice: async () => ({
        vendorId: 0x0403,
        productId: 0x6015,
        productName: "OpenBCI FTDI Dongle",
        configuration: usbConfig,
        configurations: [usbConfig],
        open: async () => undefined,
        close: async () => undefined,
        selectConfiguration: async () => undefined,
        claimInterface: async () => undefined,
        releaseInterface: async () => undefined,
        controlTransferOut: async () => ({ status: "ok", bytesWritten: 0 }),
        transferIn: (() => {
          let bannerSent = false;
          return async () => {
            if (!bannerSent) {
              bannerSent = true;
              const bytes = new Uint8Array([0x01, 0x60, ...new TextEncoder().encode("OpenBCI V3\r\n$$$")]);
              return { status: "ok", data: new DataView(bytes.buffer) };
            }
            await new Promise((r) => setTimeout(r, 5));
            return { status: "ok", data: new DataView(new ArrayBuffer(0)) };
          };
        })(),
        transferOut: async () => ({ status: "ok", bytesWritten: 1 }),
      }),
    };
    vi.stubGlobal("navigator", { bluetooth: btMock, serial: serialMock, usb: usbMock });

    const user = userEvent.setup();
    const { unmount } = render(<BrowserSensorBusPanel />);

    await user.click(screen.getByRole("button", { name: /Pair OpenBCI Cyton 8-ch \(WebSerial\)/ }));
    await user.click(screen.getByRole("button", { name: /Pair OpenBCI Cyton 8-ch \(WebUSB/ }));
    await user.click(screen.getByRole("button", { name: /Pair OpenBCI Cyton\+Daisy 16-ch \(WebUSB/ }));
    await user.click(screen.getByRole("button", { name: /Pair OpenBCI Ganglion 4-ch \(WebBLE\)/ }));

    expect(await screen.findByText(/OpenBCI Cyton \(WebSerial\)/)).toBeInTheDocument();
    expect(await screen.findByText(/OpenBCI FTDI Dongle \(openbci\.cyton\.usb\)/)).toBeInTheDocument();
    expect(await screen.findByText(/OpenBCI FTDI Dongle \(openbci\.cyton_daisy\.usb\)/)).toBeInTheDocument();
    expect(await screen.findByText(/Ganglion Panel/)).toBeInTheDocument();

    unmount();
  });

  it("auto-retires an active OpenBCI WebUSB stream and sends unplug_sensor_stream on terminal stall", async () => {
    const user = userEvent.setup();
    const readyBytes = new TextEncoder().encode("OpenBCI V3\n$$$");
    const rawPackets = new Uint8Array(18 * 33);
    for (let i = 0; i < 18; i += 1) {
      rawPackets[i * 33] = 0xa0;
      rawPackets[i * 33 + 1] = i;
      rawPackets[i * 33 + 32] = 0xc0;
    }
    let releaseStall!: (v: { status: "stall"; data: undefined }) => void;
    let step = 0;
    const close = vi.fn().mockResolvedValue(undefined);
    const releaseInterface = vi.fn().mockResolvedValue(undefined);
    const usbDevice = {
      vendorId: 0x10c4,
      productId: 0xea60,
      productName: "CP2102 Daisy Stall Fixture",
      configuration: {
        configurationValue: 1,
        interfaces: [
          {
            interfaceNumber: 0,
            alternate: {
              interfaceClass: 0xff,
              endpoints: [
                { endpointNumber: 1, direction: "in" as const, type: "bulk" as const, packetSize: 512 },
                { endpointNumber: 2, direction: "out" as const, type: "bulk" as const, packetSize: 64 },
              ],
            },
          },
        ],
      },
      open: vi.fn().mockResolvedValue(undefined),
      selectConfiguration: vi.fn().mockResolvedValue(undefined),
      claimInterface: vi.fn().mockResolvedValue(undefined),
      releaseInterface,
      close,
      controlTransferOut: vi.fn().mockResolvedValue({ status: "ok" as const, bytesWritten: 0 }),
      transferOut: vi.fn().mockResolvedValue({ status: "ok" as const, bytesWritten: 1 }),
      transferIn: vi.fn(() => {
        step += 1;
        if (step === 1) return Promise.resolve({ status: "ok" as const, data: new DataView(readyBytes.buffer) });
        if (step === 2) return Promise.resolve({ status: "ok" as const, data: new DataView(rawPackets.buffer) });
        return new Promise<{ status: "stall"; data: undefined }>((res) => {
          releaseStall = res;
        });
      }),
    };
    vi.stubGlobal("navigator", { usb: { requestDevice: vi.fn().mockResolvedValue(usbDevice) } });

    render(<BrowserSensorBusPanel />);
    await user.click(screen.getByRole("button", { name: /Pair OpenBCI Cyton\+Daisy 16-ch \(WebUSB/i }));

    expect(await screen.findByText(/CP2102 Daisy Stall Fixture/)).toBeInTheDocument();
    const ws = MockWs.instances.at(-1);
    expect(ws).toBeDefined();
    act(() => ws?.triggerOpen());

    await waitFor(() => {
      const sent = ws?.sent.map((raw) => JSON.parse(raw) as { action?: string }) ?? [];
      expect(sent.some((m) => m.action === "ingest_frame")).toBe(true);
    });

    // Trigger terminal bulk-IN stall -> stream retires automatically and sends unplug_sensor_stream.
    releaseStall({ status: "stall", data: undefined });

    await waitFor(() => {
      expect(screen.queryByText(/CP2102 Daisy Stall Fixture/)).not.toBeInTheDocument();
      const sent = ws?.sent.map((raw) => JSON.parse(raw) as { action?: string; stream_id?: string }) ?? [];
      expect(sent.some((m) => m.action === "unplug_sensor_stream" && m.stream_id === "openbci.cyton_daisy.usb")).toBe(true);
    });
    expect(screen.getByText(/stall/i)).toBeInTheDocument();
    expect(close).toHaveBeenCalledTimes(1);
    expect(releaseInterface).toHaveBeenCalledTimes(1);
  });

  it("auto-retires an active OpenBCI WebSerial stream and sends unplug_sensor_stream on unexpected EOF", async () => {
    const user = userEvent.setup();
    const readyBytes = new TextEncoder().encode("OpenBCI V3\n$$$");
    const rawPackets = new Uint8Array(16 * 33);
    for (let i = 0; i < 16; i += 1) {
      rawPackets[i * 33] = 0xa0;
      rawPackets[i * 33 + 1] = i;
      rawPackets[i * 33 + 32] = 0xc0;
    }
    let releaseEof!: () => void;
    let step = 0;
    const close = vi.fn().mockResolvedValue(undefined);
    const serialMock = {
      requestPort: vi.fn().mockResolvedValue({
        open: vi.fn().mockResolvedValue(undefined),
        close,
        readable: {
          getReader: () => ({
            read: () => {
              step += 1;
              if (step === 1) return Promise.resolve({ done: false, value: readyBytes });
              if (step === 2) return Promise.resolve({ done: false, value: rawPackets });
              return new Promise<{ done: true }>((resolve) => {
                releaseEof = () => resolve({ done: true });
              });
            },
            releaseLock: () => undefined,
            cancel: async () => undefined,
          }),
        },
        writable: {
          getWriter: () => ({ write: async () => undefined, releaseLock: () => undefined }),
        },
      }),
    };
    vi.stubGlobal("navigator", { serial: serialMock });

    render(<BrowserSensorBusPanel />);
    await user.click(screen.getByRole("button", { name: /Pair OpenBCI Cyton 8-ch \(WebSerial\)/i }));

    expect(await screen.findByText(/OpenBCI Cyton \(WebSerial\)/)).toBeInTheDocument();
    const ws = MockWs.instances.at(-1);
    expect(ws).toBeDefined();
    act(() => ws?.triggerOpen());

    await waitFor(() => {
      const sent = ws?.sent.map((raw) => JSON.parse(raw) as { action?: string }) ?? [];
      expect(sent.some((m) => m.action === "ingest_frame")).toBe(true);
    });

    releaseEof();

    await waitFor(() => {
      expect(screen.queryByText(/OpenBCI Cyton \(WebSerial\)/)).not.toBeInTheDocument();
      const sent = ws?.sent.map((raw) => JSON.parse(raw) as { action?: string; stream_id?: string }) ?? [];
      expect(sent.some((m) => m.action === "unplug_sensor_stream" && m.stream_id === "openbci.cyton")).toBe(true);
    });
    expect(screen.getByText(/ended the stream unexpectedly/i)).toBeInTheDocument();
    expect(close).toHaveBeenCalledTimes(1);
  });

  it("shows explicit Chromium-only Web Bluetooth guidance, pairs Polar H10 PMD and Muse 2/S with acks, renders child projections, and unplugs all child streams", async () => {
    vi.stubGlobal("navigator", {});
    const first = render(<BrowserSensorBusPanel />);
    expect(screen.getByRole("note").textContent).toMatch(/Chromium desktop and Android/i);
    first.unmount();

    const listeners = new Map<string, (ev: Event) => void>();
    const makeChar = (uuid: string) => ({
      startNotifications: async function () { return this; },
      stopNotifications: async function () { return this; },
      writeValue: vi.fn(async (buf: BufferSource) => {
        const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf as ArrayBuffer);
        const cpFn = listeners.get(uuid);
        if (cpFn && bytes.length >= 2 && bytes[0] === 0x02) {
          const ack = new Uint8Array([0xf0, bytes[0], bytes[1], 0x00, 0x00]);
          cpFn({ target: { value: new DataView(ack.buffer) } } as unknown as Event);
        }
      }),
      writeValueWithoutResponse: vi.fn().mockResolvedValue(undefined),
      addEventListener: (_t: string, fn: (ev: Event) => void) => { listeners.set(uuid, fn); },
      removeEventListener: vi.fn(),
    });
    const btMock = {
      requestDevice: vi.fn(async (opts: { filters: Array<{ services: Array<number | string> }> }) => ({
        id: String(opts.filters[0].services[0]),
        name: opts.filters[0].services[0] === 0xfe8d ? "Muse 2" : "Polar H10",
        gatt: {
          connected: true,
          connect: async () => ({
            getPrimaryService: async () => ({
              getCharacteristic: async (u: number | string) => makeChar(String(u)),
            }),
          }),
          disconnect: vi.fn(),
        },
      })),
    };
    vi.stubGlobal("navigator", { bluetooth: btMock });
    const user = userEvent.setup();
    const observed: string[][] = [];
    render(<BrowserSensorBusPanel onSnapshotChange={({ projections }) => {
      observed.push(Object.keys(projections));
    }} />);
    await user.click(screen.getByRole("button", { name: /Pair Polar H10 PMD/i }));
    expect(await screen.findByText(/Polar H10 \(ble\.polar_pmd\)/)).toBeVisible();
    await user.click(screen.getByRole("button", { name: /Pair Muse 2 \/ S/i }));
    expect(await screen.findByText(/Muse 2 \(ble\.muse\)/)).toBeVisible();

    const ws = MockWs.instances[0];
    act(() => ws.triggerOpen());
    const configuredIds = ws.sent
      .map((raw) => JSON.parse(raw) as { action: string; stream_id?: string })
      .filter((m) => m.action === "configure_sensor_bus")
      .map((m) => m.stream_id);
    expect(configuredIds).toEqual(
      expect.arrayContaining([
        "ble.polar_pmd.ecg",
        "ble.polar_pmd.rr",
        "ble.polar_pmd.edr",
        "ble.polar_pmd.acc",
        "ble.muse.eeg.tp9",
        "ble.muse.eeg.af7",
      ]),
    );

    act(() => {
      ws.onmessage?.({
        data: JSON.stringify({
          type: "frame_ingested",
          stream_id: "ble.muse.eeg.tp9",
          admitted: true,
          projection: {
            schema: "fluctara.sensor-projector.v1",
            frame_id: "f1",
            stream_id: "ble.muse.eeg.tp9",
            sample_rate_hz: 256,
            channels: [
              {
                stream_id: "ble.muse.eeg.tp9",
                channel_index: 0,
                channel_id: "tp9",
                measure_id: "eeg.tp9",
                unit_ucum: "uV",
                resolved_mode: "oscillatory_pll",
                phase_rad: 1.25,
                amplitude: 25,
                omega_rad_s: 62.8,
                quality: 0.91,
                sigma_tau_s: 0.004,
                delta_phi_rad: 0.25,
                latency_s: 0.01,
                tier: "tier1_sub_cycle_phase_lock",
              },
            ],
          },
        }),
      });
    });
    expect(await screen.findByText(/ble\.muse\.eeg\.tp9 · Tier 1/)).toBeVisible();

    const unplugButtons = screen.getAllByRole("button", { name: "Unplug stream" });
    await user.click(unplugButtons[1]);
    const unpluggedIds = ws.sent
      .map((raw) => JSON.parse(raw) as { action: string; stream_id?: string })
      .filter((m) => m.action === "unplug_sensor_stream")
      .map((m) => m.stream_id);
    expect(unpluggedIds).toEqual(
      expect.arrayContaining(["ble.muse.eeg.tp9", "ble.muse.eeg.af7", "ble.muse.eeg.af8", "ble.muse.eeg.tp10"]),
    );

    const museIds = configuredIds.filter(id => id?.startsWith("ble.muse."));
    expect([...unpluggedIds].sort()).toEqual(museIds.sort());
    expect(ws.readyState).toBe(MockWs.OPEN);
    const project = (id: string) => act(() => {
      const channels = [{ stream_id: id, tier: "tier2_macro_control", phase_rad: 0.5, quality: 0.95 }];
      const message = { type: "frame_ingested", stream_id: id, admitted: true, projection: { channels } };
      ws.onmessage?.({ data: JSON.stringify(message) });
    });
    // Muse detach acknowledgements are still outstanding on the shared socket.
    vi.useFakeTimers();
    try {
      project("ble.polar_pmd.ecg");
      project("ble.polar_pmd.rr");
      act(() => { vi.advanceTimersByTime(3000); });
      project("ble.polar_pmd.rr");
      act(() => { vi.advanceTimersByTime(1499); });
      expect(observed.at(-1)).toEqual(["ble.polar_pmd.ecg", "ble.polar_pmd.rr"]);
      act(() => { vi.advanceTimersByTime(1); });
      expect(observed.at(-1)).toEqual(["ble.polar_pmd.rr"]);
      act(() => { vi.advanceTimersByTime(3000); });
      expect(observed.at(-1)).toEqual([]);
      expect(screen.getByText(/Awaiting first admitted SignalFrame/)).toBeVisible();
      expect(ws.readyState).toBe(MockWs.OPEN);
    } finally {
      vi.useRealTimers();
    }
    const afterDetach = observed.length;
    project("ble.polar_pmd.rr");
    expect(observed.at(-1)).toEqual(["ble.polar_pmd.rr"]);
    project("ble.muse.eeg.tp9");
    expect(observed.slice(afterDetach).flat()).not.toContain("ble.muse.eeg.tp9");
    expect(await screen.findByText(/ble\.polar_pmd\.rr · Tier 2/)).toBeVisible();
    expect(MockWs.instances).toHaveLength(1);

    // The socket can fail before the browser dispatches its close event.
    await user.click(screen.getByRole("button", { name: /Pair Muse 2 \/ S/i }));
    const staleReply = ws.onmessage;
    // Reject further writes to the existing transport buffer.
    Object.freeze(ws.sent);
    ws.throwOnClose = true;
    await user.click(screen.getAllByRole("button", { name: "Unplug stream" })[1]);
    expect(observed.at(-1)).toEqual([]);
    expect(ws.readyState).toBe(MockWs.CLOSED);
    expect(screen.getByText(/Polar H10 \(ble\.polar_pmd\)/)).toBeVisible();
    act(() => staleReply?.({ data: JSON.stringify({
      type: "frame_ingested", stream_id: "ble.polar_pmd.rr", admitted: true,
      projection: { channels: [{ tier: "tier2_macro_control", phase_rad: 1, quality: 0.8 }] },
    }) }));
    expect(observed.at(-1)).toEqual([]);
    expect(screen.getByText(/Awaiting first admitted SignalFrame/)).toBeVisible();
    await user.click(screen.getByRole("button", { name: /Pair Muse 2 \/ S/i }));
    expect(MockWs.instances).toHaveLength(2);
    const replacement = MockWs.instances[1];
    act(() => replacement.triggerOpen());
    expect(replacement.sent.map(raw => JSON.parse(raw).stream_id).sort()).toEqual(museIds);
  });

  it("recovers Polar and Muse pairing controls at the 3000 ms deadline while a Polar GATT write remains pending", async () => {
    vi.useFakeTimers();
    try {
      let resolveHeldWrite!: () => void;
      const stopNotifications = vi.fn().mockResolvedValue(undefined);
      const disconnect = vi.fn();
      const charStub = {
        value: null,
        startNotifications: vi.fn().mockResolvedValue(undefined),
        stopNotifications,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        writeValueWithResponse: vi.fn(
          () =>
            new Promise<void>((resolve) => {
              resolveHeldWrite = resolve;
            }),
        ),
        writeValue: vi.fn(
          () =>
            new Promise<void>((resolve) => {
              resolveHeldWrite = resolve;
            }),
        ),
      };
      const btMock = {
        requestDevice: vi.fn().mockResolvedValue({
          id: "polar-ui-held",
          name: "Polar H10 Held",
          addEventListener: vi.fn(),
          removeEventListener: vi.fn(),
          gatt: {
            connected: true,
            connect: vi.fn().mockResolvedValue({
              getPrimaryService: vi.fn().mockResolvedValue({
                getCharacteristic: vi.fn().mockResolvedValue(charStub),
              }),
            }),
            disconnect,
          },
        }),
      };
      vi.stubGlobal("navigator", { bluetooth: btMock });

      render(<BrowserSensorBusPanel />);
      const polarBtn = screen.getByRole("button", { name: /Pair Polar H10 PMD/i });
      const museBtn = screen.getByRole("button", { name: /Pair Muse 2 \/ S/i });

      await act(async () => {
        polarBtn.click();
        await Promise.resolve();
      });
      expect(polarBtn).toBeDisabled();
      expect(museBtn).toBeDisabled();

      // Advance past the 3000 ms ACK deadline while the GATT write is STILL unresolved.
      await act(async () => {
        await vi.advanceTimersByTimeAsync(3100);
      });

      expect(screen.getByText(/timed out/i)).toBeVisible();
      expect(polarBtn).not.toBeDisabled();
      expect(museBtn).not.toBeDisabled();
      expect(disconnect).toHaveBeenCalledTimes(1);
      expect(screen.queryByText(/Polar H10 Held/)).not.toBeInTheDocument();

      // Late resolution of the held write must not expose a stale session.
      await act(async () => {
        resolveHeldWrite();
        await vi.advanceTimersByTimeAsync(50);
      });
      expect(screen.queryByText(/Polar H10 Held/)).not.toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it.each(["active", "withdrawn"])("handles Polar and Muse errors, lost contact and radio drops while %s", async (state) => {
    const ready = Promise.withResolvers<void>();
    const listeners = new Map<string, (ev: Event) => void>();
    const radioDrops = new Map<string, () => void>();
    const makeChar = (uuid: string) => ({
      startNotifications: async function () {
        if (state === "withdrawn" && uuid === MUSE_EEG_CHAR_UUIDS.tp9) await ready.promise;
        return this;
      },
      stopNotifications: async function () { return this; },
      writeValue: vi.fn(async (buf: BufferSource) => {
        const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf as ArrayBuffer);
        const cpFn = listeners.get(uuid);
        if (cpFn && bytes[0] === 0x02) {
          cpFn({ target: { value: new DataView(new Uint8Array([0xf0, bytes[0], bytes[1], 0x00, 0x00]).buffer) } } as unknown as Event);
        }
      }),
      writeValueWithoutResponse: vi.fn().mockResolvedValue(undefined),
      addEventListener: (_t: string, fn: (ev: Event) => void) => { listeners.set(uuid, fn); },
      removeEventListener: vi.fn(),
    });
    const btMock = {
      requestDevice: vi.fn(async (opts: { filters: Array<{ services: Array<number | string> }> }) => {
        const kind = opts.filters[0].services[0] === 0xfe8d ? "muse" : "polar";
        return {
          id: `${kind}-1`,
          name: kind === "muse" ? "Muse 2" : "Polar H10",
          gatt: {
            connected: true,
            connect: async () => ({
              getPrimaryService: async () => ({ getCharacteristic: async (u: number | string) => makeChar(String(u)) }),
            }),
            disconnect: vi.fn(),
          },
          addEventListener: (_t: string, fn: () => void) => {
            radioDrops.set(kind, fn);
            if (kind === "muse" && state === "withdrawn") fn();
          },
          removeEventListener: vi.fn(),
        };
      }),
    };
    vi.stubGlobal("navigator", { bluetooth: btMock });
    const user = userEvent.setup();
    render(<BrowserSensorBusPanel />);
    await user.click(screen.getByRole("button", { name: /Pair Polar H10 PMD/i }));
    expect(await screen.findByText(/Polar H10 \(ble\.polar_pmd\)/)).toBeVisible();
    const ws = MockWs.instances[0];
    act(() => ws.triggerOpen());
    const sentActions = () =>
      ws.sent.map((raw) => JSON.parse(raw) as { action: string; stream_id?: string; frame?: { stream_id: string } });

    // A real 130 Hz ECG notification reaches the bus as a canonical frame.
    const ecg = new Uint8Array([0x00, 1, 0, 0, 0, 0, 0, 0, 0, 0x00, 0x10, 0x00, 0x00, 0x20, 0x00, 0x00]);
    act(() => listeners.get(POLAR_PMD_DATA_UUID)?.({ target: { value: new DataView(ecg.buffer) } } as unknown as Event));
    expect(sentActions().some((m) => m.action === "ingest_frame" && m.frame?.stream_id === "ble.polar_pmd.ecg")).toBe(true);
    act(() => listeners.get(POLAR_PMD_DATA_UUID)?.({ target: { value: new DataView(new ArrayBuffer(3)) } } as unknown as Event));
    expect(await screen.findByText(/Polar PMD/)).toBeVisible();

    await user.click(screen.getByRole("button", { name: /Pair Muse 2 \/ S/i }));
    // Twelve mid-scale samples read as 0 µV: a flat electrode.
    const flat = new Uint8Array(20);
    for (let i = 0; i < 6; i += 1) flat.set([0x80, 0x08, 0x00], 2 + i * 3);
    if (state === "withdrawn") {
      await waitFor(() => expect(listeners.has(MUSE_EEG_CHAR_UUIDS.tp9)).toBe(true));
      announceWithdrawal("PUR-BIOMETRIC");
      const refusal = await screen.findByText(/Biometric consent is required/);
      const notify = listeners.get(MUSE_EEG_CHAR_UUIDS.tp9)!;
      act(() => {
        notify({ target: { value: new DataView(flat.buffer) } } as unknown as Event);
        notify({ target: { value: new DataView(new ArrayBuffer(5)) } } as unknown as Event);
      });
      ready.resolve();
      await waitFor(() => expect(radioDrops.has("muse")).toBe(true));
      expect(refusal).toBeVisible();
      expect(MockWs.instances).toHaveLength(1);
      expect(ws.readyState).toBe(MockWs.CLOSED);
      return;
    }
    expect(await screen.findByText(/Muse 2 \(ble\.muse\)/)).toBeVisible();
    act(() => listeners.get(MUSE_EEG_CHAR_UUIDS.tp9)?.({ target: { value: new DataView(flat.buffer) } } as unknown as Event));
    expect(await screen.findByText("Muse TP9 electrode contact lost (electrode flatline)")).toBeVisible();
    act(() => listeners.get(MUSE_EEG_CHAR_UUIDS.tp9)?.({ target: { value: new DataView(new ArrayBuffer(5)) } } as unknown as Event));
    expect(await screen.findByText(/Muse EEG/)).toBeVisible();

    act(() => radioDrops.get("polar")?.());
    await waitFor(() => expect(screen.queryByText(/Polar H10 \(ble\.polar_pmd\)/)).toBeNull());
    expect(
      sentActions().filter((m) => m.action === "unplug_sensor_stream").map((m) => m.stream_id),
    ).toEqual(expect.arrayContaining(["ble.polar_pmd.ecg", "ble.polar_pmd.rr", "ble.polar_pmd.acc"]));
    act(() => radioDrops.get("muse")?.());
    await waitFor(() => expect(screen.queryByText(/Muse 2 \(ble\.muse\)/)).toBeNull());
  });

  it("unplugs every paired stream when the bus asks for a biometric choice first", async () => {
    const disconnects = vi.fn();
    const makeChar = (uuid: string, listeners: Map<string, (ev: Event) => void>) => ({
      startNotifications: async function () { return this; },
      stopNotifications: async function () { return this; },
      writeValue: vi.fn(async (buf: BufferSource) => {
        const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf as ArrayBuffer);
        if (bytes[0] === 0x02) {
          listeners.get(uuid)?.({ target: { value: new DataView(new Uint8Array([0xf0, bytes[0], bytes[1], 0x00, 0x00]).buffer) } } as unknown as Event);
        }
      }),
      addEventListener: (_t: string, fn: (ev: Event) => void) => { listeners.set(uuid, fn); },
      removeEventListener: vi.fn(),
    });
    const btMock = {
      requestDevice: vi.fn(async () => {
        const listeners = new Map<string, (ev: Event) => void>();
        return {
          id: "polar-1",
          name: "Polar H10",
          gatt: {
            connected: true,
            connect: async () => ({
              getPrimaryService: async () => ({ getCharacteristic: async (u: number | string) => makeChar(String(u), listeners) }),
            }),
            disconnect: disconnects,
          },
        };
      }),
    };
    vi.stubGlobal("navigator", { bluetooth: btMock });
    const user = userEvent.setup();
    render(<BrowserSensorBusPanel />);
    await user.click(screen.getByRole("button", { name: /Pair Polar H10 PMD/i }));
    expect(await screen.findByText(/Polar H10 \(ble\.polar_pmd\)/)).toBeVisible();
    const ws = MockWs.instances[0];
    act(() => ws.triggerOpen());

    act(() => ws.onmessage?.({ data: JSON.stringify({ type: "biometric_choice_required" }) }));
    expect(await screen.findByText("Biometric consent is required before streaming sensor frames")).toBeVisible();
    await waitFor(() => expect(disconnects).toHaveBeenCalledTimes(1));
    expect(screen.queryByText(/Polar H10 \(ble\.polar_pmd\)/)).toBeNull();
    const unplugged = ws.sent
      .map((raw) => JSON.parse(raw) as { action: string; stream_id?: string })
      .filter((m) => m.action === "unplug_sensor_stream")
      .map((m) => m.stream_id);
    expect(unplugged).toEqual(expect.arrayContaining(["ble.polar_pmd.ecg", "ble.polar_pmd.rr", "ble.polar_pmd.acc"]));

    await user.click(screen.getByRole("button", { name: /Pair Polar H10 PMD/i }));
    expect(await screen.findByText(/Polar H10 \(ble\.polar_pmd\)/)).toBeVisible();
    const nextSocket = MockWs.instances[1];
    act(() => nextSocket.triggerOpen());
    act(() =>
      nextSocket.onmessage?.({
        data: JSON.stringify({ type: "error", code: "biometric_choice_required", msg: "Choose how biometric data is processed first" }),
      }),
    );
    expect(await screen.findByText("Choose how biometric data is processed first")).toBeVisible();
    await waitFor(() => expect(disconnects).toHaveBeenCalledTimes(2));
  });

  it("explains a missing browser API when pairing Ganglion, Cyton over Web Serial or Cyton over WebUSB", async () => {
    const navObj: Record<string, unknown> = { bluetooth: {}, serial: {}, usb: {} };
    vi.stubGlobal("navigator", navObj);
    const user = userEvent.setup();
    render(<BrowserSensorBusPanel />);
    delete navObj.bluetooth;
    delete navObj.serial;
    delete navObj.usb;
    await user.click(screen.getByRole("button", { name: /Pair OpenBCI Ganglion 4-ch/ }));
    expect(await screen.findByText("Web Bluetooth is not available in this browser")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Pair OpenBCI Cyton 8-ch \(WebSerial\)/ }));
    expect(await screen.findByText("Web Serial is not available in this browser")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Pair OpenBCI Cyton 8-ch \(WebUSB/ }));
    expect(await screen.findByText("WebUSB is not available in this browser")).toBeInTheDocument();
  });

  it("pairs Bluetooth SIG PLX (0x1822) and Health Thermometer (0x1809) profiles cleanly", async () => {
    const hooks: { notify?: (ev: Event) => void; drop?: () => void } = {};
    const btMock = {
      requestDevice: async () => ({
        id: "sig-1",
        name: "SIG Oximeter",
        addEventListener: (_t: string, fn: () => void) => {
          hooks.drop = fn;
        },
        removeEventListener: vi.fn(),
        gatt: {
          connected: true,
          connect: async () => ({
            getPrimaryService: async (svc: number | string) => {
              if (svc === 0x180f || svc === 0x180a) throw new Error("absent");
              return {
                getCharacteristic: async () => ({
                  startNotifications: async function () {
                    return this;
                  },
                  stopNotifications: async function () {
                    return this;
                  },
                  addEventListener: (_t: string, fn: (ev: Event) => void) => {
                    hooks.notify = fn;
                  },
                  removeEventListener: vi.fn(),
                }),
              };
            },
          }),
          disconnect: vi.fn(),
        },
      }),
    };
    vi.stubGlobal("navigator", { bluetooth: btMock });
    const user = userEvent.setup();
    render(<BrowserSensorBusPanel />);

    await user.click(screen.getByRole("button", { name: /Pair BLE Pulse Oximeter SpO2/i }));
    expect(await screen.findByText(/SIG Oximeter \(ble\.plx\)/)).toBeVisible();
    const ws = MockWs.instances[0];
    act(() => ws.triggerOpen());

    const buf = new ArrayBuffer(5);
    const dv = new DataView(buf);
    dv.setUint8(0, 0);
    dv.setUint16(1, 0xf3d9, true); // 98.5 %
    dv.setUint16(3, 68, true); // 68 bpm
    act(() => hooks.notify?.({ target: { value: dv } } as unknown as Event));
    expect(
      ws.sent.some((raw) => {
        const msg = JSON.parse(raw) as { action: string; frame?: { stream_id: string } };
        return msg.action === "ingest_frame" && msg.frame?.stream_id === "ble.plx";
      }),
    ).toBe(true);
    act(() => hooks.drop?.());
    await waitFor(() => expect(screen.queryByText(/SIG Oximeter \(ble\.plx\)/)).toBeNull());

    await user.click(screen.getByRole("button", { name: /Pair BLE Health Thermometer/i }));
    expect(await screen.findByText(/SIG Oximeter \(ble\.thermometer\)/)).toBeVisible();
  });

  it("pairs Polar Verity Sense PMD, forwards PPG/PPI frames, reports packet errors, and handles radio drop", async () => {
    const listeners = new Map<string, (ev: Event) => void>();
    let radioDropCb: (() => void) | null = null;
    const makeChar = (uuid: string) => ({
      startNotifications: vi.fn().mockResolvedValue(undefined),
      stopNotifications: vi.fn().mockResolvedValue(undefined),
      writeValue: vi.fn(async (buf: BufferSource) => {
        const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf as ArrayBuffer);
        if (bytes[0] === 0x02) {
          const ack = new DataView(new Uint8Array([0xf0, 0x02, bytes[1], 0x00]).buffer);
          listeners.get("fb005c81-02e7-f387-1cad-8acd2d8df0c8")?.({ target: { value: ack } } as unknown as Event);
        }
      }),
      addEventListener: (_t: string, fn: (ev: Event) => void) => { listeners.set(uuid, fn); },
      removeEventListener: vi.fn(),
    });
    const btMock = {
      requestDevice: vi.fn(async () => ({
        id: "verity-ui-1",
        name: "Polar Sense 9988",
        addEventListener: (_t: string, fn: () => void) => { radioDropCb = fn; },
        removeEventListener: vi.fn(),
        gatt: {
          connected: true,
          connect: async () => ({
            getPrimaryService: async () => ({
              getCharacteristic: async (u: number | string) => makeChar(String(u)),
            }),
          }),
          disconnect: vi.fn(),
        },
      })),
    };
    vi.stubGlobal("navigator", { bluetooth: btMock });
    const user = userEvent.setup();
    render(<BrowserSensorBusPanel />);
    await user.click(screen.getByRole("button", { name: /Pair Polar Verity Sense PMD/i }));
    expect(await screen.findByText(/Polar Sense 9988 \(ble\.polar_verity\)/)).toBeVisible();

    const ws = MockWs.instances[0];
    act(() => ws.triggerOpen());
    const configured = ws.sent
      .map((raw) => JSON.parse(raw) as { action: string; stream_id?: string })
      .filter((m) => m.action === "configure_sensor_bus")
      .map((m) => m.stream_id);
    expect(configured).toEqual(
      expect.arrayContaining(["ble.polar_verity.ppg", "ble.polar_verity.ppi", "ble.polar_verity.acc"]),
    );

    const dataCb = listeners.get("fb005c82-02e7-f387-1cad-8acd2d8df0c8");
    const ppiPkt = new DataView(new Uint8Array([0x03, 0, 0, 0, 0, 0, 0, 0, 0, 0x00, 68, 0x72, 0x03, 0x0a, 0x00, 0x06]).buffer);
    act(() => dataCb?.({ target: { value: ppiPkt } } as unknown as Event));
    const ingested = ws.sent
      .map((raw) => JSON.parse(raw) as { action: string; frame?: { stream_id: string } })
      .filter((m) => m.action === "ingest_frame");
    expect(ingested.some((m) => m.frame?.stream_id === "ble.polar_verity.ppi")).toBe(true);

    // Invalid packet triggers onError banner
    act(() => dataCb?.({ target: { value: new DataView(new Uint8Array([0x01, 0x00]).buffer) } } as unknown as Event));
    expect(await screen.findByText(/at least 10 bytes/)).toBeVisible();

    // Unexpected radio drop detaches Verity session and unplugs its child streams
    act(() => radioDropCb?.());
    await waitFor(() => expect(screen.queryByText(/Polar Sense 9988/)).toBeNull());
    const unplugged = ws.sent
      .map((raw) => JSON.parse(raw) as { action: string; stream_id?: string })
      .filter((m) => m.action === "unplug_sensor_stream")
      .map((m) => m.stream_id);
    expect(unplugged).toEqual(
      expect.arrayContaining(["ble.polar_verity.ppg", "ble.polar_verity.ppi", "ble.polar_verity.acc"]),
    );
  });

  // C1 covers a real server refusal and withdrawal. This fixture also holds the
  // socket in CONNECTING until after a withdrawal or a delayed device selection.
  it.each(["legacy", "refusal", "connecting", "pairing", "cancelled"])(
    "retires the browser sensor and its queued writes on %s", async (scenario) => {
      const snapshots: Array<{ count: number; error: string | null }> = [];
      const ready = Promise.withResolvers<void>();
      const disconnected = vi.fn();
      const btMock = {
        requestDevice: async () => ({
          id: "polar-snap",
          name: "Polar H10",
          gatt: {
            connected: true,
            connect: async () => ({
              getPrimaryService: async () => ({
                getCharacteristic: async () => ({
                  startNotifications: async function () {
                    if (scenario === "pairing" || scenario === "cancelled") await ready.promise;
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
            disconnect: disconnected,
          },
        }),
      };
      vi.stubGlobal("navigator", { bluetooth: btMock });
      const user = userEvent.setup();

      render(
        <BrowserSensorBusPanel
          onSnapshotChange={(snap) =>
            snapshots.push({ count: snap.sessions.length, error: snap.busError })
          }
        />,
      );
      await user.click(screen.getByRole("button", { name: /Pair BLE Heart Rate & RR/ }));
      if (scenario === "pairing" || scenario === "cancelled") {
        announceWithdrawal("PUR-BIOMETRIC");
        await screen.findByText("Biometric consent is required before streaming sensor frames");
        if (scenario === "cancelled") {
          ready.reject(new Error("Device picker cancelled"));
          await waitFor(() => expect(screen.getByRole("button", { name: /Pair BLE Heart Rate & RR/ })).toBeEnabled());
          expect(snapshots.at(-1)?.error).toMatch(/Biometric consent is required/);
        } else {
          ready.resolve();
          await waitFor(() => expect(disconnected).toHaveBeenCalledOnce());
        }
        expect(MockWs.instances).toHaveLength(0);
      } else {
        await waitFor(() => expect(snapshots.some((s) => s.count === 1)).toBe(true));
        const ws = MockWs.instances[0]!;
        if (scenario === "connecting") {
          announceWithdrawal("PUR-BIOMETRIC");
          await waitFor(() => expect(disconnected).toHaveBeenCalledOnce());
          act(() => ws.triggerOpen());
          expect(ws.sent).toEqual([]);
        } else {
          act(() => ws.triggerOpen());
          const frame = { type: "error", code: "privacy_choice_required", purpose: "PUR-DEVICE" };
          act(() => ws.onmessage?.({ data: JSON.stringify(frame) }));
          expect(snapshots.at(-1)?.count).toBe(1);
          if (scenario === "refusal") {
            // Retirement must finish even if both the transport and radio fail.
            // C1 cannot force native send and GATT disconnect to throw during teardown.
            vi.spyOn(ws, "send").mockImplementationOnce(() => { throw new Error("Transport lost"); });
            disconnected.mockImplementationOnce(() => { throw new Error("Radio lost"); });
          }
          const refusal = scenario === "legacy"
            ? { type: "biometric_choice_required" }
            : { ...frame, purpose: "PUR-BIOMETRIC", reason: "withdrawn" };
          act(() => ws.onmessage?.({ data: JSON.stringify(refusal) }));
          expect(ws.readyState).toBe(MockWs.CLOSED);
          expect(ws.onmessage).toBeNull();
        }
      }
      await waitFor(() =>
        expect(
          snapshots.some(
            (s) =>
              s.count === 0 &&
              s.error === "Biometric consent is required before streaming sensor frames",
          ),
        ).toBe(true),
      );
    },
  );
});
