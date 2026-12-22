// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Bluetooth SIG Standard GATT Profiles (0x1822 PLX, 0x1809 HTS, 0x180F BAS, 0x180A DIS)
// Primary specifications: Bluetooth SIG GATT Specification Supplement (2026-09-09)
// Table 2.1 (medfloat16/medfloat32), §3.239 (Temperature Measurement), §3.242
// (Temperature Type), and Bluetooth SIG Pulse Oximeter Service v1.0.1 (0x2A5E/0x2A5F).

import {
  buildSignalFrame,
  type SignalChannelDescriptor,
  type SignalFrameV1,
  type SignalQualityAnnotation,
} from "../sensor-frame";
import type {
  BleCharacteristicLike,
  BleGattServerConnectionLike,
  BrowserSensorSession,
  NavigatorBluetoothLike,
} from "../sensor-bus";

/** Bluetooth SIG Pulse Oximeter Service UUID (0x1822). */
export const BLE_PLX_SERVICE_UUID = 0x1822;

/** Bluetooth SIG PLX Spot-Check Measurement characteristic UUID (0x2A5E). */
export const BLE_PLX_SPOT_CHECK_UUID = 0x2a5e;

/** Bluetooth SIG PLX Continuous Measurement characteristic UUID (0x2A5F). */
export const BLE_PLX_CONTINUOUS_UUID = 0x2a5f;

/** Bluetooth SIG Health Thermometer Service UUID (0x1809). */
export const BLE_HEALTH_THERMOMETER_SERVICE_UUID = 0x1809;

/** Bluetooth SIG Temperature Measurement characteristic UUID (0x2A1C). */
export const BLE_TEMPERATURE_MEASUREMENT_UUID = 0x2a1c;

/** Bluetooth SIG Intermediate Temperature characteristic UUID (0x2A1E). */
export const BLE_INTERMEDIATE_TEMPERATURE_UUID = 0x2a1e;

/** Bluetooth SIG Battery Service UUID (0x180F). */
export const BLE_BATTERY_SERVICE_UUID = 0x180f;

/** Bluetooth SIG Battery Level characteristic UUID (0x2A19). */
export const BLE_BATTERY_LEVEL_UUID = 0x2a19;

/** Bluetooth SIG Device Information Service UUID (0x180A). */
export const BLE_DEVICE_INFO_SERVICE_UUID = 0x180a;

/** Bluetooth SIG DIS Model Number String characteristic UUID (0x2A24). */
export const BLE_DIS_MODEL_NUMBER_UUID = 0x2a24;

/** Bluetooth SIG DIS Firmware Revision String characteristic UUID (0x2A26). */
export const BLE_DIS_FIRMWARE_REVISION_UUID = 0x2a26;

/** Bluetooth SIG DIS Manufacturer Name String characteristic UUID (0x2A29). */
export const BLE_DIS_MANUFACTURER_NAME_UUID = 0x2a29;

/** Canonical source_kind emitted for Bluetooth SIG 0x1822 PLX frames. */
export const BLE_PLX_SOURCE_KIND = "wearable.ble.plx_0x1822";

/** Canonical source_kind emitted for Bluetooth SIG 0x1809 Health Thermometer frames. */
export const BLE_THERMOMETER_SOURCE_KIND = "wearable.ble.hts_0x1809";

/** Canonical source_kind emitted for Bluetooth SIG 0x180F Battery frames. */
export const BLE_BATTERY_SOURCE_KIND = "wearable.ble.bas_0x180f";

/** Decoded 7-byte Bluetooth SIG GATT Date Time. */
export interface BleGattDateTime {
  /** Year (0 for unknown or 1582..9999). */
  year: number;
  /** Month (0..12). */
  month: number;
  /** Day of month (0..31). */
  day: number;
  /** Hour (0..23). */
  hour: number;
  /** Minute (0..59). */
  minute: number;
  /** Second (0..59). */
  second: number;
}

