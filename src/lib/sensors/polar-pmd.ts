// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Chromium Web Bluetooth Polar PMD (130 Hz ECG + 25/50/200 Hz ACC + Pan-Tompkins RR)

import {
  buildSignalFrame,
  type BleCharacteristicLike,
  type BrowserSensorSession,
  type NavigatorBluetoothLike,
  type SignalFrameV1,
} from "@/lib/sensor-bus";
import type { ClosedLoopWorkletSession } from "@/lib/closedloop-worklet-engine";
import { PanTompkinsDetector } from "./ecg-qrs";

/** Polar Measurement Data (PMD) GATT service UUID. */
export const POLAR_PMD_SERVICE_UUID = "fb005c80-02e7-f387-1cad-8acd2d8df0c8" as const;

/** Polar PMD Control Point GATT characteristic UUID (start/stop measurement commands). */
export const POLAR_PMD_CONTROL_POINT_UUID = "fb005c81-02e7-f387-1cad-8acd2d8df0c8" as const;

/** Polar PMD Data GATT characteristic UUID (binary ECG/ACC notifications). */
export const POLAR_PMD_DATA_UUID = "fb005c82-02e7-f387-1cad-8acd2d8df0c8" as const;

/** Polar PMD measurement type byte for single-lead ECG. */
export const POLAR_PMD_TYPE_ECG = 0x00 as const;

/** Polar PMD measurement type byte for 3-axis accelerometer. */
export const POLAR_PMD_TYPE_ACC = 0x02 as const;

/** Polar H10 fixed ECG sampling frequency in hertz. */
export const POLAR_ECG_SAMPLE_RATE_HZ = 130 as const;

/** Supported Polar PMD accelerometer sampling frequencies in hertz. */
export type PolarAccSampleRateHz = 25 | 50 | 100 | 200;

/** Decoded Polar PMD ECG notification frame. */
export interface ParsedPolarEcgFrame {
  /** Discriminator tag. */
  readonly kind: "ecg";
  /** 64-bit hardware timestamp in nanoseconds (relative Polar epoch). */
  readonly timestampNs: bigint;
  /** Sampling frequency in hertz (`130`). */
  readonly sampleRateHz: number;
  /** Signed 24-bit single-lead ECG samples in microvolts (µV). */
  readonly samplesUv: number[];
}

/** Decoded Polar PMD 3-axis accelerometer notification frame. */
export interface ParsedPolarAccFrame {
  /** Discriminator tag. */
  readonly kind: "acc";
  /** 64-bit hardware timestamp in nanoseconds (relative Polar epoch). */
  readonly timestampNs: bigint;
  /** Configured accelerometer sample rate in hertz. */
  readonly sampleRateHz: number;
  /** Three-axis acceleration samples `[xMg, yMg, zMg]` in milli-g (mG). */
  readonly axesMg: readonly [number[], number[], number[]];
}

/** Union of decoded Polar PMD data frames. */
export type ParsedPolarPmdFrame = ParsedPolarEcgFrame | ParsedPolarAccFrame;

/**
 * Build the 10-byte Polar PMD Control Point command to start `130 Hz` 14-bit ECG streaming.
 *
 * @param sampleRateHz ECG sample rate in hertz (defaults to `130`).
 * @param resolutionBits ADC resolution in bits (defaults to `14`).
 * @returns Byte buffer ready for `writeValue` on {@link POLAR_PMD_CONTROL_POINT_UUID}.
 */
export function buildPolarStartEcgCommand(
  sampleRateHz: number = POLAR_ECG_SAMPLE_RATE_HZ,
  resolutionBits = 14,
): Uint8Array<ArrayBuffer> {
  return new Uint8Array([
    0x02,
    POLAR_PMD_TYPE_ECG,
    0x00,
    0x01,
    sampleRateHz & 0xff,
    (sampleRateHz >> 8) & 0xff,
    0x01,
    0x01,
    resolutionBits & 0xff,
    (resolutionBits >> 8) & 0xff,
  ]);
}

/**
 * Build the 14-byte Polar PMD Control Point command to start 3-axis accelerometer streaming.
 *
 * @param sampleRateHz Accelerometer sample rate (`25 | 50 | 100 | 200`, defaults to `50`).
 * @param rangeG Full-scale dynamic range in g (`2 | 4 | 8`, defaults to `8`).
 * @param resolutionBits Sample bit width (`16`, defaults to `16`).
 * @returns Byte buffer ready for `writeValue` on {@link POLAR_PMD_CONTROL_POINT_UUID}.
 */
