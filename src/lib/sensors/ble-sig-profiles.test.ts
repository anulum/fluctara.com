// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Unit tests for Bluetooth SIG 0x1822 PLX, 0x1809 HTS, 0x180F BAS, and 0x180A DIS

import { describe, expect, it, vi } from "vitest";
import {
  BLE_BATTERY_LEVEL_UUID,
  BLE_BATTERY_SERVICE_UUID,
  BLE_BATTERY_SOURCE_KIND,
  BLE_DEVICE_INFO_SERVICE_UUID,
  BLE_DIS_FIRMWARE_REVISION_UUID,
  BLE_DIS_MANUFACTURER_NAME_UUID,
  BLE_HEALTH_THERMOMETER_SERVICE_UUID,
  BLE_INTERMEDIATE_TEMPERATURE_UUID,
  BLE_PLX_CONTINUOUS_UUID,
  BLE_PLX_SERVICE_UUID,
  BLE_PLX_SOURCE_KIND,
  BLE_PLX_SPOT_CHECK_UUID,
  BLE_TEMPERATURE_MEASUREMENT_UUID,
  BLE_THERMOMETER_SOURCE_KIND,
  bleBatteryToSignalFrame,
  blePlxToSignalFrame,
  bleTemperatureToSignalFrame,
  connectBleSigProfileSensor,
  decodeIeee11073Float,
  decodeIeee11073Sfloat,
  parseBleBatteryLevel,
  parseBleDisText,
  parseBlePlxMeasurement,
  parseBleTemperatureMeasurement,
} from "./ble-sig-profiles";
import type { NavigatorBluetoothLike, SignalFrameV1 } from "../sensor-bus";

const encSfloat = (m: number, e: number) => (((e & 0x0f) << 12) | (m & 0x0fff)) >>> 0;
const encFloat = (m: number, e: number) => (((e & 0xff) << 24) | (m & 0x00ffffff)) >>> 0;

function packU16s(first: number, words: number[]): Uint8Array {
  const buf = new ArrayBuffer(1 + words.length * 2);
  const dv = new DataView(buf);
  dv.setUint8(0, first);
  words.forEach((w, i) => dv.setUint16(1 + i * 2, w, true));
  return new Uint8Array(buf);
}

function packTemp(flags: number, rawFloat: number, extra: number[] = []): Uint8Array {
  const buf = new ArrayBuffer(5 + extra.length);
  const dv = new DataView(buf);
  dv.setUint8(0, flags);
  dv.setUint32(1, rawFloat, true);
  extra.forEach((b, i) => dv.setUint8(5 + i, b));
  return new Uint8Array(buf);
}

describe("IEEE-11073 SFLOAT and FLOAT decoders (cross-runtime golden vectors)", () => {
  it("decodes valid SFLOAT/FLOAT numbers and fails closed on all 5 sentinels", () => {
    expect(BLE_PLX_SERVICE_UUID).toBe(0x1822);
    expect(BLE_PLX_SPOT_CHECK_UUID).toBe(0x2a5e);
    expect(BLE_PLX_CONTINUOUS_UUID).toBe(0x2a5f);
    expect(BLE_HEALTH_THERMOMETER_SERVICE_UUID).toBe(0x1809);
    expect(BLE_TEMPERATURE_MEASUREMENT_UUID).toBe(0x2a1c);
    expect(BLE_INTERMEDIATE_TEMPERATURE_UUID).toBe(0x2a1e);
    expect(BLE_BATTERY_SERVICE_UUID).toBe(0x180f);
    expect(BLE_BATTERY_LEVEL_UUID).toBe(0x2a19);
    expect(BLE_DEVICE_INFO_SERVICE_UUID).toBe(0x180a);

    expect(decodeIeee11073Sfloat(encSfloat(985, -1))).toBeCloseTo(98.5, 9);
    expect(decodeIeee11073Sfloat(encSfloat(-125, -1))).toBeCloseTo(-12.5, 9);
    expect(decodeIeee11073Sfloat(encSfloat(35, 1))).toBeCloseTo(350, 9);
    for (const s of [0x07fe, 0x07ff, 0x0800, 0x0801, 0x0802]) {
      expect(() => decodeIeee11073Sfloat(s)).toThrow(/sentinel/);
    }
    expect(() => decodeIeee11073Sfloat(-1)).toThrow(/uint16/);
    expect(() => decodeIeee11073Sfloat(0x10000)).toThrow(/uint16/);

    expect(decodeIeee11073Float(encFloat(3675, -2))).toBeCloseTo(36.75, 9);
    expect(decodeIeee11073Float(encFloat(986, -1))).toBeCloseTo(98.6, 9);
    expect(decodeIeee11073Float(encFloat(-55, -1))).toBeCloseTo(-5.5, 9);
    expect(decodeIeee11073Float(encFloat(2, 2))).toBeCloseTo(200, 9);
    for (const s of [0x007ffffe, 0x007fffff, 0x00800000, 0x00800001, 0x00800002]) {
      expect(() => decodeIeee11073Float(s)).toThrow(/sentinel/);
    }
    expect(() => decodeIeee11073Float(-1)).toThrow(/uint32/);
    expect(() => decodeIeee11073Float(0x100000000)).toThrow(/uint32/);

    const spy = vi.spyOn(Number, "isFinite").mockReturnValueOnce(false);
    expect(() => decodeIeee11073Float(encFloat(100, 0))).toThrow(/overflow/);
    spy.mockRestore();
  });
});