/** Decoded Bluetooth SIG PLX Continuous (0x2A5F) or Spot-Check (0x2A5E) sample. */
export interface BlePlxMeasurement {
  /** Measurement characteristic variant. */
  kind: "continuous" | "spot_check";
  /** Normal-response SpO2 percentage in (0, 100]. */
  spo2Pct: number;
  /** Normal-response pulse rate in BPM (0, 300]. */
  pulseRateBpm: number;
  /** Optional fast-response SpO2 percentage. */
  spo2FastPct?: number;
  /** Optional fast-response pulse rate in BPM. */
  pulseRateFastBpm?: number;
  /** Optional slow-response SpO2 percentage. */
  spo2SlowPct?: number;
  /** Optional slow-response pulse rate in BPM. */
  pulseRateSlowBpm?: number;
  /** Optional 7-byte GATT timestamp. */
  timestamp?: BleGattDateTime;
  /** Optional 16-bit measurement status bitfield. */
  measurementStatus?: number;
  /** Optional 24-bit device and sensor status bitfield. */
  deviceAndSensorStatus?: number;
  /** Optional pulse amplitude index (PAI) percentage in [0, 100]. */
  pulseAmplitudeIndexPct?: number;
  /** Whether the spot-check device clock flag marks the clock unset. */
  deviceClockNotSet: boolean;
}

/** Decoded Bluetooth SIG Health Thermometer (0x2A1C / 0x2A1E) reading. */
export interface BleTemperatureMeasurement {
  /** Temperature normalised into degrees Celsius. */
  celsius: number;
  /** Original wire unit (Cel or [degF]). */
  sourceUnit: "Cel" | "[degF]";
  /** Original decoded IEEE-11073 FLOAT value. */
  sourceValue: number;
  /** Optional 7-byte GATT timestamp. */
  timestamp?: BleGattDateTime;
  /** Optional body measurement site name (codes 1..9). */
  temperatureType?: string;
}

/** Sanitised Bluetooth SIG Device Information Service (0x180A) metadata. */
export interface BleDeviceInformation {
  /** Optional manufacturer name string. */
  manufacturer?: string;
  /** Optional model number string. */
  model?: string;
  /** Optional firmware revision string. */
  firmware?: string;
}

/** Common metadata passed to Bluetooth SIG SignalFrameV1 builders. */
export interface BleSigFrameOptions {
  /** Logical SignalFrame stream identifier. */
  streamId: string;
  /** Stable peripheral source identifier. */
  sourceId: string;
  /** Monotonic session epoch identifier. */
  epochId: string;
  /** Non-negative monotonic sequence integer. */
  sequence: number;
  /** Optional explicit host receive ticks in nanoseconds. */
  ticksNs?: number;
  /** Optional sanitised 0x180A DIS metadata. */
  deviceInfo?: BleDeviceInformation;
}

/** Readable GATT characteristic extension used for 0x180A DIS and 0x180F Battery reads. */
export interface BleReadableCharacteristicLike extends BleCharacteristicLike {
  /** Optional GATT readValue operation returning the current DataView. */
  readValue?: () => Promise<DataView>;
}

/** Options for connectBleSigProfileSensor(). */
export interface ConnectBleSigOptions {
  /** Standard Bluetooth SIG profile to connect (plx or thermometer). */
  profile: "plx" | "thermometer";
  /** Web Bluetooth navigator handle. */
  bluetooth: NavigatorBluetoothLike;
  /** Callback invoked for every canonical SignalFrameV1 emitted. */
  onFrame: (frame: SignalFrameV1) => void;
  /** Optional callback invoked on malformed notification or radio fault. */
  onError?: (err: Error) => void;
  /** Optional callback invoked on unexpected GATT disconnect. */
  onUnexpectedDisconnect?: () => void;
  /** Base logical stream identifier (defaults to ble.plx or ble.thermometer). */
  streamId?: string;
  /** Optional explicit session epoch identifier. */
  epochId?: string;
}

const TEMP_TYPES = [
  "",
  "armpit",
  "body",
  "ear",
  "finger",
  "gastro_intestinal_tract",
  "mouth",
  "rectum",
  "toe",
  "tympanum",
] as const;