export function buildPolarStartAccCommand(
  sampleRateHz: PolarAccSampleRateHz = 50,
  rangeG: 2 | 4 | 8 = 8,
  resolutionBits = 16,
): Uint8Array<ArrayBuffer> {
  return new Uint8Array([
    0x02,
    POLAR_PMD_TYPE_ACC,
    0x00,
    0x01,
    sampleRateHz & 0xff,
    (sampleRateHz >> 8) & 0xff,
    0x01,
    0x01,
    resolutionBits & 0xff,
    (resolutionBits >> 8) & 0xff,
    0x02,
    0x01,
    rangeG & 0xff,
    (rangeG >> 8) & 0xff,
  ]);
}

/** Build the 2-byte Polar PMD Control Point command to stop an active ECG or ACC stream. */
export function buildPolarStopCommand(
  measurementType: typeof POLAR_PMD_TYPE_ECG | typeof POLAR_PMD_TYPE_ACC,
): Uint8Array<ArrayBuffer> {
  return new Uint8Array([0x03, measurementType]);
}

/** Parsed Polar PMD Control Point response notification (`0xF0`). */
export interface PolarPmdControlResponse {
  /** Echoed PMD operation code (`0x01` get settings, `0x02` start, `0x03` stop). */
  readonly opCode: number;
  /** Echoed PMD measurement type (`0x00` ECG, `0x02` ACC). */
  readonly measurementType: number;
  /** PMD status byte (`0x00` indicates success). */
  readonly status: number;
  /** Whether the peripheral accepted the control-point command (`status === 0x00`). */
  readonly ok: boolean;
  /** Human-readable PMD status name. */
  readonly statusName: string;
}

const POLAR_PMD_STATUS_NAMES: Readonly<Record<number, string>> = {
  0x00: "SUCCESS",
  0x01: "INVALID_OP_CODE",
  0x02: "INVALID_MEASUREMENT_TYPE",
  0x03: "NOT_SUPPORTED",
  0x04: "INVALID_LENGTH",
  0x05: "INVALID_PARAMETER",
  0x06: "ALREADY_IN_STATE",
  0x07: "INVALID_RESOLUTION",
  0x08: "INVALID_SAMPLE_RATE",
  0x09: "INVALID_RANGE",
  0x0a: "INVALID_MTU",
  0x0b: "INVALID_NUMBER_OF_CHANNELS",
  0x0c: "INVALID_STATE",
  0x0d: "DEVICE_IN_CHARGER",
};

/**
 * Parse a Polar PMD Control Point response notification (`[0xF0, opCode, measurementType, status, ...]`).
 *
 * @param view Raw GATT `DataView` from {@link POLAR_PMD_CONTROL_POINT_UUID}.
 * @returns Decoded control-plane response including status name and success flag.
 */
export function parsePolarPmdControlResponse(view: DataView): PolarPmdControlResponse {
  if (view.byteLength < 4 || view.getUint8(0) !== 0xf0) {
    throw new Error("Invalid Polar PMD control-point response frame");
  }
  const opCode = view.getUint8(1);
  const measurementType = view.getUint8(2);
  const status = view.getUint8(3);
  return {
    opCode,
    measurementType,
    status,
    ok: status === 0x00,
    statusName: POLAR_PMD_STATUS_NAMES[status] ?? `UNKNOWN_0x${status.toString(16)}`,
  };
}

/** Decode a little-endian signed 24-bit integer from three consecutive bytes. */
export function decodeSignedInt24LE(view: DataView, offset: number): number {
  const b0 = view.getUint8(offset);
  const b1 = view.getUint8(offset + 1);
  const b2 = view.getUint8(offset + 2);
  const raw = b0 | (b1 << 8) | (b2 << 16);
  return (raw & 0x800000) !== 0 ? raw - 0x1000000 : raw;
}

function readUint64LE(view: DataView, offset: number): bigint {
  const lo = BigInt(view.getUint32(offset, true));
  const hi = BigInt(view.getUint32(offset + 4, true));
  return lo | (hi << BigInt(32));
}