describe("PLX 0x1822, Health Thermometer 0x1809, Battery 0x180F, and DIS 0x180A parsers", () => {
  it("parses PLX continuous and spot-check payloads across all flags and refuses invalid data", () => {
    const min = parseBlePlxMeasurement(packU16s(0x00, [encSfloat(985, -1), encSfloat(68, 0)]));
    expect(min.spo2Pct).toBeCloseTo(98.5, 9);
    expect(min.pulseRateBpm).toBe(68);

    const contFull = new Uint8Array([
      ...packU16s(0x1f, [
        encSfloat(980, -1), encSfloat(72, 0),
        encSfloat(982, -1), encSfloat(73, 0),
        encSfloat(979, -1), encSfloat(71, 0),
        0x0020,
      ]),
      0x04, 0x01, 0x00,
      encSfloat(45, -1) & 0xff, (encSfloat(45, -1) >> 8) & 0xff,
    ]);
    const parsedFull = parseBlePlxMeasurement(new DataView(contFull.buffer), "continuous");
    expect(parsedFull.spo2FastPct).toBeCloseTo(98.2, 9);
    expect(parsedFull.spo2SlowPct).toBeCloseTo(97.9, 9);
    expect(parsedFull.deviceAndSensorStatus).toBe(0x000104);
    expect(parsedFull.pulseAmplitudeIndexPct).toBeCloseTo(4.5, 9);

    const spotFull = new Uint8Array([
      ...packU16s(0x1f, [encSfloat(975, -1), encSfloat(64, 0)]),
      0xea, 0x07, 12, 6, 3, 15, 45, // 2026-12-06 03:15:45
      0x10, 0x00,
      0x01, 0x00, 0x00,
      encSfloat(32, -1) & 0xff, (encSfloat(32, -1) >> 8) & 0xff,
    ]);
    const spot = parseBlePlxMeasurement(spotFull, "spot_check");
    expect(spot.timestamp).toEqual({ year: 2026, month: 12, day: 6, hour: 3, minute: 15, second: 45 });
    expect(spot.deviceClockNotSet).toBe(true);
    expect(spot.pulseAmplitudeIndexPct).toBeCloseTo(3.2, 9);

    const spotMin = parseBlePlxMeasurement(packU16s(0x00, [encSfloat(99, 0), encSfloat(60, 0)]), "spot_check");
    expect(spotMin.deviceClockNotSet).toBe(false);

    expect(() => parseBlePlxMeasurement(new Uint8Array(3))).toThrow(/>= 5/);
    expect(() => parseBlePlxMeasurement(packU16s(0, [encSfloat(105, 0), encSfloat(70, 0)]))).toThrow(/range/);
    expect(() => parseBlePlxMeasurement(packU16s(0, [encSfloat(98, 0), encSfloat(350, 0)]))).toThrow(/range/);
    expect(() => parseBlePlxMeasurement(packU16s(0x01, [encSfloat(98, 0), encSfloat(70, 0)]))).toThrow(/Truncated SFLOAT/);
    expect(() => parseBlePlxMeasurement(packU16s(0x04, [encSfloat(98, 0), encSfloat(70, 0)]))).toThrow(/measurement status/);
    expect(() => parseBlePlxMeasurement(packU16s(0x08, [encSfloat(98, 0), encSfloat(70, 0)]))).toThrow(/sensor status/);
    expect(() => parseBlePlxMeasurement(packU16s(0x10, [encSfloat(98, 0), encSfloat(70, 0), encSfloat(150, 0)]))).toThrow(/PAI/);
    expect(() => parseBlePlxMeasurement(new Uint8Array([...packU16s(0, [encSfloat(98, 0), encSfloat(70, 0)]), 0]))).toThrow(/trailing/);
    expect(() => parseBlePlxMeasurement(packU16s(0x01, [encSfloat(98, 0), encSfloat(70, 0)]), "spot_check")).toThrow(/Date Time/);
    expect(() =>
      parseBlePlxMeasurement(
        new Uint8Array([...packU16s(0x01, [encSfloat(98, 0), encSfloat(70, 0)]), 0xb0, 0x04, 1, 1, 0, 0, 0]),
        "spot_check",
      ),
    ).toThrow(/Invalid GATT Date Time/);
  });

  it("parses Health Thermometer, Battery, DIS, and builds canonical SignalFrameV1 payloads", () => {
    const tCel = parseBleTemperatureMeasurement(
      packTemp(0x06, encFloat(3675, -2), [0xea, 0x07, 12, 6, 4, 0, 0, 2]),
    );
    expect(tCel.celsius).toBeCloseTo(36.75, 9);
    expect(tCel.temperatureType).toBe("body");

    const tFahr = parseBleTemperatureMeasurement(packTemp(0x01, encFloat(986, -1)));
    expect(tFahr.celsius).toBeCloseTo(37.0, 5);
    expect(tFahr.sourceUnit).toBe("[degF]");

    expect(() => parseBleTemperatureMeasurement(new Uint8Array(2))).toThrow(/>= 5/);
    expect(() => parseBleTemperatureMeasurement(packTemp(0x00, encFloat(120, 0)))).toThrow(/physical range/);
    expect(() => parseBleTemperatureMeasurement(packTemp(0x04, encFloat(365, -1)))).toThrow(/temperature type/);
    expect(() => parseBleTemperatureMeasurement(packTemp(0x04, encFloat(365, -1), [99]))).toThrow(/Unknown HTS/);
    expect(() => parseBleTemperatureMeasurement(packTemp(0x00, encFloat(365, -1), [0]))).toThrow(/trailing/);

    expect(parseBleBatteryLevel(new Uint8Array([87]))).toBe(87);
    expect(() => parseBleBatteryLevel(new Uint8Array([]))).toThrow(/0\.\.100/);
    expect(() => parseBleBatteryLevel(new Uint8Array([101]))).toThrow(/0\.\.100/);

    expect(parseBleDisText(new Uint8Array([...new TextEncoder().encode("Nonin"), 0, 0]))).toBe("Nonin");
    expect(() => parseBleDisText(new Uint8Array([0, 0]))).toThrow(/Invalid DIS/);
    expect(() => parseBleDisText(new Uint8Array([0x80]))).toThrow(/not valid UTF-8/);
    expect(() => parseBleDisText(new Uint8Array([65, 7, 66]))).toThrow(/Invalid DIS/);

    const plxFrame = blePlxToSignalFrame(
      parseBlePlxMeasurement(
        new Uint8Array([
          ...packU16s(0x1f, [encSfloat(975, -1), encSfloat(64, 0)]),
          0, 0, 0, 0, 0, 0, 0,
          0, 0,
          1, 0, 0,
          encSfloat(32, -1) & 0xff, (encSfloat(32, -1) >> 8) & 0xff,
        ]),
        "spot_check",
      ),
      { streamId: "ble.plx", sourceId: "p1", epochId: "ep", sequence: 1, ticksNs: 10, deviceInfo: { manufacturer: "Nonin", model: "WristOx2" } },
    );
    expect(plxFrame.source.source_kind).toBe(BLE_PLX_SOURCE_KIND);
    expect(plxFrame.channels).toHaveLength(3);
    expect(plxFrame.quality.map((q) => q.code)).toEqual(["ble.plx_sensor_status_flag", "ble.plx_device_clock_unset"]);

    const tempWarn = bleTemperatureToSignalFrame(
      parseBleTemperatureMeasurement(packTemp(0x00, encFloat(220, -1))),
      { streamId: "ble.temp", sourceId: "t1", epochId: "ep", sequence: 1, ticksNs: 20 },
    );
    expect(tempWarn.source.source_kind).toBe(BLE_THERMOMETER_SOURCE_KIND);
    expect(tempWarn.quality[0].code).toBe("ble.temp_out_of_physiological_band");

    const batLow = bleBatteryToSignalFrame(10, { streamId: "ble.bat", sourceId: "p1", epochId: "ep", sequence: 1, ticksNs: 30 });
    expect(batLow.source.source_kind).toBe(BLE_BATTERY_SOURCE_KIND);
    expect(batLow.quality[0].code).toBe("ble.battery_low");
    const batOk = bleBatteryToSignalFrame(90, { streamId: "ble.bat", sourceId: "p1", epochId: "ep", sequence: 2, ticksNs: 40 });
    expect(batOk.quality).toEqual([]);
    expect(() => bleBatteryToSignalFrame(101, { streamId: "ble.bat", sourceId: "p1", epochId: "ep", sequence: 1 })).toThrow(/0\.\.100/);
  });
});