const fail = (m: string): never => {
  throw new Error(m);
};
const toU8 = (x: Uint8Array | DataView) =>
  x instanceof Uint8Array ? x : new Uint8Array(x.buffer, x.byteOffset, x.byteLength);
const toDv = (b: Uint8Array) => new DataView(b.buffer, b.byteOffset, b.byteLength);

/** Decode a 16-bit IEEE-11073-20601 SFLOAT value fail closed on reserved sentinels. */
export function decodeIeee11073Sfloat(rawU16: number): number {
  if (!Number.isInteger(rawU16) || rawU16 < 0 || rawU16 > 0xffff) fail("SFLOAT uint16 required");
  if (rawU16 >= 0x07fe && rawU16 <= 0x0802) fail("SFLOAT reserved sentinel");
  const m = (rawU16 & 0x0fff) - (rawU16 & 0x0800 ? 0x1000 : 0);
  const e = ((rawU16 >> 12) & 0x0f) - (rawU16 & 0x8000 ? 0x10 : 0);
  return m * 10 ** e;
}

/** Decode a 32-bit IEEE-11073-20601 FLOAT value fail closed on sentinels or overflow. */
export function decodeIeee11073Float(rawU32: number): number {
  if (!Number.isInteger(rawU32) || rawU32 < 0 || rawU32 > 0xffffffff) fail("FLOAT uint32 required");
  const rm = rawU32 & 0x00ffffff;
  const re = (rawU32 >>> 24) & 0xff;
  if (re === 0 && rm >= 0x007ffffe && rm <= 0x00800002) fail("FLOAT reserved sentinel");
  const m = rm - (rm >= 0x00800000 ? 0x01000000 : 0);
  const e = re - (re >= 0x80 ? 0x100 : 0);
  const v = m * 10 ** e;
  if (!Number.isFinite(v)) fail("FLOAT overflow");
  return v;
}

function readDateTime(dv: DataView, off: number): BleGattDateTime {
  if (off + 7 > dv.byteLength) fail("Truncated GATT Date Time");
  const year = dv.getUint16(off, true);
  const month = dv.getUint8(off + 2);
  const day = dv.getUint8(off + 3);
  const hour = dv.getUint8(off + 4);
  const minute = dv.getUint8(off + 5);
  const second = dv.getUint8(off + 6);
  if ((year !== 0 && (year < 1582 || year > 9999)) || month > 12 || day > 31 || hour > 23 || minute > 59 || second > 59) {
    fail("Invalid GATT Date Time");
  }
  return { year, month, day, hour, minute, second };
}

function readSfloat(dv: DataView, off: number): number {
  if (off + 2 > dv.byteLength) fail("Truncated SFLOAT");
  return decodeIeee11073Sfloat(dv.getUint16(off, true));
}

function chkSpo2Pr(spo2: number, pr: number): void {
  if (spo2 <= 0 || spo2 > 100 || pr <= 0 || pr > 300) fail("PLX SpO2/PR out of range");
}