function parsePolarDeltaAcc(
  view: DataView,
  startOffset: number,
  refBytesPerAxis: 2 | 3,
  scaleFactor: number,
): readonly [number[], number[], number[]] {
  const xs: number[] = [];
  const ys: number[] = [];
  const zs: number[] = [];
  let pos = startOffset;
  while (pos < view.byteLength) {
    const refSize = refBytesPerAxis * 3;
    if (pos + refSize + 2 > view.byteLength) {
      throw new Error("Polar PMD delta ACC frame truncated before delta header");
    }
    const readAxis = (off: number): number =>
      refBytesPerAxis === 2 ? view.getInt16(off, true) : decodeSignedInt24LE(view, off);
    let curX = readAxis(pos);
    let curY = readAxis(pos + refBytesPerAxis);
    let curZ = readAxis(pos + refBytesPerAxis * 2);
    pos += refSize;
    xs.push(curX * scaleFactor);
    ys.push(curY * scaleFactor);
    zs.push(curZ * scaleFactor);

    const deltaBits = view.getUint8(pos);
    const sampleCount = view.getUint8(pos + 1);
    pos += 2;
    if (deltaBits === 0 || deltaBits > 24) {
      throw new Error(`Polar PMD delta ACC invalid bit width ${deltaBits}`);
    }
    const totalBits = sampleCount * 3 * deltaBits;
    const totalBytes = Math.ceil(totalBits / 8);
    if (pos + totalBytes > view.byteLength) {
      throw new Error("Polar PMD delta ACC bitstream truncated");
    }

    let bitCursor = 0;
    const signBit = 1 << (deltaBits - 1);
    const fullMod = 1 << deltaBits;
    const readSignedBits = (): number => {
      let acc = 0;
      for (let b = 0; b < deltaBits; b += 1) {
        const byteIdx = pos + (bitCursor >> 3);
        const bitInByte = bitCursor & 7;
        const bit = (view.getUint8(byteIdx) >> bitInByte) & 1;
        acc |= bit << b;
        bitCursor += 1;
      }
      return (acc & signBit) !== 0 ? acc - fullMod : acc;
    };

    for (let s = 0; s < sampleCount; s += 1) {
      curX += readSignedBits();
      curY += readSignedBits();
      curZ += readSignedBits();
      xs.push(curX * scaleFactor);
      ys.push(curY * scaleFactor);
      zs.push(curZ * scaleFactor);
    }
    pos += totalBytes;
  }
  return [xs, ys, zs];
}

/**
 * Parse a binary Polar PMD notification frame (`ECG` signed 24-bit µV or `ACC` 3-axis mG,
 * supporting uncompressed types `0x00`/`0x01`/`0x02` and delta-compressed types `0x80`/`0x81`
 * with 16-bit LE reference samples and `0x82` with 24-bit LE reference samples matching
 * Polar SDK `AccData.swift`).
 *
 * @param view Raw GATT `DataView` payload from {@link POLAR_PMD_DATA_UUID}.
 * @param accSampleRateHz Configured accelerometer sample rate (defaults to `50` Hz).
 * @param accFactor Conversion scale factor applied to compressed type `0x80` samples (defaults to `1`).
 * @returns Parsed ECG or ACC frame with hardware nanosecond timestamp.
 */
