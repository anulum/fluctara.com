// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Unit tests for the browser-native universal sensor bus
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  BLE_HEART_RATE_MEASUREMENT_UUID,
  BLE_HEART_RATE_SERVICE_UUID,
  SCIENTIFIC_TIME_SCHEMA_V1,
  SIGNAL_FRAME_SCHEMA_V1,
  bleHeartRateToSignalFrame,
  buildSignalFrame,
  connectBleHeartRateSensor,
  connectSerialNdjsonSensor,
  detectBrowserSensorSupport,
  parseBleHeartRateMeasurement,
  parseSerialSensorLine,
  type BleCharacteristicLike,
  type NavigatorBluetoothLike,
  type NavigatorSerialLike,
} from "./sensor-bus";
import {
  devicesSocketUrl,
  listSensorPlugins,
  registerSensorPlugin,
  resetCustomSensorPlugins,
} from "./sensor-bus-plugins";
import { HANGING_STEP_MS } from "../../config/test/limits";

afterEach(() => {
  resetCustomSensorPlugins();
  vi.unstubAllGlobals();
});

describe("devicesSocketUrl & detectBrowserSensorSupport", () => {
  it("builds a cookie-authenticated /ws/devices URL and handles SSR absence of window", () => {
    expect(devicesSocketUrl()).toMatch(/^wss?:\/\/.*\/ws\/devices$/);
    expect(devicesSocketUrl()).not.toContain("token");
    vi.stubGlobal("window", undefined);
    expect(devicesSocketUrl()).toBe("/ws/devices");
  });

  it("detects Web Bluetooth, Web Serial, and WebUSB availability across navigator shapes", () => {
    expect(detectBrowserSensorSupport({ bluetooth: {}, serial: {}, usb: {} })).toEqual({
      webBluetooth: true,
      webSerial: true,
      webUsb: true,
    });
    expect(detectBrowserSensorSupport({})).toEqual({
      webBluetooth: false,
      webSerial: false,
      webUsb: false,
    });
    expect(detectBrowserSensorSupport()).toEqual({
      webBluetooth: false,
      webSerial: false,
      webUsb: false,
    });
    vi.stubGlobal("navigator", undefined);
    expect(detectBrowserSensorSupport()).toEqual({
      webBluetooth: false,
      webSerial: false,
      webUsb: false,
    });
  });
});