/** Parse a Bluetooth SIG PLX Continuous (0x2A5F) or Spot-Check (0x2A5E) payload. */
export function parseBlePlxMeasurement(
  payload: Uint8Array | DataView,
  kind: "continuous" | "spot_check" = "continuous",
): BlePlxMeasurement {
  const raw = toU8(payload);
  if (raw.byteLength < 5) fail("PLX requires >= 5 bytes");
  const dv = toDv(raw);
  const flags = raw[0];
  const spo2Pct = readSfloat(dv, 1);
  const pulseRateBpm = readSfloat(dv, 3);
  chkSpo2Pr(spo2Pct, pulseRateBpm);
  let off = 5;
  const out: BlePlxMeasurement = { kind, spo2Pct, pulseRateBpm, deviceClockNotSet: false };
  const isCont = kind === "continuous";
  if (isCont) {
    if (flags & 0x01) {
      out.spo2FastPct = readSfloat(dv, off);
      out.pulseRateFastBpm = readSfloat(dv, off + 2);
      chkSpo2Pr(out.spo2FastPct, out.pulseRateFastBpm);
      off += 4;
    }
    if (flags & 0x02) {
      out.spo2SlowPct = readSfloat(dv, off);
      out.pulseRateSlowBpm = readSfloat(dv, off + 2);
      chkSpo2Pr(out.spo2SlowPct, out.pulseRateSlowBpm);
      off += 4;
    }
  } else {
    if (flags & 0x01) {
      out.timestamp = readDateTime(dv, off);
      off += 7;
    }
    out.deviceClockNotSet = Boolean(flags & 0x10);
  }
  if (flags & (isCont ? 0x04 : 0x02)) {
    if (off + 2 > raw.byteLength) fail("Truncated PLX measurement status");
    out.measurementStatus = dv.getUint16(off, true);
    off += 2;
  }
  if (flags & (isCont ? 0x08 : 0x04)) {
    if (off + 3 > raw.byteLength) fail("Truncated PLX sensor status");
    out.deviceAndSensorStatus = raw[off] | (raw[off + 1] << 8) | (raw[off + 2] << 16);
    off += 3;
  }
  if (flags & (isCont ? 0x10 : 0x08)) {
    const pai = readSfloat(dv, off);
    if (pai < 0 || pai > 100) fail("PLX PAI out of range");
    out.pulseAmplitudeIndexPct = pai;
    off += 2;
  }
  if (off !== raw.byteLength) fail("Unexpected trailing PLX bytes");
  return out;
}

/** Parse a Bluetooth SIG Health Thermometer (0x2A1C / 0x2A1E) payload into Celsius. */
export function parseBleTemperatureMeasurement(
  payload: Uint8Array | DataView,
): BleTemperatureMeasurement {
  const raw = toU8(payload);
  if (raw.byteLength < 5) fail("HTS requires >= 5 bytes");
  const dv = toDv(raw);
  const flags = raw[0];
  const sourceValue = decodeIeee11073Float(dv.getUint32(1, true));
  const isF = Boolean(flags & 0x01);
  const celsius = isF ? ((sourceValue - 32) * 5) / 9 : sourceValue;
  if (celsius < -50 || celsius > 100) fail("HTS temperature out of physical range");
  let off = 5;
  const out: BleTemperatureMeasurement = { celsius, sourceUnit: isF ? "[degF]" : "Cel", sourceValue };
  if (flags & 0x02) {
    out.timestamp = readDateTime(dv, off);
    off += 7;
  }
  if (flags & 0x04) {
    if (off + 1 > raw.byteLength) fail("Truncated HTS temperature type");
    const code = raw[off];
    off += 1;
    const t = TEMP_TYPES[code];
    if (!t) fail("Unknown HTS temperature type");
    out.temperatureType = t;
  }
  if (off !== raw.byteLength) fail("Unexpected trailing HTS bytes");
  return out;
}

/** Parse a Bluetooth SIG Battery Level (0x2A19) percentage in 0..100. */
export function parseBleBatteryLevel(payload: Uint8Array | DataView): number {
  const raw = toU8(payload);
  if (raw.byteLength !== 1 || raw[0] > 100) fail("Battery level must be 1 byte in 0..100");
  return raw[0];
}

/** Decode and sanitise a Bluetooth SIG 0x180A Device Information UTF-8 string. */
export function parseBleDisText(payload: Uint8Array | DataView): string {
  const raw = toU8(payload);
  let end = raw.byteLength;
  while (end > 0 && raw[end - 1] === 0) end -= 1;
  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(raw.subarray(0, end)).trim();
  } catch {
    return fail("DIS text is not valid UTF-8");
  }
  if (!text || text.length > 256 || /[\x00-\x1f\x7f-\x9f]/.test(text)) fail("Invalid DIS text");
  return text;
}

function sigFrame(
  opts: BleSigFrameOptions,
  sourceKind: string,
  channels: SignalChannelDescriptor[],
  channelValues: number[][],
  quality: SignalQualityAnnotation[],
): SignalFrameV1 {
  return buildSignalFrame({
    streamId: opts.streamId,
    sourceId: opts.sourceId,
    sourceKind,
    manufacturer: opts.deviceInfo?.manufacturer ?? null,
    model: opts.deviceInfo?.model ?? null,
    epochId: opts.epochId,
    sequence: opts.sequence,
    numeratorHz: 1,
    uncertaintyNs: 10_000_000,
    channels,
    channelValues,
    quality,
    ticksNs: opts.ticksNs,
  });
}