export function parsePolarPmdFrame(
  view: DataView,
  accSampleRateHz: PolarAccSampleRateHz = 50,
  accFactor = 1,
): ParsedPolarPmdFrame {
  if (view.byteLength < 10) {
    throw new Error("Polar PMD frame must be at least 10 bytes");
  }
  const measurementType = view.getUint8(0);
  const timestampNs = readUint64LE(view, 1);
  const frameType = view.getUint8(9);

  if (measurementType === POLAR_PMD_TYPE_ECG) {
    if (frameType !== 0x00) {
      throw new Error(`Unsupported Polar PMD ECG frame type 0x${frameType.toString(16)}`);
    }
    const payloadBytes = view.byteLength - 10;
    if (payloadBytes === 0 || payloadBytes % 3 !== 0) {
      throw new Error("Polar PMD ECG payload length must be a positive multiple of 3 bytes");
    }
    const samplesUv: number[] = [];
    for (let off = 10; off < view.byteLength; off += 3) {
      samplesUv.push(decodeSignedInt24LE(view, off));
    }
    return {
      kind: "ecg",
      timestampNs,
      sampleRateHz: POLAR_ECG_SAMPLE_RATE_HZ,
      samplesUv,
    };
  }

  if (measurementType === POLAR_PMD_TYPE_ACC) {
    const isDelta = (frameType & 0x80) !== 0;
    const baseType = frameType & 0x7f;
    if (baseType > 2) {
      throw new Error(`Unsupported Polar PMD ACC frame type 0x${frameType.toString(16)}`);
    }
    const bytesPerAxis = baseType + 1;
    if (isDelta) {
      // Polar BLE SDK AccData.swift: compressed type 0x80 and 0x81 both carry 16-bit signed LE
      // reference samples (2 bytes/axis); type 0x80 multiplies by the PMD accelerometer factor,
      // while type 0x82 carries 24-bit signed LE reference samples (3 bytes/axis).
      const refBytesPerAxis: 2 | 3 = baseType === 2 ? 3 : 2;
      const scaleFactor = baseType === 0 ? accFactor : 1;
      return {
        kind: "acc",
        timestampNs,
        sampleRateHz: accSampleRateHz,
        axesMg: parsePolarDeltaAcc(view, 10, refBytesPerAxis, scaleFactor),
      };
    }
    const stride = bytesPerAxis * 3;
    const payloadBytes = view.byteLength - 10;
    if (payloadBytes === 0 || payloadBytes % stride !== 0) {
      throw new Error("Polar PMD ACC payload length does not align with 3-axis sample stride");
    }
    const xs: number[] = [];
    const ys: number[] = [];
    const zs: number[] = [];
    for (let off = 10; off < view.byteLength; off += stride) {
      if (bytesPerAxis === 1) {
        xs.push(view.getInt8(off));
        ys.push(view.getInt8(off + 1));
        zs.push(view.getInt8(off + 2));
      } else if (bytesPerAxis === 2) {
        xs.push(view.getInt16(off, true));
        ys.push(view.getInt16(off + 2, true));
        zs.push(view.getInt16(off + 4, true));
      } else {
        xs.push(decodeSignedInt24LE(view, off));
        ys.push(decodeSignedInt24LE(view, off + 3));
        zs.push(decodeSignedInt24LE(view, off + 6));
      }
    }
    return {
      kind: "acc",
      timestampNs,
      sampleRateHz: accSampleRateHz,
      axesMg: [xs, ys, zs],
    };
  }

  throw new Error(`Unsupported Polar PMD measurement type 0x${measurementType.toString(16)}`);
}

/** Convert a parsed Polar PMD ECG packet into a canonical `fluctara.frame.v1` SignalFrame. */
export function polarEcgToSignalFrame(
  parsed: ParsedPolarEcgFrame,
  options: {
    streamId: string;
    sourceId: string;
    epochId: string;
    sequence: number;
    originTimestampNs?: bigint;
  },
): SignalFrameV1 {
  const relNs =
    options.originTimestampNs !== undefined
      ? Number(parsed.timestampNs - options.originTimestampNs)
      : Number(parsed.timestampNs % BigInt(Number.MAX_SAFE_INTEGER));
  const frame = buildSignalFrame({
    streamId: options.streamId,
    sourceId: options.sourceId,
    sourceKind: "wearable.ble.polar_pmd_ecg",
    manufacturer: "Polar",
    model: "H10",
    epochId: options.epochId,
    sequence: options.sequence,
    numeratorHz: parsed.sampleRateHz,
    denominator: 1,
    uncertaintyNs: 8_000_000,
    timeRole: "source_device",
    timeOrigin: "device_measured",
    channels: [{ index: 0, channel_id: "ecg0", measure_id: "cardiac.ecg", unit_ucum: "uV" }],
    channelValues: [parsed.samplesUv],
    ticksNs: Math.max(0, relNs),
  });
  return frame;
}

/** Convert host-derived Pan-Tompkins RR intervals (ms) into a canonical `fluctara.frame.v1` SignalFrame. */
export function polarRrToSignalFrame(
  rrIntervalsMs: readonly number[],
  options: {
    streamId: string;
    sourceId: string;
    epochId: string;
    sequence: number;
    ticksNs?: number;
  },
): SignalFrameV1 {
  return buildSignalFrame({
    streamId: options.streamId,
    sourceId: options.sourceId,
    sourceKind: "wearable.ble.polar_pmd_rr",
    manufacturer: "Polar",
    model: "H10",
    epochId: options.epochId,
    sequence: options.sequence,
    numeratorHz: 1,
    denominator: 1,
    uncertaintyNs: 8_000_000,
    timeRole: "host_receive",
    timeOrigin: "host_observed",
    channels: [{ index: 0, channel_id: "rr0", measure_id: "cardiac.rr", unit_ucum: "ms" }],
    channelValues: [Array.from(rrIntervalsMs)],
    ticksNs: options.ticksNs,
  });
}