describe("buildSignalFrame", () => {
  const ch0 = [{ index: 0, channel_id: "c0", measure_id: "eeg.alpha", unit_ucum: "uV" }];

  it("constructs both live and simulated fluctara.frame.v1 payloads", () => {
    const live = buildSignalFrame({
      streamId: "eeg.live",
      sourceId: "headset-1",
      sourceKind: "eeg.ble",
      epochId: "ep-1",
      sequence: 3,
      numeratorHz: 250,
      channels: ch0,
      channelValues: [[1.5, -2.0]],
    });
    expect(live.schema).toBe(SIGNAL_FRAME_SCHEMA_V1);
    expect(live.time.schema).toBe(SCIENTIFIC_TIME_SCHEMA_V1);
    expect(live.time.role).toBe("host_receive");
    expect(live.time.origin).toBe("host_observed");
    expect("tick_rate_hz" in live.time).toBe(false);
    expect(live.sample_count).toBe(2);

    vi.stubGlobal("performance", undefined);
    const sim = buildSignalFrame({
      streamId: "eeg.sim",
      sourceId: "sim-1",
      sourceKind: "sensor.sim",
      epochId: "ep-2",
      sequence: 0,
      numeratorHz: 500,
      denominator: 2,
      simulated: true,
      uncertaintyNs: 100_000,
      channels: ch0,
      channelValues: [[0.5]],
    });
    expect(sim.time.role).toBe("synthetic_simulation");
    expect(sim.time.origin).toBe("synthetic");
    expect(sim.time.ticks).toBe(0);
  });

  const frameInput = {
    streamId: "ecg.polar",
    sourceId: "polar-h10",
    sourceKind: "acquisition_device",
    epochId: "ep-t",
    sequence: 0,
    numeratorHz: 130,
    channels: ch0,
    channelValues: [[1]],
  };

  it.each([
    ["source_device", "device_measured"],
    ["host_receive", "host_observed"],
    ["experiment_corrected", "corrected_estimate"],
    ["utc_wall", "wall_clock_observed"],
    ["utc_wall", "corrected_estimate"],
  ] as const)("accepts the explicit time role %s with its origin %s", (timeRole, timeOrigin) => {
    const frame = buildSignalFrame({ ...frameInput, timeRole, timeOrigin });
    expect(frame.time.role).toBe(timeRole);
    expect(frame.time.origin).toBe(timeOrigin);
  });

  it.each([
    ["source_device", "host_observed"],
    ["host_receive", "device_measured"],
    ["experiment_corrected", "synthetic"],
    ["utc_wall", "device_measured"],
    ["synthetic_simulation", "host_observed"],
  ] as const)("refuses the time role %s with the incompatible origin %s", (timeRole, timeOrigin) => {
    expect(() => buildSignalFrame({ ...frameInput, timeRole, timeOrigin })).toThrow(
      `Incompatible SignalFrame time role (${timeRole}) and origin (${timeOrigin})`,
    );
  });

  it("keeps a simulated frame synthetic whatever time role is requested", () => {
    const frame = buildSignalFrame({
      ...frameInput,
      simulated: true,
      timeRole: "source_device",
      timeOrigin: "device_measured",
    });
    expect(frame.time.role).toBe("synthetic_simulation");
    expect(frame.time.origin).toBe("synthetic");
  });

  it("rejects out-of-bound identifiers, rates, channel shapes, and non-finite values", () => {
    expect(() =>
      buildSignalFrame({
        streamId: "",
        sourceId: "s",
        sourceKind: "k",
        epochId: "e",
        sequence: 0,
        numeratorHz: 10,
        channels: ch0,
        channelValues: [[1]],
      }),
    ).toThrow(/streamId/);
    expect(() =>
      buildSignalFrame({
        streamId: "x".repeat(129),
        sourceId: "s",
        sourceKind: "k",
        epochId: "e",
        sequence: 0,
        numeratorHz: 10,
        channels: ch0,
        channelValues: [[1]],
      }),
    ).toThrow(/streamId/);
    expect(() =>
      buildSignalFrame({
        streamId: "ok",
        sourceId: "s",
        sourceKind: "k",
        epochId: "e",
        sequence: -1,
        numeratorHz: 10,
        channels: ch0,
        channelValues: [[1]],
      }),
    ).toThrow(/sequence/);
    expect(() =>
      buildSignalFrame({
        streamId: "ok",
        sourceId: "s",
        sourceKind: "k",
        epochId: "e",
        sequence: 1,
        numeratorHz: 0,
        channels: ch0,
        channelValues: [[1]],
      }),
    ).toThrow(/positive integers/);
    expect(() =>
      buildSignalFrame({
        streamId: "ok",
        sourceId: "s",
        sourceKind: "k",
        epochId: "e",
        sequence: 1,
        numeratorHz: 10,
        denominator: 0,
        channels: ch0,
        channelValues: [[1]],
      }),
    ).toThrow(/positive integers/);
    expect(() =>
      buildSignalFrame({
        streamId: "ok",
        sourceId: "s",
        sourceKind: "k",
        epochId: "e",
        sequence: 1,
        numeratorHz: 1,
        denominator: 2,
        channels: ch0,
        channelValues: [[1]],
      }),
    ).toThrow(/\[1, 4000\]/);
    expect(() =>
      buildSignalFrame({
        streamId: "ok",
        sourceId: "s",
        sourceKind: "k",
        epochId: "e",
        sequence: 1,
        numeratorHz: 4001,
        channels: ch0,
        channelValues: [[1]],
      }),
    ).toThrow(/\[1, 4000\]/);
    expect(() =>
      buildSignalFrame({
        streamId: "ok",
        sourceId: "s",
        sourceKind: "k",
        epochId: "e",
        sequence: 1,
        numeratorHz: 10,
        channels: [],
        channelValues: [],
      }),
    ).toThrow(/non-empty/);
    expect(() =>
      buildSignalFrame({
        streamId: "ok",
        sourceId: "s",
        sourceKind: "k",
        epochId: "e",
        sequence: 1,
        numeratorHz: 10,
        channels: ch0,
        channelValues: [[]],
      }),
    ).toThrow(/at least one sample/);
    expect(() =>
      buildSignalFrame({
        streamId: "ok",
        sourceId: "s",
        sourceKind: "k",
        epochId: "e",
        sequence: 1,
        numeratorHz: 10,
        channels: [
          ...ch0,
          { index: 1, channel_id: "c1", measure_id: "eeg.alpha", unit_ucum: "uV" },
        ],
        channelValues: [[1, 2], [1]],
      }),
    ).toThrow(/identical sample counts/);
    expect(() =>
      buildSignalFrame({
        streamId: "ok",
        sourceId: "s",
        sourceKind: "k",
        epochId: "e",
        sequence: 1,
        numeratorHz: 10,
        channels: ch0,
        channelValues: [[Number.NaN]],
      }),
    ).toThrow(/finite/);
  });
});