/** Convert a decoded BlePlxMeasurement into a canonical fluctara.frame.v1 SignalFrameV1. */
export function blePlxToSignalFrame(
  m: BlePlxMeasurement,
  opts: BleSigFrameOptions,
): SignalFrameV1 {
  const channels: SignalChannelDescriptor[] = [
    { index: 0, channel_id: "spo2", measure_id: "oximetry.spo2", unit_ucum: "%" },
    { index: 1, channel_id: "pulse_rate", measure_id: "cardiac.hr", unit_ucum: "{beats}/min" },
  ];
  const values: number[][] = [[m.spo2Pct], [m.pulseRateBpm]];
  if (m.pulseAmplitudeIndexPct !== undefined) {
    channels.push({ index: 2, channel_id: "pai", measure_id: "oximetry.pai", unit_ucum: "%" });
    values.push([m.pulseAmplitudeIndexPct]);
  }
  const quality: SignalQualityAnnotation[] = [];
  if (m.deviceAndSensorStatus) {
    quality.push({
      code: "ble.plx_sensor_status_flag",
      severity: "warning",
      detail: `status=0x${m.deviceAndSensorStatus.toString(16).padStart(6, "0")}`,
    });
  }
  if (m.deviceClockNotSet) {
    quality.push({ code: "ble.plx_device_clock_unset", severity: "information" });
  }
  return sigFrame(opts, BLE_PLX_SOURCE_KIND, channels, values, quality);
}

/** Convert a decoded BleTemperatureMeasurement into a canonical fluctara.frame.v1 SignalFrameV1. */
export function bleTemperatureToSignalFrame(
  m: BleTemperatureMeasurement,
  opts: BleSigFrameOptions,
): SignalFrameV1 {
  const quality: SignalQualityAnnotation[] =
    m.celsius < 30 || m.celsius > 45
      ? [{ code: "ble.temp_out_of_physiological_band", severity: "warning", channel_index: 0 }]
      : [];
  return sigFrame(
    opts,
    BLE_THERMOMETER_SOURCE_KIND,
    [{ index: 0, channel_id: "body_temp", measure_id: "thermal.body_temp", unit_ucum: "Cel" }],
    [[m.celsius]],
    quality,
  );
}

/** Convert a validated 0x2A19 battery level into a canonical fluctara.frame.v1 SignalFrameV1. */
export function bleBatteryToSignalFrame(
  levelPct: number,
  opts: BleSigFrameOptions,
): SignalFrameV1 {
  if (!Number.isInteger(levelPct) || levelPct < 0 || levelPct > 100) fail("Battery level 0..100");
  const quality: SignalQualityAnnotation[] =
    levelPct <= 15 ? [{ code: "ble.battery_low", severity: "warning", channel_index: 0 }] : [];
  return sigFrame(
    opts,
    BLE_BATTERY_SOURCE_KIND,
    [{ index: 0, channel_id: "battery", measure_id: "device.battery_level", unit_ucum: "%" }],
    [[levelPct]],
    quality,
  );
}

async function readOptionalDis(server: BleGattServerConnectionLike): Promise<BleDeviceInformation> {
  const info: BleDeviceInformation = {};
  try {
    const dis = await server.getPrimaryService(BLE_DEVICE_INFO_SERVICE_UUID);
    for (const [key, uuid] of [
      ["manufacturer", BLE_DIS_MANUFACTURER_NAME_UUID],
      ["model", BLE_DIS_MODEL_NUMBER_UUID],
      ["firmware", BLE_DIS_FIRMWARE_REVISION_UUID],
    ] as const) {
      try {
        const ch = (await dis.getCharacteristic(uuid)) as BleReadableCharacteristicLike;
        const dv = await ch.readValue?.();
        if (dv) info[key] = parseBleDisText(dv);
      } catch {
        // Optional DIS characteristic absent.
      }
    }
  } catch {
    // Optional 0x180A DIS service absent.
  }
  return info;
}