/** Convert a parsed Polar PMD 3-axis ACC packet into a canonical `fluctara.frame.v1` SignalFrame. */
export function polarAccToSignalFrame(
  parsed: ParsedPolarAccFrame,
  options: {
    streamId: string;
    sourceId: string;
    epochId: string;
    sequence: number;
    originTimestampNs?: bigint;
  },
): SignalFrameV1 {
  const relNs =
    options.originTimestampNs !== undefined
      ? Number(parsed.timestampNs - options.originTimestampNs)
      : Number(parsed.timestampNs % BigInt(Number.MAX_SAFE_INTEGER));
  return buildSignalFrame({
    streamId: options.streamId,
    sourceId: options.sourceId,
    sourceKind: "wearable.ble.polar_pmd_acc",
    manufacturer: "Polar",
    model: "H10",
    epochId: options.epochId,
    sequence: options.sequence,
    numeratorHz: parsed.sampleRateHz,
    denominator: 1,
    uncertaintyNs: 8_000_000,
    timeRole: "source_device",
    timeOrigin: "device_measured",
    channels: [
      { index: 0, channel_id: "acc_x", measure_id: "motion.acc_x", unit_ucum: "m[g_0]" },
      { index: 1, channel_id: "acc_y", measure_id: "motion.acc_y", unit_ucum: "m[g_0]" },
      { index: 2, channel_id: "acc_z", measure_id: "motion.acc_z", unit_ucum: "m[g_0]" },
    ],
    channelValues: [parsed.axesMg[0], parsed.axesMg[1], parsed.axesMg[2]],
    ticksNs: Math.max(0, relNs),
  });
}

async function writeCharacteristic(
  characteristic: BleCharacteristicLike,
  payload: Uint8Array<ArrayBuffer>,
): Promise<void> {
  if (typeof characteristic.writeValue === "function") {
    await characteristic.writeValue(payload);
    return;
  }
  if (typeof characteristic.writeValueWithoutResponse === "function") {
    await characteristic.writeValueWithoutResponse(payload);
    return;
  }
  throw new Error("Polar PMD control point characteristic does not support GATT writes");
}

/**
 * Connect to a Polar H10 via Chromium Web Bluetooth PMD, validate control-point
 * `0xF0` acknowledgements for `130 Hz` ECG (and optional 3-axis ACC), run online
 * Pan-Tompkins RR extraction with host-receive timing, and emit canonical
 * `fluctara.frame.v1` frames into both `onFrame` and an optional local WASM worklet.
 *
 * Polar Verity Sense lacks single-lead ECG and is refused by this route in favour
 * of standard Bluetooth SIG `0x180D` Heart Rate until a dedicated optical PPG/PPI
 * PMD adapter is qualified.
 */