describe("BLE 0x180D / 0x2A37 parser and Web Bluetooth session", () => {
  it("requires whole RR intervals when the measurement declares them", () => {
    for (const bytes of [
      [0x10, 60],
      [0x10, 60, 0],
      [0x10, 60, 0, 4, 0],
      [0x19, 60, 0, 1, 0],
      [0x19, 60, 0, 1, 0, 0, 4, 0],
    ]) {
      const view = new DataView(Uint8Array.from(bytes).buffer);
      expect(() => parseBleHeartRateMeasurement(view)).toThrow(/RR interval/);
    }
    const packet = Uint8Array.of(0xff, 0x19, 60, 0, 1, 0, 0, 4, 0xff);
    const measurement = parseBleHeartRateMeasurement(new DataView(packet.buffer, 1, 7));
    expect(measurement.rrIntervalsMs).toEqual([1000]);
  });

  it("drops an incomplete RR packet without an error listener and reads the next one", async () => {
    let notify: ((event: Event) => void) | null = null;
    const characteristic: BleCharacteristicLike = {
      value: null,
      startNotifications: async () => characteristic,
      stopNotifications: async () => characteristic,
      addEventListener: (_type, listener) => {
        notify = listener;
      },
      removeEventListener: () => {
        notify = null;
      },
    };
    const service = { getCharacteristic: async () => characteristic };
    const server = { getPrimaryService: async () => service };
    const bluetooth: NavigatorBluetoothLike = {
      requestDevice: async () => ({
        id: "strap", name: "Strap",
        gatt: { connected: true, connect: async () => server, disconnect: () => undefined },
      }),
    };
    const frames: number[][] = [];
    const session = await connectBleHeartRateSensor({
      bluetooth, onFrame: (frame) => frames.push(frame.samples.values),
    });
    for (const bytes of [[0x10, 60, 0], [0x00, 64]]) {
      const value = new DataView(Uint8Array.from(bytes).buffer);
      notify!({ target: { value } } as unknown as Event);
    }
    expect(frames).toEqual([[64]]);
    await session.disconnect();
    expect(notify).toBeNull();
  });

  it("parses 8-bit/16-bit BPM, contact bits, energy expended, and 1/1024-s RR intervals", () => {
    expect(() => parseBleHeartRateMeasurement(new DataView(new ArrayBuffer(1)))).toThrow(
      /at least 2 bytes/,
    );
    const trunc16 = new Uint8Array([0x01, 0x40]);
    expect(() => parseBleHeartRateMeasurement(new DataView(trunc16.buffer))).toThrow(/truncated 16-bit/);
    const truncEnergy = new Uint8Array([0x08, 60, 0x01]);
    expect(() => parseBleHeartRateMeasurement(new DataView(truncEnergy.buffer))).toThrow(
      /truncated energy/,
    );

    // flags = 0x01 (uint16 HR) | 0x06 (contact supported & detected) | 0x08 (energy) | 0x10 (RR) = 0x1f
    const buf = new ArrayBuffer(9);
    const dv = new DataView(buf);
    dv.setUint8(0, 0x1f);
    dv.setUint16(1, 62, true);
    dv.setUint16(3, 145, true);
    dv.setUint16(5, 1024, true); // 1000 ms
    dv.setUint16(7, 512, true); // 500 ms
    const parsed = parseBleHeartRateMeasurement(dv);
    expect(parsed).toEqual({
      heartRateBpm: 62,
      energyExpendedKj: 145,
      contactSupported: true,
      contactDetected: true,
      rrIntervalsMs: [1000, 500],
    });
    const rrFrame = bleHeartRateToSignalFrame(parsed, {
      streamId: "ble.hr",
      sourceId: "h10",
      epochId: "ep",
      sequence: 1,
      ticksNs: 1000,
    });
    expect(rrFrame.channels[0].measure_id).toBe("cardiac.rr");
    expect(rrFrame.channels[0].unit_ucum).toBe("ms");
    expect(rrFrame.samples.values).toEqual([1000, 500]);
    expect(rrFrame.quality[0].severity).toBe("information");

    // flags = 0x04 (8-bit HR, contact supported & NOT detected, no RR)
    const lost = parseBleHeartRateMeasurement(new DataView(new Uint8Array([0x04, 75]).buffer));
    expect(lost.contactSupported).toBe(true);
    expect(lost.contactDetected).toBe(false);
    const hrFrame = bleHeartRateToSignalFrame(lost, {
      streamId: "ble.hr",
      sourceId: "h10",
      epochId: "ep",
      sequence: 2,
    });
    expect(hrFrame.channels[0].measure_id).toBe("cardiac.hr");
    expect(hrFrame.channels[0].unit_ucum).toBe("{beats}/min");
    expect(hrFrame.quality[0].severity).toBe("invalid");

    // Contact not supported -> empty quality annotations
    const plain = parseBleHeartRateMeasurement(new DataView(new Uint8Array([0x00, 68]).buffer));
    const plainFrame = bleHeartRateToSignalFrame(plain, {
      streamId: "ble.hr",
      sourceId: "h10",
      epochId: "ep",
      sequence: 3,
    });
    expect(plainFrame.quality).toEqual([]);
  });

  it("connects, streams notifications, and disconnects cleanly via Web Bluetooth", async () => {
    const noGattBt: NavigatorBluetoothLike = {
      requestDevice: async () => ({ id: "d0", gatt: null }),
    };
    await expect(
      connectBleHeartRateSensor({ bluetooth: noGattBt, onFrame: () => undefined }),
    ).rejects.toThrow(/GATT server/);

    let savedListener: ((ev: Event) => void) | null = null;
    let disconnectCalls = 0;
    let connectedFlag = true;
    const characteristic: BleCharacteristicLike = {
      value: new DataView(new Uint8Array([0x10, 60, 0x00, 0x04]).buffer), // 1024/1024s = 1000ms
      startNotifications: async () => characteristic,
      stopNotifications: async () => {
        throw new Error("radio gone");
      },
      addEventListener: (_type, fn) => {
        savedListener = fn;
      },
      removeEventListener: () => {
        savedListener = null;
      },
    };
    const bt: NavigatorBluetoothLike = {
      requestDevice: async (opts) => {
        expect(opts.filters[0].services[0]).toBe(BLE_HEART_RATE_SERVICE_UUID);
        return {
          id: "",
          name: null,
          gatt: {
            get connected() {
              return connectedFlag;
            },
            connect: async () => ({
              getPrimaryService: async (svc) => {
                expect(svc).toBe(BLE_HEART_RATE_SERVICE_UUID);
                return {
                  getCharacteristic: async (ch) => {
                    expect(ch).toBe(BLE_HEART_RATE_MEASUREMENT_UUID);
                    return characteristic;
                  },
                };
              },
            }),
            disconnect: () => {
              disconnectCalls += 1;
            },
          },
        };
      },
    };

    const errors: Error[] = [];
    const frames: number[][] = [];
    const session = await connectBleHeartRateSensor({
      bluetooth: bt,
      onError: (err) => errors.push(err),
      onFrame: (f) => frames.push(f.samples.values),
    });
    expect(session.label).toBe("ble-hr-device");

    // Fallback to characteristic.value when event target lacks value
    savedListener!({ target: null } as unknown as Event);
    expect(frames).toEqual([[1000]]);

    // Null view on both target and characteristic is ignored safely
    characteristic.value = null;
    savedListener!({ target: { value: null } } as unknown as Event);
    expect(frames).toHaveLength(1);

    const partial = new DataView(Uint8Array.of(0x10, 60, 0, 4, 0).buffer);
    savedListener!({ target: { value: partial } } as unknown as Event);
    expect(errors).toHaveLength(1);
    expect(errors[0]?.message).toMatch(/RR interval/);
    expect(frames).toEqual([[1000]]);

    // Event target carries DataView directly
    const directView = new DataView(new Uint8Array([0x00, 64]).buffer);
    savedListener!({ target: { value: directView } } as unknown as Event);
    expect(frames).toEqual([[1000], [64]]);

    await session.disconnect();
    expect(disconnectCalls).toBe(1);

    // C3 covers withdrawal during setup. Reuse this transport to count releases
    // even when the same server has already been reconnected by the browser.
    const started = Promise.withResolvers<void>();
    const ready = Promise.withResolvers<BleCharacteristicLike>();
    characteristic.startNotifications = () => {
      started.resolve();
      return ready.promise;
    };
    const controller = new AbortController();
    const pending = connectBleHeartRateSensor({
      bluetooth: bt, signal: controller.signal, onFrame: (f) => frames.push(f.samples.values),
    });
    await started.promise;
    controller.abort();
    expect(savedListener).toBeNull();
    expect(disconnectCalls).toBe(2);
    ready.resolve(characteristic);
    await expect(pending).rejects.toMatchObject({ name: "AbortError" });
    expect(disconnectCalls).toBe(2);

    connectedFlag = false;
    characteristic.startNotifications = async () => { throw new Error("link lost"); };
    await expect(connectBleHeartRateSensor({
      bluetooth: bt, onFrame: () => undefined,
    })).rejects.toThrow("link lost");
    expect(savedListener).toBeNull();
    expect(disconnectCalls).toBe(2);

    // New session where peripheral radio already dropped (connected === false) and named device
    connectedFlag = false;
    const namedBt: NavigatorBluetoothLike = {
      requestDevice: async () => ({
        id: "polar-1",
        name: "Polar H10",
        gatt: {
          connected: false,
          connect: async () => ({
            getPrimaryService: async () => ({
              getCharacteristic: async () => ({
                ...characteristic,
                startNotifications: async () => characteristic,
                stopNotifications: async () => characteristic,
              }),
            }),
          }),
          disconnect: () => {
            disconnectCalls += 1;
          },
        },
      }),
    };
    const session2 = await connectBleHeartRateSensor({
      bluetooth: namedBt,
      streamId: "custom.ble",
      epochId: "ep-custom",
      onFrame: () => undefined,
    });
    expect(session2.label).toBe("Polar H10");
    await session2.disconnect();
    expect(disconnectCalls).toBe(2);
  });
});