/** Connect to a standard Bluetooth SIG PLX (0x1822) or Health Thermometer (0x1809) sensor. */
export async function connectBleSigProfileSensor(
  options: ConnectBleSigOptions,
): Promise<BrowserSensorSession> {
  const isPlx = options.profile === "plx";
  const primarySvc = isPlx ? BLE_PLX_SERVICE_UUID : BLE_HEALTH_THERMOMETER_SERVICE_UUID;
  const streamId = options.streamId ?? (isPlx ? "ble.plx" : "ble.thermometer");
  const epochId = options.epochId ?? `blesig-ep-${Date.now()}`;
  const device = await options.bluetooth.requestDevice({
    filters: [{ services: [primarySvc] }],
    optionalServices: [BLE_BATTERY_SERVICE_UUID, BLE_DEVICE_INFO_SERVICE_UUID],
  });
  if (!device.gatt) fail("Selected BLE device lacks GATT server");
  const server = await device.gatt!.connect();
  const service = await server.getPrimaryService(primarySvc);
  const deviceInfo = await readOptionalDis(server);
  const sourceId = device.id || (isPlx ? "ble-plx-device" : "ble-hts-device");

  let char: BleCharacteristicLike;
  let plxKind: "continuous" | "spot_check" = "continuous";
  if (isPlx) {
    try {
      char = await service.getCharacteristic(BLE_PLX_CONTINUOUS_UUID);
    } catch {
      char = await service.getCharacteristic(BLE_PLX_SPOT_CHECK_UUID);
      plxKind = "spot_check";
    }
  } else {
    char = await service.getCharacteristic(BLE_TEMPERATURE_MEASUREMENT_UUID);
  }

  let seq = 0;
  const onNotify = (ev: Event) => {
    const view = (ev.target as { value?: DataView | null } | null)?.value ?? char.value;
    if (!view) return;
    try {
      seq += 1;
      const base = { streamId, sourceId, epochId, sequence: seq, deviceInfo };
      options.onFrame(
        isPlx
          ? blePlxToSignalFrame(parseBlePlxMeasurement(view, plxKind), base)
          : bleTemperatureToSignalFrame(parseBleTemperatureMeasurement(view), base),
      );
    } catch (err) {
      options.onError?.(err instanceof Error ? err : new Error("BLE SIG profile decode failed"));
    }
  };

  let intentional = false;
  const onDrop = () => {
    char.removeEventListener("characteristicvaluechanged", onNotify);
    device.removeEventListener?.("gattserverdisconnected", onDrop);
    if (!intentional) options.onUnexpectedDisconnect?.();
  };

  char.addEventListener("characteristicvaluechanged", onNotify);
  device.addEventListener?.("gattserverdisconnected", onDrop);
  await char.startNotifications();

  try {
    const bas = await server.getPrimaryService(BLE_BATTERY_SERVICE_UUID);
    const bch = (await bas.getCharacteristic(BLE_BATTERY_LEVEL_UUID)) as BleReadableCharacteristicLike;
    const bdv = await bch.readValue?.();
    if (bdv) {
      options.onFrame(
        bleBatteryToSignalFrame(parseBleBatteryLevel(bdv), {
          streamId: `${streamId}.battery`,
          sourceId,
          epochId,
          sequence: 1,
          deviceInfo,
        }),
      );
    }
  } catch {
    // Optional 0x180F Battery service absent.
  }

  return {
    pluginId: isPlx ? "ble.plx_spo2_0x1822" : "ble.health_thermometer_0x1809",
    streamId,
    childStreamIds: [streamId, `${streamId}.battery`],
    label: device.name || sourceId,
    async disconnect(): Promise<void> {
      intentional = true;
      char.removeEventListener("characteristicvaluechanged", onNotify);
      device.removeEventListener?.("gattserverdisconnected", onDrop);
      try {
        await char.stopNotifications();
      } catch {
        // Radio link may already be closed.
      }
      if (device.gatt?.connected !== false) device.gatt?.disconnect();
    },
  };
}
