// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Chromium Web Bluetooth Polar PMD (H10 ECG/EDR/ACC & Verity Sense PPG/PPI/ACC)

import {
  buildSignalFrame,
  type SignalChannelDescriptor,
  type SignalFrameV1,
  type SignalQualityAnnotation,
} from "../sensor-frame";
import type {
  BleCharacteristicLike,
  BleServiceFilter,
  BrowserSensorSession,
  NavigatorBluetoothLike,
} from "@/lib/sensor-bus";
import type { ClosedLoopWorkletSession } from "@/lib/closedloop-worklet-engine";
import { PanTompkinsDetector } from "./ecg-qrs";

/** Polar Measurement Data (PMD) GATT service UUID. */
export const POLAR_PMD_SERVICE_UUID = "fb005c80-02e7-f387-1cad-8acd2d8df0c8" as const;

/** Polar PMD Control Point GATT characteristic UUID (start/stop measurement commands). */
export const POLAR_PMD_CONTROL_POINT_UUID = "fb005c81-02e7-f387-1cad-8acd2d8df0c8" as const;

/** Polar PMD Data GATT characteristic UUID (binary ECG/PPG/ACC/PPI notifications). */
export const POLAR_PMD_DATA_UUID = "fb005c82-02e7-f387-1cad-8acd2d8df0c8" as const;

/** Polar PMD measurement type byte for single-lead ECG (Polar H10). */
export const POLAR_PMD_TYPE_ECG = 0x00 as const;

/** Polar PMD measurement type byte for multi-channel optical PPG (Polar Verity Sense). */
export const POLAR_PMD_TYPE_PPG = 0x01 as const;

/** Polar PMD measurement type byte for 3-axis accelerometer (Polar H10 & Verity Sense). */
export const POLAR_PMD_TYPE_ACC = 0x02 as const;

/** Polar PMD measurement type byte for optical pulse-to-pulse intervals (Polar Verity Sense). */
export const POLAR_PMD_TYPE_PPI = 0x03 as const;

/** Union of supported Polar PMD measurement type bytes. */
export type PolarPmdMeasurementType =
  | typeof POLAR_PMD_TYPE_ECG
  | typeof POLAR_PMD_TYPE_PPG
  | typeof POLAR_PMD_TYPE_ACC
  | typeof POLAR_PMD_TYPE_PPI;

/** Polar H10 fixed ECG sampling frequency in hertz. */
export const POLAR_ECG_SAMPLE_RATE_HZ = 130 as const;

/** Uniform output sampling frequency (4 Hz) of causally resampled Polar H10 EDR surrogate streams. */
export const POLAR_EDR_SAMPLE_RATE_HZ = 4 as const;

/** Polar Verity Sense default optical PPG sampling frequency in hertz. */
export const POLAR_VERITY_PPG_SAMPLE_RATE_HZ = 55 as const;

/** Polar Verity Sense accelerometer sampling frequency in hertz. */
export const POLAR_VERITY_ACC_SAMPLE_RATE_HZ = 52 as const;

/** Minimum conventional physiological inter-beat PPI artefact bound in milliseconds (240 bpm). */
export const POLAR_PPI_MIN_PLAUSIBLE_MS = 250 as const;

/** Maximum conventional physiological inter-beat PPI artefact bound in milliseconds (30 bpm). */
export const POLAR_PPI_MAX_PLAUSIBLE_MS = 2000 as const;

/** Supported Polar PMD accelerometer sampling frequencies in hertz (`52` for Verity Sense, `25/50/100/200` for H10). */
export type PolarAccSampleRateHz = 25 | 50 | 52 | 100 | 200;

/** Supported Polar PMD optical PPG sampling frequencies in hertz. */
export type PolarPpgSampleRateHz = 28 | 44 | 55 | 135 | 176;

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

/** Decoded Polar PMD 4-channel optical PPG notification frame (`ppg0`, `ppg1`, `ppg2`, `ambient`). */
export interface ParsedPolarPpgFrame {
  /** Discriminator tag. */
  readonly kind: "ppg";
  /** 64-bit hardware timestamp in nanoseconds (relative Polar epoch). */
  readonly timestampNs: bigint;
  /** Configured optical PPG sample rate in hertz. */
  readonly sampleRateHz: number;
  /** Four raw optical ADC channels `[ppg0, ppg1, ppg2, ambient]` (signed counts, UCUM `1`). */
  readonly channels: readonly [number[], number[], number[], number[]];
}

/** One decoded 6-byte Polar Verity Sense PMD optical PPI record. */
export interface PolarPpiSample {
  /** Instantaneous heart rate reported alongside the interval, in beats per minute. */
  readonly hrBpm: number;
  /** Optical pulse-to-pulse interval in milliseconds. */
  readonly ppiMs: number;
  /** Onboard optical interval error estimate in milliseconds. */
  readonly errorEstimateMs: number;
  /** Whether the firmware blocker flag indicates motion or light-leakage interference. */
  readonly blocker: boolean;
  /** Whether skin contact is currently detected (`true` when in contact). */
  readonly skinContactStatus: boolean;
  /** Whether the sensor firmware supports reporting skin contact. */
  readonly skinContactSupported: boolean;
  /** Derived beat validity: `!blocker && (!skinContactSupported || skinContactStatus) && ppiMs in [250, 2000]`. */
  readonly valid: boolean;
}

/** Decoded Polar PMD optical PPI notification frame. */
export interface ParsedPolarPpiFrame {
  /** Discriminator tag. */
  readonly kind: "ppi";
  /** 64-bit packet header timestamp in nanoseconds (`0n` on Verity Sense PPI). */
  readonly timestampNs: bigint;
  /** Ordered pulse-to-pulse interval records carried in the notification. */
  readonly samples: readonly PolarPpiSample[];
}