describe("Sensor plugin registry & Web Serial NDJSON sensor", () => {
  it("lists built-in plugins and registers custom descriptors", () => {
    expect(listSensorPlugins().map((p) => p.pluginId)).toEqual([
      "ble.heart_rate_0x180d",
      "ble.plx_spo2_0x1822",
      "ble.health_thermometer_0x1809",
      "ble.polar_pmd_ecg_acc",
      "ble.polar_verity_pmd_ppg_ppi",
      "ble.muse_2_s_eeg_ppg",
      "serial.ndjson_frame_v1",
      "serial.openbci_cyton",
      "serial.openbci_cyton_daisy",
      "usb.openbci_cyton_webusb",
      "usb.openbci_cyton_daisy_webusb",
      "ble.openbci_ganglion",
    ]);
    expect(() =>
      registerSensorPlugin({
        pluginId: "   ",
        displayName: "Bad",
        transport: "web_serial",
        defaultStreamId: "x",
        modality: "x",
      }),
    ).toThrow(/pluginId/);
    registerSensorPlugin({
      pluginId: "anulum.optical_v1",
      displayName: "ANULUM Optical Bridge",
      transport: "web_serial",
      defaultStreamId: "anulum.opt",
      modality: "fnirs.hbo",
    });
    registerSensorPlugin({
      pluginId: "anulum.optical_v1",
      displayName: "ANULUM Optical Bridge v2",
      transport: "web_serial",
      defaultStreamId: "anulum.opt",
      modality: "fnirs.hbo",
    });
    expect(listSensorPlugins()).toHaveLength(13);
  });

  describe("Web Serial heart rate units", () => {
    const defaults = { streamId: "serial.hr", sourceId: "usb", epochId: "ep", sequence: 1 };
    const canonical = buildSignalFrame({
      ...defaults,
      sourceKind: "serial",
      numeratorHz: 1,
      channels: [
        { index: 0, channel_id: "rr", measure_id: "cardiac.rr", unit_ucum: "ms" },
        { index: 1, channel_id: "hr", measure_id: "cardiac.hr", unit_ucum: "{beats}/min" },
      ],
      channelValues: [[800], [75]],
    });

    function parseBoth(unit: unknown) {
      const hr = { measure_id: "cardiac.hr", unit_ucum: unit };
      return [
        () => parseSerialSensorLine(JSON.stringify({ ...hr, channels: [[75]] }), defaults),
        () =>
          parseSerialSensorLine(
            JSON.stringify({
              ...canonical,
              channels: [canonical.channels[0], { ...canonical.channels[1], ...hr }],
            }),
            defaults,
          ),
      ];
    }

    it.each([undefined, "/min", "{beats}/min"])("accepts or supplies a rate for %s", (unit) => {
      const [compact, full] = parseBoth(unit);
      const expected = unit ?? "{beats}/min";
      expect(compact().channels[0].unit_ucum).toBe(expected);
      expect(full()).toEqual({
        ...canonical,
        channels: [canonical.channels[0], { ...canonical.channels[1], unit_ucum: expected }],
      });
    });

    it.each(["Pa", "uV", "", null, 42])("rejects %s in compact and full frames", (unit) => {
      for (const parse of parseBoth(unit)) {
        expect(parse).toThrow(/cardiac\.hr/);
      }
    });
  });

  // Exercise WebSerial chooser timing that Chromium cannot drive without a USB device.
  it.each(["chooser", "open"])("drops a serial selection cancelled during %s", async (stage) => {
    const controller = new AbortController();
    const events: string[] = [];
    await expect(connectSerialNdjsonSensor({
      signal: controller.signal,
      serial: {
        requestPort: async () => {
          if (stage === "chooser") controller.abort();
          return {
            open: async () => {
              events.push("opened");
              controller.abort();
            },
            close: async () => { events.push("closed"); },
            readable: null,
          };
        },
      },
      onFrame: () => events.push("frame"),
    })).rejects.toMatchObject({ name: "AbortError" });
    expect(events).toEqual(stage === "chooser" ? [] : ["opened", "closed"]);
  });

  it("releases a pending serial read on disconnect without reporting a sensor error", async () => {
    const pending = Promise.withResolvers<never>();
    const events: string[] = [];
    const session = await connectSerialNdjsonSensor({
      serial: {
        requestPort: async () => ({
          open: async () => undefined,
          close: async () => {
            events.push("closed");
          },
          readable: {
            getReader: () => ({
              read: () => pending.promise,
              cancel: async () => pending.reject(new Error("read cancelled")),
              releaseLock: () => events.push("released"),
            }),
          },
        }),
      },
      onFrame: () => events.push("frame"),
      onError: () => events.push("error"),
    });
    await session.disconnect();
    expect(events).toEqual(["released", "closed"]);
  });

  it("parses both canonical SignalFrame JSON and compact serial JSON lines", () => {
    const canonical = buildSignalFrame({
      streamId: "serial.1",
      sourceId: "u1",
      sourceKind: "serial",
      epochId: "ep",
      sequence: 1,
      numeratorHz: 100,
      channels: [{ index: 0, channel_id: "c0", measure_id: "eeg", unit_ucum: "uV" }],
      channelValues: [[1, 2]],
      ticksNs: 10,
    });
    expect(
      parseSerialSensorLine(JSON.stringify(canonical), {
        streamId: "d",
        sourceId: "s",
        epochId: "e",
        sequence: 2,
      }),
    ).toEqual(canonical);

    const compact = parseSerialSensorLine(
      JSON.stringify({
        stream_id: "serial.custom",
        sample_rate_hz: 500,
        measure_id: "eeg.gamma",
        unit_ucum: "uV",
        channels: [
          [10, 20],
          [30, 40],
        ],
      }),
      { streamId: "d", sourceId: "s", epochId: "e", sequence: 4 },
    );
    expect(compact.stream_id).toBe("serial.custom");
    expect(compact.sampling_rate.numerator_hz).toBe(500);
    expect(compact.channels).toHaveLength(2);

    const defaults = parseSerialSensorLine(JSON.stringify({ channels: [[5]] }), {
      streamId: "serial.def",
      sourceId: "s",
      epochId: "e",
      sequence: 5,
    });
    expect(defaults.stream_id).toBe("serial.def");
    expect(defaults.sampling_rate.numerator_hz).toBe(250);
    expect(defaults.channels[0].unit_ucum).toBe("uV");

    expect(() =>
      parseSerialSensorLine(JSON.stringify({ channels: [] }), {
        streamId: "d",
        sourceId: "s",
        epochId: "e",
        sequence: 1,
      }),
    ).toThrow(/non-empty channels/);
    expect(() =>
      parseSerialSensorLine(JSON.stringify({ channels: ["bad"] }), {
        streamId: "d",
        sourceId: "s",
        epochId: "e",
        sequence: 1,
      }),
    ).toThrow(/sample array/);
    // JSON has no NaN, so a device writes a missing sample as null; it is never a measured zero.
    for (const missing of [null, "", true, "12"]) {
      expect(() =>
        parseSerialSensorLine(JSON.stringify({ channels: [[1, missing]] }), {
          streamId: "d",
          sourceId: "s",
          epochId: "e",
          sequence: 1,
        }),
      ).toThrow(/finite numbers/);
    }
  });

  it("streams Web Serial NDJSON chunks, reports parse/read errors, and closes cleanly", async () => {
    let closedNoRead = false;
    const unreadableSerial: NavigatorSerialLike = {
      requestPort: async () => ({
        open: async () => undefined,
        close: async () => {
          closedNoRead = true;
        },
        readable: null,
      }),
    };
    await expect(
      connectSerialNdjsonSensor({ serial: unreadableSerial, onFrame: () => undefined }),
    ).rejects.toThrow(/readable stream/);
    expect(closedNoRead).toBe(true);

    const encoder = new TextEncoder();
    const chunks: Array<{ value?: Uint8Array; done: boolean }> = [
      { value: undefined, done: false },
      {
        value: encoder.encode(
          '\n{"measure_id":"cardiac.hr","unit_ucum":"Pa","channels":[[75]]}\n{"channels":[[1,2]]}\n{bad_json}\n',
        ),
        done: false,
      },
      { done: true },
    ];
    let idx = 0;
    const serialOk: NavigatorSerialLike = {
      requestPort: async () => ({
        open: async () => undefined,
        close: async () => {
          throw new Error("already closed");
        },
        readable: {
          getReader: () => ({
            read: async () => chunks[idx++] ?? { done: true },
            releaseLock: () => undefined,
            cancel: async () => {
              throw new Error("already cancelled");
            },
          }),
        },
      }),
    };
    const rx: string[] = [];
    const errs: string[] = [];
    const s1 = await connectSerialNdjsonSensor({
      serial: serialOk,
      onFrame: (f) => rx.push(f.stream_id),
      onError: (e) => errs.push(e.message),
    });
    await vi.waitFor(() => expect(rx).toEqual(["serial.biosignal"]), { timeout: HANGING_STEP_MS });
    await s1.disconnect();
    expect(errs).toHaveLength(2);
    expect(errs[0]).toMatch(/cardiac\.hr/);

    // Non-Error parse throw & non-Error read throw while active
    let readStep = 0;
    const serialErrs: NavigatorSerialLike = {
      requestPort: async () => ({
        open: async () => undefined,
        close: async () => undefined,
        readable: {
          getReader: () => ({
            read: async () => {
              readStep += 1;
              if (readStep === 1) {
                throw "usb_unplugged";
              }
              return { done: true };
            },
            releaseLock: () => undefined,
            cancel: async () => undefined,
          }),
        },
      }),
    };
    const readErrMsgs: string[] = [];
    const s2 = await connectSerialNdjsonSensor({
      serial: serialErrs,
      streamId: "serial.2",
      epochId: "ep-2",
      baudRate: 230_400,
      onFrame: () => {
        throw "callback_string_throw";
      },
      onError: (e) => readErrMsgs.push(e.message),
    });
    await vi.waitFor(() => expect(readErrMsgs).toEqual(["Serial sensor read failed"]), { timeout: HANGING_STEP_MS });
    await s2.disconnect();

    // Cover non-Error throw inside line processing + real Error read throw
    let step3 = 0;
    const serialCallbackThrow: NavigatorSerialLike = {
      requestPort: async () => ({
        open: async () => undefined,
        close: async () => undefined,
        readable: {
          getReader: () => ({
            read: async () => {
              step3 += 1;
              if (step3 === 1) {
                return { value: encoder.encode('{"channels":[[7]]}\n'), done: false };
              }
              throw new Error("cable pulled");
            },
            releaseLock: () => undefined,
            cancel: async () => undefined,
          }),
        },
      }),
    };
    const msgs3: string[] = [];
    const s3 = await connectSerialNdjsonSensor({
      serial: serialCallbackThrow,
      onFrame: () => {
        throw "non_error_line_fault";
      },
      onError: (e) => msgs3.push(e.message),
    });
    await vi.waitFor(() =>
      expect(msgs3).toEqual(["Invalid serial sensor line", "cable pulled"]), { timeout: HANGING_STEP_MS },
    );
    await s3.disconnect();
  });
});