describe("connectBleSigProfileSensor lifecycle", () => {
  it("connects PLX (falling back to spot-check), reads DIS & Battery, emits frames, and disconnects", async () => {
    const hooks: { notify?: (ev: Event) => void; drop?: () => void } = {};
    const disconnectSpy = vi.fn();
    let failStop = false;
    const spotChar = {
      value: null as DataView | null,
      startNotifications: async function () { return this; },
      stopNotifications: async function () {
        if (failStop) throw new Error("closed");
        return this;
      },
      addEventListener: (_t: string, fn: (ev: Event) => void) => { hooks.notify = fn; },
      removeEventListener: vi.fn(),
    };
    const enc = new TextEncoder();
    const bt: NavigatorBluetoothLike = {
      requestDevice: async () => ({
        id: "",
        name: "WristOx2",
        addEventListener: (_t, fn) => { hooks.drop = fn; },
        removeEventListener: vi.fn(),
        gatt: {
          connected: true,
          connect: async () => ({
            getPrimaryService: async (svc) => {
              if (svc === BLE_PLX_SERVICE_UUID) {
                return {
                  getCharacteristic: async (u) => {
                    if (u === BLE_PLX_CONTINUOUS_UUID) throw new Error("no continuous");
                    return spotChar;
                  },
                };
              }
              if (svc === BLE_DEVICE_INFO_SERVICE_UUID) {
                return {
                  getCharacteristic: async (u) => {
                    if (u === BLE_DIS_FIRMWARE_REVISION_UUID) throw new Error("no fw");
                    const txt = u === BLE_DIS_MANUFACTURER_NAME_UUID ? "Nonin" : "WristOx2";
                    return {
                      startNotifications: async function () { return this; },
                      stopNotifications: async function () { return this; },
                      addEventListener: vi.fn(),
                      removeEventListener: vi.fn(),
                      readValue: async () => new DataView(enc.encode(txt).buffer),
                    };
                  },
                };
              }
              return {
                getCharacteristic: async () => ({
                  startNotifications: async function () { return this; },
                  stopNotifications: async function () { return this; },
                  addEventListener: vi.fn(),
                  removeEventListener: vi.fn(),
                  readValue: async () => new DataView(new Uint8Array([80]).buffer),
                }),
              };
            },
          }),
          disconnect: disconnectSpy,
        },
      }),
    };

    const frames: SignalFrameV1[] = [];
    const errors: Error[] = [];
    const unexpected = vi.fn();
    const session = await connectBleSigProfileSensor({
      profile: "plx",
      bluetooth: bt,
      onFrame: (f) => frames.push(f),
      onError: (e) => errors.push(e),
      onUnexpectedDisconnect: unexpected,
    });
    expect(frames).toHaveLength(1); // initial battery frame
    expect(frames[0].stream_id).toBe("ble.plx.battery");
    expect(frames[0].source.manufacturer).toBe("Nonin");

    hooks.notify?.({ target: {} } as unknown as Event);
    const dv = new DataView(packU16s(0x00, [encSfloat(98, 0), encSfloat(70, 0)]).buffer);
    spotChar.value = dv;
    hooks.notify?.({ target: null } as unknown as Event);
    expect(frames).toHaveLength(2);
    expect(frames[1].stream_id).toBe("ble.plx");

    hooks.notify?.({ target: { value: new DataView(new Uint8Array([0, 0]).buffer) } } as unknown as Event);
    expect(errors).toHaveLength(1);

    failStop = true;
    await session.disconnect();
    hooks.drop?.();
    expect(unexpected).not.toHaveBeenCalled();
    expect(disconnectSpy).toHaveBeenCalledTimes(1);
  });

  it("connects Health Thermometer without optional DIS/Battery, covers continuous PLX, non-Error throw, and unexpected drop", async () => {
    const noGatt: NavigatorBluetoothLike = { requestDevice: async () => ({ id: "x", gatt: null }) };
    await expect(
      connectBleSigProfileSensor({ profile: "thermometer", bluetooth: noGatt, onFrame: () => undefined }),
    ).rejects.toThrow(/GATT/);

    const hooks: { notify?: (ev: Event) => void; drop?: () => void } = {};
    const unexpected = vi.fn();
    const errs: Error[] = [];
    let throwStr = false;
    const bt: NavigatorBluetoothLike = {
      requestDevice: async () => ({
        id: "",
        addEventListener: (_t, fn) => { hooks.drop = fn; },
        removeEventListener: vi.fn(),
        gatt: {
          connected: false,
          connect: async () => ({
            getPrimaryService: async (svc) => {
              if (svc !== BLE_HEALTH_THERMOMETER_SERVICE_UUID && svc !== BLE_PLX_SERVICE_UUID) {
                throw new Error("optional absent");
              }
              return {
                getCharacteristic: async () => ({
                  startNotifications: async function () { return this; },
                  stopNotifications: async function () { return this; },
                  addEventListener: (_t: string, fn: (ev: Event) => void) => { hooks.notify = fn; },
                  removeEventListener: vi.fn(),
                }),
              };
            },
          }),
          disconnect: vi.fn(),
        },
      }),
    };

    const frames: SignalFrameV1[] = [];
    const hts = await connectBleSigProfileSensor({
      profile: "thermometer",
      bluetooth: bt,
      onFrame: (f) => {
        if (throwStr) throw "boom";
        frames.push(f);
      },
      onError: (e) => errs.push(e),
      onUnexpectedDisconnect: unexpected,
    });
    expect(hts.label).toBe("ble-hts-device");
    hooks.notify?.({ target: { value: new DataView(packTemp(0x00, encFloat(368, -1)).buffer) } } as unknown as Event);
    expect(frames[0].stream_id).toBe("ble.thermometer");
    throwStr = true;
    hooks.notify?.({ target: { value: new DataView(packTemp(0x00, encFloat(368, -1)).buffer) } } as unknown as Event);
    expect(errs[0].message).toBe("BLE SIG profile decode failed");
    hooks.drop?.();
    expect(unexpected).toHaveBeenCalledTimes(1);
    await hts.disconnect();

    // Continuous PLX path with optional DIS and Battery characteristics lacking readValue()
    const btNoRead: NavigatorBluetoothLike = {
      requestDevice: async () => ({
        id: "plx-noread",
        gatt: {
          connected: true,
          connect: async () => ({
            getPrimaryService: async () => ({
              getCharacteristic: async () => ({
                startNotifications: async function () { return this; },
                stopNotifications: async function () { return this; },
                addEventListener: vi.fn(),
                removeEventListener: vi.fn(),
              }),
            }),
          }),
          disconnect: vi.fn(),
        },
      }),
    };
    const plx = await connectBleSigProfileSensor({
      profile: "plx",
      bluetooth: btNoRead,
      onFrame: () => undefined,
    });
    expect(plx.pluginId).toBe("ble.plx_spo2_0x1822");
    await plx.disconnect();
  });
});