/** Union of decoded Polar PMD data frames. */
export type ParsedPolarPmdFrame =
  | ParsedPolarEcgFrame
  | ParsedPolarAccFrame
  | ParsedPolarPpgFrame
  | ParsedPolarPpiFrame;

const startPmdCmd = (
  mType: PolarPmdMeasurementType,
  sr: number,
  res: number,
  tail: number[] = [],
): Uint8Array<ArrayBuffer> =>
  new Uint8Array([
    0x02,
    mType,
    0x00,
    0x01,
    sr & 0xff,
    (sr >> 8) & 0xff,
    0x01,
    0x01,
    res & 0xff,
    (res >> 8) & 0xff,
    ...tail,
  ]);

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
  return startPmdCmd(POLAR_PMD_TYPE_ECG, sampleRateHz, resolutionBits);
}

/**
 * Build the 13-byte Polar PMD Control Point command to start 4-channel optical PPG streaming.
 *
 * Setting `0x04` (`CHANNELS`) carries a single unsigned byte per Polar BLE SDK `PmdSetting`.
 *
 * @param sampleRateHz PPG sample rate in hertz (defaults to `55`).
 * @param resolutionBits ADC resolution in bits (defaults to `22`).
 * @param channels Optical channel count (defaults to `4`: `ppg0`, `ppg1`, `ppg2`, `ambient`).
 * @returns Byte buffer ready for `writeValue` on {@link POLAR_PMD_CONTROL_POINT_UUID}.
 */
export function buildPolarStartPpgCommand(
  sampleRateHz: PolarPpgSampleRateHz = POLAR_VERITY_PPG_SAMPLE_RATE_HZ,
  resolutionBits = 22,
  channels = 4,
): Uint8Array<ArrayBuffer> {
  return startPmdCmd(POLAR_PMD_TYPE_PPG, sampleRateHz, resolutionBits, [
    0x04,
    0x01,
    channels & 0xff,
  ]);
}

/**
 * Build the 14-byte Polar PMD Control Point command to start 3-axis accelerometer streaming.
 *
 * @param sampleRateHz Accelerometer sample rate (`25 | 50 | 52 | 100 | 200`, defaults to `50`).
 * @param rangeG Full-scale dynamic range in g (`2 | 4 | 8`, defaults to `8`).
 * @param resolutionBits Sample bit width (`16`, defaults to `16`).
 * @returns Byte buffer ready for `writeValue` on {@link POLAR_PMD_CONTROL_POINT_UUID}.
 */
export function buildPolarStartAccCommand(
  sampleRateHz: PolarAccSampleRateHz = 50,
  rangeG: 2 | 4 | 8 = 8,
  resolutionBits = 16,
): Uint8Array<ArrayBuffer> {
  return startPmdCmd(POLAR_PMD_TYPE_ACC, sampleRateHz, resolutionBits, [
    0x02,
    0x01,
    rangeG & 0xff,
    (rangeG >> 8) & 0xff,
  ]);
}

/**
 * Build the 2-byte Polar PMD Control Point command to start optical PPI streaming.
 *
 * @returns Byte buffer `[0x02, 0x03]` ready for `writeValue` on {@link POLAR_PMD_CONTROL_POINT_UUID}.
 */
export function buildPolarStartPpiCommand(): Uint8Array<ArrayBuffer> {
  return new Uint8Array([0x02, POLAR_PMD_TYPE_PPI]);
}

/** Build the 2-byte Polar PMD Control Point command to stop an active ECG, PPG, ACC, or PPI stream. */
export function buildPolarStopCommand(measurementType: PolarPmdMeasurementType): Uint8Array<ArrayBuffer> {
  return new Uint8Array([0x03, measurementType]);
}

/** Parsed Polar PMD Control Point response notification (`0xF0`). */
export interface PolarPmdControlResponse {
  /** Echoed PMD operation code (`0x01` get settings, `0x02` start, `0x03` stop). */
  readonly opCode: number;
  /** Echoed PMD measurement type (`0x00` ECG, `0x01` PPG, `0x02` ACC, `0x03` PPI). */
  readonly measurementType: number;
  /** PMD status byte (`0x00` indicates success). */
  readonly status: number;
  /** Whether the peripheral accepted the control-point command (`status === 0x00`). */
  readonly ok: boolean;
  /** Human-readable PMD status name. */
  readonly statusName: string;
}

const POLAR_PMD_STATUS_NAMES =
  "SUCCESS,INVALID_OP_CODE,INVALID_MEASUREMENT_TYPE,NOT_SUPPORTED,INVALID_LENGTH,INVALID_PARAMETER,ALREADY_IN_STATE,INVALID_RESOLUTION,INVALID_SAMPLE_RATE,INVALID_RANGE,INVALID_MTU,INVALID_NUMBER_OF_CHANNELS,INVALID_STATE,DEVICE_IN_CHARGER".split(
    ",",
  );

function failPmd(msg: string): never {
  throw new Error(`Polar PMD ${msg}`);
}

/**
 * Parse a Polar PMD Control Point response notification (`[0xF0, opCode, measurementType, status, ...]`).
 *
 * @param view Raw GATT `DataView` from {@link POLAR_PMD_CONTROL_POINT_UUID}.
 * @returns Decoded control-plane response including status name and success flag.
 */