export async function connectPolarPmdSensor(options: {
  bluetooth: NavigatorBluetoothLike;
  onFrame: (frame: SignalFrameV1) => void;
  onError?: (err: Error) => void;
  onUnexpectedDisconnect?: () => void;
  workletSession?: ClosedLoopWorkletSession | null;
  enableAcc?: boolean;
  accSampleRateHz?: PolarAccSampleRateHz;
  accFactor?: number;
  ackTimeoutMs?: number;
  streamId?: string;
  epochId?: string;
}): Promise<BrowserSensorSession> {
  const streamId = options.streamId ?? "ble.polar_pmd";
  const epochId = options.epochId ?? `polar-ep-${Date.now()}`;
  const accSampleRateHz = options.accSampleRateHz ?? 50;
  const accFactor = options.accFactor ?? 1;
  const enableAcc = options.enableAcc ?? true;
  const ackTimeoutMs = options.ackTimeoutMs ?? 3_000;

  const device = await options.bluetooth.requestDevice({
    filters: [{ namePrefix: "Polar H10", services: [POLAR_PMD_SERVICE_UUID] }],
  });
  if (device.name && /verity|sense/i.test(device.name)) {
    throw new Error(
      "Polar Verity Sense does not support 130 Hz PMD ECG; use Generic BLE Heart Rate (0x180D) until a Verity PPG/PPI driver is qualified",
    );
  }
  if (!device.gatt) {
    throw new Error("Selected Polar Bluetooth device does not expose a GATT server");
  }
  const server = await device.gatt.connect();

  const detector = new PanTompkinsDetector(POLAR_ECG_SAMPLE_RATE_HZ);
  const sourceId = device.id || "polar-pmd-device";
  let seq = 0;
  let originTimestampNs: bigint | undefined;
  let controlPoint: BleCharacteristicLike | null = null;
  let dataChar: BleCharacteristicLike | null = null;
  let ecgStarted = false;
  let accStarted = false;
  let started = false;
  let controlListening = false;
  let dataListening = false;
  let disconnected = false;

  const pendingAcks: Array<{
    opCode: number;
    measurementType: number;
    resolve: (res: PolarPmdControlResponse) => void;
    timer: ReturnType<typeof setTimeout>;
  }> = [];

  const cpListener = (ev: Event) => {
    const target = ev.target as { value?: DataView | null } | null;
    const view = target?.value ?? controlPoint?.value;
    if (!view) return;
    let parsed: PolarPmdControlResponse;
    try {
      parsed = parsePolarPmdControlResponse(view);
    } catch {
      return;
    }
    const idx = pendingAcks.findIndex(
      (p) => p.opCode === parsed.opCode && p.measurementType === parsed.measurementType,
    );
    if (idx !== -1) {
      const [entry] = pendingAcks.splice(idx, 1);
      clearTimeout(entry.timer);
      entry.resolve(parsed);
    }
  };

  const sendStartAndAwaitAck = async (
    cp: BleCharacteristicLike,
    command: Uint8Array<ArrayBuffer>,
    measurementType: typeof POLAR_PMD_TYPE_ECG | typeof POLAR_PMD_TYPE_ACC,
  ): Promise<void> => {
    let resolveAck!: (value: PolarPmdControlResponse) => void;
    let rejectAck!: (reason?: unknown) => void;
    const ackPromise = new Promise<PolarPmdControlResponse>((resolve, reject) => {
      resolveAck = resolve;
      rejectAck = reject;
    });
    // The entry leaves `pendingAcks` in `clearPendingEntry` once the outcome is observed below.
    const timer = setTimeout(() => {
      rejectAck(
        new Error(
          `Polar PMD control-point acknowledgement timed out for measurement 0x${measurementType.toString(16)}`,
        ),
      );
    }, ackTimeoutMs);
    const entry = { opCode: 0x02, measurementType, resolve: resolveAck, timer };
    pendingAcks.push(entry);
    let ackSettled = false;
    const clearPendingEntry = () => {
      const idx = pendingAcks.indexOf(entry);
      if (idx !== -1) pendingAcks.splice(idx, 1);
      clearTimeout(entry.timer);
    };
    // Observe ackPromise synchronously before starting the GATT write so timeout and teardown
    // finish at ackTimeoutMs even when the transport write stays pending, and late write
    // completions or rejections never trigger unhandledrejection or expose a stale session.
    const observedAck = ackPromise.then(
      (value) => ({ ok: true as const, value }),
      (reason: unknown) => ({ ok: false as const, reason }),
    );
    void writeCharacteristic(cp, command).then(
      () => undefined,
      (writeErr: unknown) => {
        if (!ackSettled) {
          clearPendingEntry();
          rejectAck(writeErr);
        }
      },
    );
    const outcome = await observedAck;
    ackSettled = true;
    clearPendingEntry();
    if (!outcome.ok) {
      throw outcome.reason;
    }
    const ack = outcome.value;
    if (!ack.ok) {
      throw new Error(
        `Polar PMD rejected start command for measurement 0x${measurementType.toString(16)}: ${ack.statusName}`,
      );
    }
  };

  const emitFrame = (frame: SignalFrameV1) => {
    options.workletSession?.ingestSignalFrame(frame);
    options.onFrame(frame);
  };

  const dataListener = (ev: Event) => {
    if (!started || disconnected) return;
    const target = ev.target as { value?: DataView | null } | null;
    const view = target?.value ?? dataChar?.value;
    if (!view) return;
    try {
      const parsed = parsePolarPmdFrame(view, accSampleRateHz, accFactor);
      if (originTimestampNs === undefined) originTimestampNs = parsed.timestampNs;
      if (parsed.kind === "ecg") {
        seq += 1;
        emitFrame(
          polarEcgToSignalFrame(parsed, {
            streamId: `${streamId}.ecg`,
            sourceId,
            epochId,
            sequence: seq,
            originTimestampNs,
          }),
        );
        const rrIntervals = detector.ingest(parsed.samplesUv);
        if (rrIntervals.length > 0) {
          seq += 1;
          emitFrame(
            polarRrToSignalFrame(rrIntervals, {
              streamId: `${streamId}.rr`,
              sourceId,
              epochId,
              sequence: seq,
            }),
          );
        }
      } else {
        seq += 1;
        emitFrame(
          polarAccToSignalFrame(parsed, {
            streamId: `${streamId}.acc`,
            sourceId,
            epochId,
            sequence: seq,
            originTimestampNs,
          }),
        );
      }
    } catch (err) {
      options.onError?.(err instanceof Error ? err : new Error("Invalid Polar PMD packet"));
    }
  };

  const handleRadioDrop = () => {
    if (!disconnected) {
      disconnected = true;
      options.onUnexpectedDisconnect?.();
    }
  };

  const cleanup = async (): Promise<void> => {
    started = false;
    disconnected = true;
    device.removeEventListener?.("gattserverdisconnected", handleRadioDrop);
    // No acknowledgement can still be pending here: every start command is awaited before the
    // session is returned, and a failed start clears its own entry before this cleanup runs.
    const runBoundedCleanup = (op: Promise<unknown>, ms = 250): Promise<void> =>
      new Promise<void>((resolve) => {
        const tId = setTimeout(resolve, ms);
        void op.then(
          () => {
            clearTimeout(tId);
            resolve();
          },
          () => {
            clearTimeout(tId);
            resolve();
          },
        );
      });
    if (controlPoint) {
      if (ecgStarted) {
        await runBoundedCleanup(
          writeCharacteristic(controlPoint, buildPolarStopCommand(POLAR_PMD_TYPE_ECG)),
        );
      }
      if (accStarted) {
        await runBoundedCleanup(
          writeCharacteristic(controlPoint, buildPolarStopCommand(POLAR_PMD_TYPE_ACC)),
        );
      }
    }
    if (dataChar && dataListening) {
      dataChar.removeEventListener("characteristicvaluechanged", dataListener);
      dataListening = false;
      await runBoundedCleanup(dataChar.stopNotifications());
    }
    if (controlPoint && controlListening) {
      controlPoint.removeEventListener("characteristicvaluechanged", cpListener);
      controlListening = false;
      await runBoundedCleanup(controlPoint.stopNotifications());
    }
    if (device.gatt?.connected !== false) {
      device.gatt?.disconnect();
    }
  };

  try {
    const service = await server.getPrimaryService(POLAR_PMD_SERVICE_UUID);
    controlPoint = await service.getCharacteristic(POLAR_PMD_CONTROL_POINT_UUID);
    dataChar = await service.getCharacteristic(POLAR_PMD_DATA_UUID);

    controlPoint.addEventListener("characteristicvaluechanged", cpListener);
    controlListening = true;
    await controlPoint.startNotifications();

    dataChar.addEventListener("characteristicvaluechanged", dataListener);
    dataListening = true;
    await dataChar.startNotifications();

    await sendStartAndAwaitAck(
      controlPoint,
      buildPolarStartEcgCommand(POLAR_ECG_SAMPLE_RATE_HZ, 14),
      POLAR_PMD_TYPE_ECG,
    );
    ecgStarted = true;
    if (enableAcc) {
      await sendStartAndAwaitAck(
        controlPoint,
        buildPolarStartAccCommand(accSampleRateHz, 8, 16),
        POLAR_PMD_TYPE_ACC,
      );
      accStarted = true;
    }
    started = true;
    device.addEventListener?.("gattserverdisconnected", handleRadioDrop);
  } catch (err) {
    await cleanup();
    throw err;
  }

  const childStreamIds = enableAcc
    ? [`${streamId}.ecg`, `${streamId}.rr`, `${streamId}.acc`]
    : [`${streamId}.ecg`, `${streamId}.rr`];

  return {
    pluginId: "ble.polar_pmd_ecg_acc",
    streamId,
    childStreamIds,
    label: device.name || "Polar H10",
    disconnect: cleanup,
  };
}