export function parsePolarPmdControlResponse(view: DataView): PolarPmdControlResponse {
  if (view.byteLength < 4 || view.getUint8(0) !== 0xf0) {
    throw new Error("Invalid Polar PMD response");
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

function parsePolarDeltaChannels(
  view: DataView,
  startOffset: number,
  channelCount: number,
  refBytesPerChannel: 2 | 3,
  scaleFactor: number,
  label: string,
): number[][] {
  const out: number[][] = Array.from({ length: channelCount }, () => []);
  let pos = startOffset;
  const refSize = refBytesPerChannel * channelCount;
  while (pos < view.byteLength) {
    if (pos + refSize + 2 > view.byteLength) {
      failPmd(`delta ${label} frame truncated before delta`);
    }
    const cur: number[] = [];
    for (let c = 0; c < channelCount; c += 1) {
      const off = pos + c * refBytesPerChannel;
      const refVal =
        refBytesPerChannel === 2 ? view.getInt16(off, true) : decodeSignedInt24LE(view, off);
      cur.push(refVal);
      out[c].push(refVal * scaleFactor);
    }
    pos += refSize;

    const deltaBits = view.getUint8(pos);
    const sampleCount = view.getUint8(pos + 1);
    pos += 2;
    if (deltaBits === 0 || deltaBits > 24) {
      failPmd(`${label} bit width ${deltaBits}`);
    }
    const totalBytes = Math.ceil((sampleCount * channelCount * deltaBits) / 8);
    if (pos + totalBytes > view.byteLength) {
      failPmd(`${label} bitstream truncated`);
    }

    let bitCursor = 0;
    const signBit = 1 << (deltaBits - 1);
    const fullMod = 1 << deltaBits;
    const readSignedBits = (): number => {
      let acc = 0;
      for (let b = 0; b < deltaBits; b += 1) {
        const byteIdx = pos + (bitCursor >> 3);
        const bit = (view.getUint8(byteIdx) >> (bitCursor & 7)) & 1;
        acc |= bit << b;
        bitCursor += 1;
      }
      return (acc & signBit) !== 0 ? acc - fullMod : acc;
    };

    for (let s = 0; s < sampleCount; s += 1) {
      for (let c = 0; c < channelCount; c += 1) {
        cur[c] += readSignedBits();
        out[c].push(cur[c] * scaleFactor);
      }
    }
    pos += totalBytes;
  }
  return out;
}

/**
 * Parse a binary Polar PMD notification frame (`ECG` signed 24-bit µV, `PPG` 4-channel optical
 * uncompressed `0x00` or delta-compressed `0x80`, `ACC` 3-axis mG uncompressed `0x00`/`0x01`/`0x02`
 * or delta-compressed `0x80`/`0x81`/`0x82`, or `PPI` 6-byte optical pulse-interval records `0x00`).
 *
 * @param view Raw GATT `DataView` payload from {@link POLAR_PMD_DATA_UUID}.
 * @param accSampleRateHz Configured accelerometer sample rate (defaults to `50` Hz).
 * @param accFactor Conversion scale factor applied to compressed type `0x80` ACC samples (defaults to `1`).
 * @param ppgSampleRateHz Configured PPG sample rate (defaults to `55` Hz).
 * @param ppgFactor Conversion scale factor applied to PPG samples (defaults to `1`).
 * @returns Parsed ECG, PPG, ACC, or PPI frame with packet timestamp.
 */
export function parsePolarPmdFrame(
  view: DataView,
  accSampleRateHz: PolarAccSampleRateHz = 50,
  accFactor = 1,
  ppgSampleRateHz: PolarPpgSampleRateHz = POLAR_VERITY_PPG_SAMPLE_RATE_HZ,
  ppgFactor = 1,
): ParsedPolarPmdFrame {
  if (view.byteLength < 10) failPmd("frame needs at least 10 bytes");
  const measurementType = view.getUint8(0);
  const timestampNs = readUint64LE(view, 1);
  const frameType = view.getUint8(9);
  const payloadBytes = view.byteLength - 10;
  const badType = (k: string): never => failPmd(`${k} frame type 0x${frameType.toString(16)}`);
  const chkMul = (m: number): void => {
    if (!payloadBytes || payloadBytes % m) failPmd(`payload must be multiple of ${m}`);
  };

  if (measurementType === POLAR_PMD_TYPE_ECG) {
    if (frameType !== 0x00) badType("ECG");
    chkMul(3);
    const samplesUv: number[] = [];
    for (let off = 10; off < view.byteLength; off += 3) {
      samplesUv.push(decodeSignedInt24LE(view, off));
    }
    return { kind: "ecg", timestampNs, sampleRateHz: POLAR_ECG_SAMPLE_RATE_HZ, samplesUv };
  }

  if (measurementType === POLAR_PMD_TYPE_PPG) {
    if (frameType === 0x80) {
      const ch = parsePolarDeltaChannels(view, 10, 4, 3, ppgFactor, "PPG");
      return {
        kind: "ppg",
        timestampNs,
        sampleRateHz: ppgSampleRateHz,
        channels: [ch[0], ch[1], ch[2], ch[3]],
      };
    }
    if (frameType !== 0x00) badType("PPG");
    chkMul(12);
    const ch: [number[], number[], number[], number[]] = [[], [], [], []];
    for (let off = 10; off < view.byteLength; off += 12) {
      for (let c = 0; c < 4; c += 1) ch[c].push(decodeSignedInt24LE(view, off + c * 3) * ppgFactor);
    }
    return { kind: "ppg", timestampNs, sampleRateHz: ppgSampleRateHz, channels: ch };
  }

  if (measurementType === POLAR_PMD_TYPE_ACC) {
    const isDelta = (frameType & 0x80) !== 0;
    const baseType = frameType & 0x7f;
    if (baseType > 2) badType("ACC");
    if (isDelta) {
      const ch = parsePolarDeltaChannels(
        view,
        10,
        3,
        baseType === 2 ? 3 : 2,
        baseType === 0 ? accFactor : 1,
        "ACC",
      );
      return {
        kind: "acc",
        timestampNs,
        sampleRateHz: accSampleRateHz,
        axesMg: [ch[0], ch[1], ch[2]],
      };
    }
    const bytesPerAxis = baseType + 1;
    const stride = bytesPerAxis * 3;
    if (!payloadBytes || payloadBytes % stride) failPmd("ACC stride mismatch");
    const axes: [number[], number[], number[]] = [[], [], []];
    for (let off = 10; off < view.byteLength; off += stride) {
      for (let a = 0; a < 3; a += 1) {
        axes[a].push(
          bytesPerAxis === 1
            ? view.getInt8(off + a)
            : bytesPerAxis === 2
              ? view.getInt16(off + a * 2, true)
              : decodeSignedInt24LE(view, off + a * 3),
        );
      }
    }
    return { kind: "acc", timestampNs, sampleRateHz: accSampleRateHz, axesMg: axes };
  }

  if (measurementType === POLAR_PMD_TYPE_PPI) {
    if (frameType !== 0x00) badType("PPI");
    chkMul(6);
    const samples: PolarPpiSample[] = [];
    for (let off = 10; off < view.byteLength; off += 6) {
      const hrBpm = view.getUint8(off);
      const ppiMs = view.getUint16(off + 1, true);
      const errorEstimateMs = view.getUint16(off + 3, true);
      const flags = view.getUint8(off + 5);
      const blocker = (flags & 0x01) !== 0;
      const skinContactStatus = (flags & 0x02) !== 0;
      const skinContactSupported = (flags & 0x04) !== 0;
      const plausible = ppiMs >= POLAR_PPI_MIN_PLAUSIBLE_MS && ppiMs <= POLAR_PPI_MAX_PLAUSIBLE_MS;
      const valid = !blocker && (!skinContactSupported || skinContactStatus) && plausible;
      samples.push({
        hrBpm,
        ppiMs,
        errorEstimateMs,
        blocker,
        skinContactStatus,
        skinContactSupported,
        valid,
      });
    }
    return { kind: "ppi", timestampNs, samples };
  }

  failPmd(`unknown measurement type 0x${measurementType.toString(16)}`);
}

/**
 * Causal single-lead ECG-derived respiration (`EDR`) surrogate extractor for Polar H10 `130 Hz` ECG.
 *
 * Implements an amplitude-based QRS peak-to-trough EDR surrogate following Moody, Mark, Zoccola,
 * and Mantero (1985, *Computers in Cardiology* 12:113–116), causally resampled via beat-to-beat
 * linear interpolation onto a uniform `4 Hz` ({@link POLAR_EDR_SAMPLE_RATE_HZ}) grid so downstream
 * respiratory frequency estimators read true physical time regardless of heart rate. This surrogate
 * has not been validated against a respiration-belt reference.
 */
export class PolarEdrExtractor {
  private readonly sampleRateHz: number;
  private readonly qrsHalfWin: number;
  private readonly refractorySamples: number;
  private readonly warmupSamples: number;
  private readonly decayAfterSamples: number;
  private readonly ringMask: number;
  private readonly hpRing: Float64Array;
  private prevX = 0;
  private prevHp = 0;
  private sampleIndex = 0;
  private runningPeak = 0;
  private lastBeatIdx = -Infinity;
  private candPeakIdx: number | null = null;
  private candPeakAbs = 0;
  private baselineUv: number | null = null;
  private prevEdrTimeS: number | null = null;
  private prevEdrUv = 0;
  private nextGridIdx = 0;

  /**
   * Prepare the extractor for single-lead ECG sampled at `sampleRateHz`.
   *
   * @param sampleRateHz ECG sample rate in hertz (defaults to `130`; must be finite and `> 30`).
   */
  constructor(sampleRateHz: number = POLAR_ECG_SAMPLE_RATE_HZ) {
    if (!Number.isFinite(sampleRateHz) || sampleRateHz <= 30) {
      throw new RangeError(`EDR sample rate must be finite and above 30 Hz, got ${sampleRateHz}`);
    }
    this.sampleRateHz = sampleRateHz;
    this.qrsHalfWin = Math.max(4, Math.round(0.06 * sampleRateHz));
    this.refractorySamples = Math.max(8, Math.round(0.24 * sampleRateHz));
    this.warmupSamples = Math.round(0.4 * sampleRateHz);
    this.decayAfterSamples = Math.round(2.0 * sampleRateHz);
    let ringSize = 32;
    while (ringSize < this.qrsHalfWin * 4) ringSize *= 2;
    this.ringMask = ringSize - 1;
    this.hpRing = new Float64Array(ringSize);
  }

  /**
   * Process a contiguous block of ECG samples in µV and return uniform `4 Hz` causally resampled
   * demeaned EDR surrogate values in µV.
   *
   * @param samplesUv Signed ECG samples in microvolts.
   * @returns Uniform `4 Hz` demeaned respiratory QRS amplitude modulation surrogate values (`µV`).
   */
  ingest(samplesUv: readonly number[]): number[] {
    const out: number[] = [];
    for (let i = 0; i < samplesUv.length; i += 1) {
      const x = samplesUv[i];
      if (!Number.isFinite(x)) {
        throw new RangeError("EDR ECG sample must be finite");
      }
      const idx = this.sampleIndex;
      const hp = idx === 0 ? 0 : 0.96 * (this.prevHp + x - this.prevX);
      this.prevX = x;
      this.prevHp = hp;
      this.hpRing[idx & this.ringMask] = hp;
      this.sampleIndex += 1;

      const absHp = Math.abs(hp);
      if (idx < this.warmupSamples) {
        if (absHp > this.runningPeak) this.runningPeak = absHp;
        continue;
      }

      if (this.candPeakIdx !== null) {
        if (absHp > this.candPeakAbs) {
          this.candPeakIdx = idx;
          this.candPeakAbs = absHp;
        }
        if (idx - this.candPeakIdx >= this.qrsHalfWin) {
          const beatIdx = this.candPeakIdx;
          const start = Math.max(0, beatIdx - this.qrsHalfWin);
          const end = beatIdx + this.qrsHalfWin;
          let lo = Infinity;
          let hi = -Infinity;
          for (let k = start; k <= end; k += 1) {
            const v = this.hpRing[k & this.ringMask];
            if (v < lo) lo = v;
            if (v > hi) hi = v;
          }
          const ptpUv = hi - lo;
          this.runningPeak = 0.25 * this.candPeakAbs + 0.75 * this.runningPeak;
          this.lastBeatIdx = beatIdx;
          this.candPeakIdx = null;
          this.candPeakAbs = 0;
          if (this.baselineUv === null) {
            this.baselineUv = ptpUv;
          } else {
            const edrUv = ptpUv - this.baselineUv;
            this.baselineUv = 0.875 * this.baselineUv + 0.125 * ptpUv;
            const beatTimeS = beatIdx / this.sampleRateHz;
            if (this.prevEdrTimeS === null) {
              this.prevEdrTimeS = beatTimeS;
              this.prevEdrUv = edrUv;
              this.nextGridIdx = Math.floor(beatTimeS * POLAR_EDR_SAMPLE_RATE_HZ) + 1;
            } else {
              const dt = beatTimeS - this.prevEdrTimeS;
              const dy = edrUv - this.prevEdrUv;
              while (this.nextGridIdx / POLAR_EDR_SAMPLE_RATE_HZ <= beatTimeS) {
                const gridT = this.nextGridIdx / POLAR_EDR_SAMPLE_RATE_HZ;
                out.push(this.prevEdrUv + ((gridT - this.prevEdrTimeS) / dt) * dy);
                this.nextGridIdx += 1;
              }
              this.prevEdrTimeS = beatTimeS;
              this.prevEdrUv = edrUv;
            }
          }
        }
        continue;
      }

      const refIdx = Math.max(this.lastBeatIdx, this.warmupSamples);
      if (idx - refIdx > this.decayAfterSamples) {
        this.runningPeak *= 0.999;
      }
      const threshold = Math.max(50, 0.45 * this.runningPeak);
      if (absHp >= threshold && idx - this.lastBeatIdx >= this.refractorySamples) {
        this.candPeakIdx = idx;
        this.candPeakAbs = absHp;
      }
    }
    return out;
  }
}

function relativeDeviceTicksNs(timestampNs: bigint, originTimestampNs?: bigint): number {
  const relNs =
    originTimestampNs !== undefined
      ? Number(timestampNs - originTimestampNs)
      : Number(timestampNs % BigInt(Number.MAX_SAFE_INTEGER));
  return Math.max(0, relNs);
}

const polarCh = (
  index: number,
  channel_id: string,
  measure_id: string,
  unit_ucum: string,
): SignalChannelDescriptor => ({ index, channel_id, measure_id, unit_ucum });

function buildPolarSignalFrame(
  kind: string,
  model: string,
  options: { streamId: string; sourceId: string; epochId: string; sequence: number },
  numeratorHz: number,
  channels: SignalChannelDescriptor[],
  channelValues: number[][],
  deviceTime: boolean,
  ticksNs?: number,
  uncertaintyNs = 8_000_000,
  quality?: SignalQualityAnnotation[],
): SignalFrameV1 {
  return buildSignalFrame({
    streamId: options.streamId,
    sourceId: options.sourceId,
    sourceKind: `wearable.ble.polar_pmd_${kind}`,
    manufacturer: "Polar",
    model,
    epochId: options.epochId,
    sequence: options.sequence,
    numeratorHz,
    denominator: 1,
    uncertaintyNs,
    timeRole: deviceTime ? "source_device" : "host_receive",
    timeOrigin: deviceTime ? "device_measured" : "host_observed",
    channels,
    channelValues,
    quality,
    ticksNs,
  });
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
  return buildPolarSignalFrame(
    "ecg",
    "H10",
    options,
    parsed.sampleRateHz,
    [polarCh(0, "ecg0", "cardiac.ecg", "uV")],
    [parsed.samplesUv],
    true,
    relativeDeviceTicksNs(parsed.timestampNs, options.originTimestampNs),
  );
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
  return buildPolarSignalFrame(
    "rr",
    "H10",
    options,
    1,
    [polarCh(0, "rr0", "cardiac.rr", "ms")],
    [Array.from(rrIntervalsMs)],
    false,
    options.ticksNs,
  );
}

/**
 * Convert uniform `4 Hz` host-derived Polar H10 EDR surrogate samples (Moody et al. 1985;
 * unvalidated against a respiration reference) into a canonical `fluctara.frame.v1` SignalFrame.
 */
export function polarEdrToSignalFrame(
  edrSamplesUv: readonly number[],
  options: {
    streamId: string;
    sourceId: string;
    epochId: string;
    sequence: number;
    ticksNs?: number;
  },
): SignalFrameV1 {
  return buildPolarSignalFrame(
    "edr",
    "H10",
    options,
    POLAR_EDR_SAMPLE_RATE_HZ,
    [polarCh(0, "edr0", "respiration.edr", "uV")],
    [Array.from(edrSamplesUv)],
    false,
    options.ticksNs,
  );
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
    model?: string;
  },
): SignalFrameV1 {
  return buildPolarSignalFrame(
    "acc",
    options.model ?? "H10",
    options,
    parsed.sampleRateHz,
    [
      polarCh(0, "acc_x", "motion.acc_x", "m[g_0]"),
      polarCh(1, "acc_y", "motion.acc_y", "m[g_0]"),
      polarCh(2, "acc_z", "motion.acc_z", "m[g_0]"),
    ],
    [parsed.axesMg[0], parsed.axesMg[1], parsed.axesMg[2]],
    true,
    relativeDeviceTicksNs(parsed.timestampNs, options.originTimestampNs),
  );
}

/** Convert a parsed Polar Verity Sense 4-channel PPG packet into a canonical `fluctara.frame.v1` SignalFrame. */
export function polarPpgToSignalFrame(
  parsed: ParsedPolarPpgFrame,
  options: {
    streamId: string;
    sourceId: string;
    epochId: string;
    sequence: number;
    originTimestampNs?: bigint;
  },
): SignalFrameV1 {
  return buildPolarSignalFrame(
    "ppg",
    "Verity Sense",
    options,
    parsed.sampleRateHz,
    [
      polarCh(0, "ppg0", "cardiac.ppg_ppg0", "1"),
      polarCh(1, "ppg1", "cardiac.ppg_ppg1", "1"),
      polarCh(2, "ppg2", "cardiac.ppg_ppg2", "1"),
      polarCh(3, "ambient", "cardiac.ppg_ambient", "1"),
    ],
    [parsed.channels[0], parsed.channels[1], parsed.channels[2], parsed.channels[3]],
    true,
    relativeDeviceTicksNs(parsed.timestampNs, options.originTimestampNs),
  );
}

/**
 * Convert a parsed Polar Verity Sense optical PPI packet into a canonical `fluctara.frame.v1`
 * SignalFrame, emitting explicit `invalid` quality annotations on channel `0` (`cardiac.ppi_ibi`)
 * whenever any sample carries the firmware blocker flag or reports lost skin contact.
 */
export function polarPpiToSignalFrame(
  parsed: ParsedPolarPpiFrame,
  options: {
    streamId: string;
    sourceId: string;
    epochId: string;
    sequence: number;
    ticksNs?: number;
  },
): SignalFrameV1 {
  const quality: SignalQualityAnnotation[] = [];
  const addInvalid = (code: string, detail: string) =>
    quality.push({ code, severity: "invalid", channel_index: 0, detail });
  if (parsed.samples.some((s) => s.blocker)) {
    addInvalid("polar.ppi_blocker", "PPI blocker active");
  }
  if (parsed.samples.some((s) => s.skinContactSupported && !s.skinContactStatus)) {
    addInvalid("polar.ppi_skin_contact_lost", "PPI skin contact lost");
  }
  if (
    parsed.samples.some(
      (s) => s.ppiMs < POLAR_PPI_MIN_PLAUSIBLE_MS || s.ppiMs > POLAR_PPI_MAX_PLAUSIBLE_MS,
    )
  ) {
    addInvalid("polar.ppi_out_of_range", "PPI outside [250, 2000] ms");
  }
  return buildPolarSignalFrame(
    "ppi",
    "Verity Sense",
    options,
    1,
    [
      polarCh(0, "ppi0", "cardiac.ppi_ibi", "ms"),
      polarCh(1, "ppi_err0", "cardiac.ppi_error", "ms"),
      polarCh(2, "hr0", "cardiac.hr", "/min"),
    ],
    [
      parsed.samples.map((s) => s.ppiMs),
      parsed.samples.map((s) => s.errorEstimateMs),
      parsed.samples.map((s) => s.hrBpm),
    ],
    false,
    options.ticksNs,
    15_000_000,
    quality,
  );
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
  failPmd("control point does not support GATT writes");
}

interface PolarPmdStartStep {
  readonly measurementType: PolarPmdMeasurementType;
  readonly command: Uint8Array<ArrayBuffer>;
}

async function openPolarPmdSession(config: {
  bluetooth: NavigatorBluetoothLike;
  filters: BleServiceFilter[];
  rejectDeviceName: (name: string) => string | null;
  defaultLabel: string;
  defaultSourceId: string;
  pluginId: string;
  streamId: string;
  childStreamIds: string[];
  startSteps: readonly PolarPmdStartStep[];
  ackTimeoutMs: number;
  onDataView: (view: DataView, sourceId: string) => void;
  onError?: (err: Error) => void;
  onUnexpectedDisconnect?: () => void;
}): Promise<BrowserSensorSession> {
  const device = await config.bluetooth.requestDevice({ filters: config.filters });
  if (device.name) {
    const refusal = config.rejectDeviceName(device.name);
    if (refusal) throw new Error(refusal);
  }
  if (!device.gatt) failPmd("device lacks GATT server");
  const server = await device.gatt!.connect();
  const sourceId = device.id || config.defaultSourceId;

  let controlPoint: BleCharacteristicLike | null = null;
  let dataChar: BleCharacteristicLike | null = null;
  const startedTypes: PolarPmdMeasurementType[] = [];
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
    step: PolarPmdStartStep,
  ): Promise<void> => {
    let resolveAck!: (value: PolarPmdControlResponse) => void;
    let rejectAck!: (reason?: unknown) => void;
    const ackPromise = new Promise<PolarPmdControlResponse>((resolve, reject) => {
      resolveAck = resolve;
      rejectAck = reject;
    });
    const timer = setTimeout(() => {
      rejectAck(new Error(`PMD ack timed out for 0x${step.measurementType.toString(16)}`));
    }, config.ackTimeoutMs);
    const entry = { opCode: 0x02, measurementType: step.measurementType, resolve: resolveAck, timer };
    pendingAcks.push(entry);
    let ackSettled = false;
    const clearPendingEntry = () => {
      const idx = pendingAcks.indexOf(entry);
      if (idx !== -1) pendingAcks.splice(idx, 1);
      clearTimeout(entry.timer);
    };
    const observedAck = ackPromise.then(
      (value) => ({ ok: true as const, value }),
      (reason: unknown) => ({ ok: false as const, reason }),
    );
    void writeCharacteristic(cp, step.command).then(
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
    if (!outcome.ok) throw outcome.reason;
    if (!outcome.value.ok) {
      failPmd(`rejected start command 0x${step.measurementType.toString(16)}: ${outcome.value.statusName}`);
    }
  };

  const dataListener = (ev: Event) => {
    if (!started || disconnected) return;
    const target = ev.target as { value?: DataView | null } | null;
    const view = target?.value ?? dataChar?.value;
    if (!view) return;
    try {
      config.onDataView(view, sourceId);
    } catch (err) {
      config.onError?.(err instanceof Error ? err : new Error("Invalid Polar PMD packet"));
    }
  };

  const handleRadioDrop = () => {
    if (!disconnected) {
      disconnected = true;
      config.onUnexpectedDisconnect?.();
    }
  };

  const cleanup = async (): Promise<void> => {
    started = false;
    disconnected = true;
    device.removeEventListener?.("gattserverdisconnected", handleRadioDrop);
    const runBounded = (op: Promise<unknown>, ms = 250): Promise<void> =>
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
      for (const mType of startedTypes) {
        await runBounded(writeCharacteristic(controlPoint, buildPolarStopCommand(mType)));
      }
    }
    if (dataChar && dataListening) {
      dataChar.removeEventListener("characteristicvaluechanged", dataListener);
      dataListening = false;
      await runBounded(dataChar.stopNotifications());
    }
    if (controlPoint && controlListening) {
      controlPoint.removeEventListener("characteristicvaluechanged", cpListener);
      controlListening = false;
      await runBounded(controlPoint.stopNotifications());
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

    for (const step of config.startSteps) {
      await sendStartAndAwaitAck(controlPoint, step);
      startedTypes.push(step.measurementType);
    }
    started = true;
    device.addEventListener?.("gattserverdisconnected", handleRadioDrop);
  } catch (err) {
    await cleanup();
    throw err;
  }

  return {
    pluginId: config.pluginId,
    streamId: config.streamId,
    childStreamIds: config.childStreamIds,
    label: device.name || config.defaultLabel,
    disconnect: cleanup,
  };
}

/**
 * Connect to a Polar H10 via Chromium Web Bluetooth PMD, validate control-point
 * `0xF0` acknowledgements for `130 Hz` ECG (and optional `25/50/100/200 Hz` 3-axis ACC),
 * run online Pan-Tompkins RR and optional ECG-derived respiration (`EDR`) extraction,
 * and emit canonical `fluctara.frame.v1` frames into `onFrame` and an optional local worklet.
 */
export async function connectPolarPmdSensor(options: {
  bluetooth: NavigatorBluetoothLike;
  onFrame: (frame: SignalFrameV1) => void;
  onError?: (err: Error) => void;
  onUnexpectedDisconnect?: () => void;
  workletSession?: ClosedLoopWorkletSession | null;
  enableAcc?: boolean;
  enableEdr?: boolean;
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
  const enableEdr = options.enableEdr ?? true;
  const detector = new PanTompkinsDetector(POLAR_ECG_SAMPLE_RATE_HZ);
  const edr = enableEdr ? new PolarEdrExtractor(POLAR_ECG_SAMPLE_RATE_HZ) : null;
  let seq = 0;
  let originTimestampNs: bigint | undefined;

  const emitFrame = (frame: SignalFrameV1) => {
    options.workletSession?.ingestSignalFrame(frame);
    options.onFrame(frame);
  };

  const startSteps: PolarPmdStartStep[] = [
    { measurementType: POLAR_PMD_TYPE_ECG, command: buildPolarStartEcgCommand(POLAR_ECG_SAMPLE_RATE_HZ, 14) },
  ];
  if (enableAcc) {
    startSteps.push({
      measurementType: POLAR_PMD_TYPE_ACC,
      command: buildPolarStartAccCommand(accSampleRateHz, 8, 16),
    });
  }
  const childStreamIds = [`${streamId}.ecg`, `${streamId}.rr`];
  if (enableEdr) childStreamIds.push(`${streamId}.edr`);
  if (enableAcc) childStreamIds.push(`${streamId}.acc`);

  return openPolarPmdSession({
    bluetooth: options.bluetooth,
    filters: [{ namePrefix: "Polar H10", services: [POLAR_PMD_SERVICE_UUID] }],
    rejectDeviceName: (name) =>
      /verity|sense/i.test(name)
        ? "Polar Verity Sense does not support 130 Hz PMD ECG; use Polar Verity Sense PMD (PPG + PPI + 52 Hz ACC)"
        : null,
    defaultLabel: "Polar H10",
    defaultSourceId: "polar-pmd-device",
    pluginId: "ble.polar_pmd_ecg_acc",
    streamId,
    childStreamIds,
    startSteps,
    ackTimeoutMs: options.ackTimeoutMs ?? 3_000,
    onError: options.onError,
    onUnexpectedDisconnect: options.onUnexpectedDisconnect,
    onDataView: (view, sourceId) => {
      const parsed = parsePolarPmdFrame(view, accSampleRateHz, accFactor);
      if (originTimestampNs === undefined) originTimestampNs = parsed.timestampNs;
      const meta = (suffix: string) => ({
        streamId: `${streamId}.${suffix}`,
        sourceId,
        epochId,
        sequence: (seq += 1),
      });
      if (parsed.kind === "ecg") {
        emitFrame(polarEcgToSignalFrame(parsed, { ...meta("ecg"), originTimestampNs }));
        const rr = detector.ingest(parsed.samplesUv);
        if (rr.length) emitFrame(polarRrToSignalFrame(rr, meta("rr")));
        if (edr) {
          const edrSamples = edr.ingest(parsed.samplesUv);
          if (edrSamples.length) emitFrame(polarEdrToSignalFrame(edrSamples, meta("edr")));
        }
      } else if (parsed.kind === "acc") {
        emitFrame(polarAccToSignalFrame(parsed, { ...meta("acc"), originTimestampNs }));
      }
    },
  });
}

/**
 * Connect to a Polar Verity Sense via Chromium Web Bluetooth PMD, validate `0xF0` control-point
 * acknowledgements for `55/135 Hz` 4-channel optical PPG, optional optical PPI (with blocker and
 * skin-contact quality gating), and optional `52 Hz` 3-axis ACC, and emit canonical
 * `fluctara.frame.v1` frames into `onFrame` and an optional local worklet.
 */
export async function connectPolarVerityPmdSensor(options: {
  bluetooth: NavigatorBluetoothLike;
  onFrame: (frame: SignalFrameV1) => void;
  onError?: (err: Error) => void;
  onUnexpectedDisconnect?: () => void;
  workletSession?: ClosedLoopWorkletSession | null;
  ppgSampleRateHz?: PolarPpgSampleRateHz;
  ppgFactor?: number;
  enablePpi?: boolean;
  enableAcc?: boolean;
  accSampleRateHz?: PolarAccSampleRateHz;
  accFactor?: number;
  ackTimeoutMs?: number;
  streamId?: string;
  epochId?: string;
}): Promise<BrowserSensorSession> {
  const streamId = options.streamId ?? "ble.polar_verity";
  const epochId = options.epochId ?? `verity-ep-${Date.now()}`;
  const ppgSampleRateHz = options.ppgSampleRateHz ?? POLAR_VERITY_PPG_SAMPLE_RATE_HZ;
  const ppgFactor = options.ppgFactor ?? 1;
  const enablePpi = options.enablePpi ?? true;
  const enableAcc = options.enableAcc ?? true;
  const accSampleRateHz = options.accSampleRateHz ?? POLAR_VERITY_ACC_SAMPLE_RATE_HZ;
  const accFactor = options.accFactor ?? 1;
  let seq = 0;
  let originTimestampNs: bigint | undefined;

  const emitFrame = (frame: SignalFrameV1) => {
    options.workletSession?.ingestSignalFrame(frame);
    options.onFrame(frame);
  };

  const startSteps: PolarPmdStartStep[] = [
    { measurementType: POLAR_PMD_TYPE_PPG, command: buildPolarStartPpgCommand(ppgSampleRateHz, 22, 4) },
  ];
  const childStreamIds = [`${streamId}.ppg`];
  if (enablePpi) {
    startSteps.push({ measurementType: POLAR_PMD_TYPE_PPI, command: buildPolarStartPpiCommand() });
    childStreamIds.push(`${streamId}.ppi`);
  }
  if (enableAcc) {
    startSteps.push({
      measurementType: POLAR_PMD_TYPE_ACC,
      command: buildPolarStartAccCommand(accSampleRateHz, 8, 16),
    });
    childStreamIds.push(`${streamId}.acc`);
  }

  return openPolarPmdSession({
    bluetooth: options.bluetooth,
    filters: [
      { namePrefix: "Polar Sense", services: [POLAR_PMD_SERVICE_UUID] },
      { namePrefix: "Polar Verity", services: [POLAR_PMD_SERVICE_UUID] },
    ],
    rejectDeviceName: (name) =>
      /\bh10\b/i.test(name)
        ? "Polar H10 does not support optical PMD PPG/PPI; use Polar H10 PMD (130 Hz ECG + ACC)"
        : null,
    defaultLabel: "Polar Verity Sense",
    defaultSourceId: "polar-verity-device",
    pluginId: "ble.polar_verity_pmd_ppg_ppi",
    streamId,
    childStreamIds,
    startSteps,
    ackTimeoutMs: options.ackTimeoutMs ?? 3_000,
    onError: options.onError,
    onUnexpectedDisconnect: options.onUnexpectedDisconnect,
    onDataView: (view, sourceId) => {
      const parsed = parsePolarPmdFrame(view, accSampleRateHz, accFactor, ppgSampleRateHz, ppgFactor);
      const meta = (suffix: string) => ({
        streamId: `${streamId}.${suffix}`,
        sourceId,
        epochId,
        sequence: (seq += 1),
      });
      if (parsed.kind === "ppg") {
        if (originTimestampNs === undefined) originTimestampNs = parsed.timestampNs;
        emitFrame(polarPpgToSignalFrame(parsed, { ...meta("ppg"), originTimestampNs }));
      } else if (parsed.kind === "ppi") {
        emitFrame(polarPpiToSignalFrame(parsed, meta("ppi")));
      } else if (parsed.kind === "acc") {
        if (originTimestampNs === undefined) originTimestampNs = parsed.timestampNs;
        emitFrame(
          polarAccToSignalFrame(parsed, { ...meta("acc"), originTimestampNs, model: "Verity Sense" }),
        );
      }
    },
  });
}
