// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Chromium Web Bluetooth Muse 2/S (0xFE8D: 256 Hz 12-bit EEG, 64 Hz 24-bit PPG, 52 Hz IMU)

import {
  buildSignalFrame,
  type BleCharacteristicLike,
  type BrowserSensorSession,
  type NavigatorBluetoothLike,
  type SignalFrameV1,
  type SignalQualityAnnotation,
} from "@/lib/sensor-bus";
import type { ClosedLoopWorkletSession } from "@/lib/closedloop-worklet-engine";

/** Interaxon Muse 2 / Muse S BLE GATT service UUID (`0xFE8D`). */
export const MUSE_SERVICE_UUID = 0xfe8d as const;

/** Muse GATT control characteristic UUID (ASCII length-prefixed commands). */
export const MUSE_CONTROL_CHAR_UUID = "273e0001-4c4d-454d-96be-f03bac821358" as const;

/** Muse EEG GATT characteristic UUIDs (`256 Hz`, 12 packed 12-bit samples per 20-byte packet). */
export const MUSE_EEG_CHAR_UUIDS = {
  /** Left temporal electrode (behind the left ear). */
  tp9: "273e0003-4c4d-454d-96be-f03bac821358",
  /** Left frontal electrode (forehead). */
  af7: "273e0004-4c4d-454d-96be-f03bac821358",
  /** Right frontal electrode (forehead). */
  af8: "273e0005-4c4d-454d-96be-f03bac821358",
  /** Right temporal electrode (behind the right ear). */
  tp10: "273e0006-4c4d-454d-96be-f03bac821358",
  /** Auxiliary input (micro-USB electrode), when fitted. */
  aux: "273e0007-4c4d-454d-96be-f03bac821358",
} as const;

/** Muse 2/S PPG GATT characteristic UUIDs (`64 Hz`, 6 packed 24-bit unsigned samples per packet). */
export const MUSE_PPG_CHAR_UUIDS = {
  /** First optical channel (ambient). */
  ppg1: "273e000f-4c4d-454d-96be-f03bac821358",
  /** Second optical channel (infrared). */
  ppg2: "273e0010-4c4d-454d-96be-f03bac821358",
  /** Third optical channel (red). */
  ppg3: "273e0011-4c4d-454d-96be-f03bac821358",
} as const;

/** Muse 2/S IMU GATT characteristic UUIDs (`52 Hz`, 3 tri-axial signed 16-bit samples per packet). */
export const MUSE_IMU_CHAR_UUIDS = {
  /** Tri-axial gyroscope. */
  gyro: "273e0009-4c4d-454d-96be-f03bac821358",
  /** Tri-axial accelerometer. */
  acc: "273e000a-4c4d-454d-96be-f03bac821358",
} as const;

/** Muse 12-bit EEG conversion factor in microvolts per LSB (`1000 / 2048 = 0.48828125 µV`). */
export const MUSE_EEG_SCALE_UV_PER_LSB = 1000 / 2048;

/** Muse 12-bit unsigned zero-offset midpoint (`2048`). */
export const MUSE_EEG_OFFSET_COUNTS = 2048;

/** Muse accelerometer conversion factor in g per LSB (`1 / 16384`). */
export const MUSE_ACC_SCALE_G_PER_LSB = 0.0000610352;

/** Muse gyroscope conversion factor in degrees per second per LSB. */
export const MUSE_GYRO_SCALE_DPS_PER_LSB = 0.0074768;

/** Supported Muse GATT preset commands (`p21`: 4-ch EEG + IMU; `p50`: EEG + 64 Hz PPG + IMU). */
export type MusePreset = "p21" | "p50";

/** Named Muse EEG electrode channels. */
export type MuseEegChannel = keyof typeof MUSE_EEG_CHAR_UUIDS;

/** Named Muse optical PPG channels. */
export type MusePpgChannel = keyof typeof MUSE_PPG_CHAR_UUIDS;

/** Decoded Muse 20-byte 12-bit EEG notification packet. */
export interface ParsedMuseEegPacket {
  /** 16-bit big-endian hardware packet sequence index (`0..65535`). */
  readonly packetIndex: number;
  /** Electrode name (`tp9`, `af7`, `af8`, `tp10`, `aux`). */
  readonly channel: MuseEegChannel;
  /** Twelve unpacked EEG samples in microvolts (µV). */
  readonly samplesUv: number[];
}

/** Decoded Muse 20-byte 24-bit PPG notification packet (`64 Hz`). */
export interface ParsedMusePpgPacket {
  /** 16-bit big-endian hardware packet sequence index (`0..65535`). */
  readonly packetIndex: number;
  /** Optical channel (`ppg1` ambient, `ppg2` IR, `ppg3` Red). */
  readonly channel: MusePpgChannel;
  /** Six unpacked unsigned 24-bit optical intensity counts. */
  readonly samplesRaw24: number[];
}

/** Decoded Muse 20-byte 3-axis IMU notification packet (`52 Hz`). */
export interface ParsedMuseImuPacket {
  /** 16-bit big-endian hardware packet sequence index (`0..65535`). */
  readonly packetIndex: number;
  /** Modality (`acc` in g or `gyro` in deg/s). */
  readonly kind: "acc" | "gyro";
  /** Three tri-axial samples `[x[], y[], z[]]`. */
  readonly axes: readonly [number[], number[], number[]];
}

/** Signal-derived electrode contact quality assessment (no assumed GATT HSI characteristic). */
export interface MuseElectrodeContactAssessment {
  /** Discrete contact quality state. */
  readonly state: "good" | "marginal" | "lost";
  /** Normalised contact quality score (`1.0`, `0.5`, or `0.0`). */
  readonly quality: number;
  /** Sample standard deviation in microvolts. */
  readonly stdUv: number;
  /** Peak absolute amplitude in microvolts. */
  readonly maxAbsUv: number;
  /** Canonical signal-quality annotation driving `ControlTrustGate`. */
  readonly annotation: SignalQualityAnnotation & {
    /** Human-readable reason for the contact state, with the measured spread and peak. */
    readonly detail: string;
  };
}

/**
 * Encode one Muse ASCII control command as `[length, ...asciiBytes, 0x0a]`.
 *
 * @param command Command string such as `"p21"`, `"p50"`, `"d"`, `"h"`, or `"k"`.
 * @returns Length-prefixed command packet for {@link MUSE_CONTROL_CHAR_UUID}.
 */
export function encodeMuseCommand(command: string): Uint8Array<ArrayBuffer> {
  if (!command || command.length > 16) {
    throw new Error("Muse command must be 1..16 ASCII characters");
  }
  const out = new Uint8Array(command.length + 2);
  out[0] = command.length + 1;
  for (let i = 0; i < command.length; i += 1) {
    out[i + 1] = command.charCodeAt(i) & 0x7f;
  }
  out[command.length + 1] = 0x0a;
  return out;
}

/**
 * Unpack a 20-byte Muse 2/S EEG notification (2-byte BE sequence + 12 big-endian 12-bit samples)
 * and convert to microvolts via `(raw12 - 2048) * 0.48828125`.
 */
export function parseMuseEegPacket(
  view: DataView,
  channel: MuseEegChannel,
): ParsedMuseEegPacket {
  if (view.byteLength !== 20) {
    throw new Error(`Muse EEG packet must be 20 bytes (got ${view.byteLength})`);
  }
  const packetIndex = view.getUint16(0, false);
  const samplesUv: number[] = [];
  for (let off = 2; off < 20; off += 3) {
    const b0 = view.getUint8(off);
    const b1 = view.getUint8(off + 1);
    const b2 = view.getUint8(off + 2);
    const s0 = (b0 << 4) | (b1 >> 4);
    const s1 = ((b1 & 0x0f) << 8) | b2;
    samplesUv.push((s0 - MUSE_EEG_OFFSET_COUNTS) * MUSE_EEG_SCALE_UV_PER_LSB);
    samplesUv.push((s1 - MUSE_EEG_OFFSET_COUNTS) * MUSE_EEG_SCALE_UV_PER_LSB);
  }
  return { packetIndex, channel, samplesUv };
}

/**
 * Unpack a 20-byte Muse 2/S PPG notification (`64 Hz`): 2-byte BE sequence index followed by
 * 6 unsigned 24-bit big-endian optical intensity samples (`(b0 << 16) | (b1 << 8) | b2`).
 */
export function parseMusePpgPacket(
  view: DataView,
  channel: MusePpgChannel,
): ParsedMusePpgPacket {
  if (view.byteLength !== 20) {
    throw new Error(`Muse PPG packet must be 20 bytes (got ${view.byteLength})`);
  }
  const packetIndex = view.getUint16(0, false);
  const samplesRaw24: number[] = [];
  for (let off = 2; off < 20; off += 3) {
    const b0 = view.getUint8(off);
    const b1 = view.getUint8(off + 1);
    const b2 = view.getUint8(off + 2);
    samplesRaw24.push(((b0 << 16) | (b1 << 8) | b2) >>> 0);
  }
  return { packetIndex, channel, samplesRaw24 };
}

/**
 * Unpack a 20-byte Muse 2/S IMU notification (`52 Hz`): 2-byte BE sequence index followed by
 * 3 tri-axial signed 16-bit big-endian samples scaled into g (`acc`) or deg/s (`gyro`).
 */
export function parseMuseImuPacket(
  view: DataView,
  kind: "acc" | "gyro",
): ParsedMuseImuPacket {
  if (view.byteLength !== 20) {
    throw new Error(`Muse IMU packet must be 20 bytes (got ${view.byteLength})`);
  }
  const packetIndex = view.getUint16(0, false);
  const scale = kind === "acc" ? MUSE_ACC_SCALE_G_PER_LSB : MUSE_GYRO_SCALE_DPS_PER_LSB;
  const xs: number[] = [];
  const ys: number[] = [];
  const zs: number[] = [];
  for (let sample = 0; sample < 3; sample += 1) {
    const off = 2 + sample * 6;
    xs.push(view.getInt16(off, false) * scale);
    ys.push(view.getInt16(off + 2, false) * scale);
    zs.push(view.getInt16(off + 4, false) * scale);
  }
  return { packetIndex, kind, axes: [xs, ys, zs] };
}

/** Wrap-aware 16-bit Muse GATT packet-loss tracker (`0..65535`). */
export class MusePacketLossTracker {
  private lastIndex: number | null = null;
  private droppedTotal = 0;

  /** Record the next 16-bit packet index and return the number of missing packets since the previous frame. */
  observe(packetIndex: number): number {
    if (this.lastIndex === null) {
      this.lastIndex = packetIndex & 0xffff;
      return 0;
    }
    const delta = (packetIndex - this.lastIndex) & 0xffff;
    this.lastIndex = packetIndex & 0xffff;
    const dropped = delta > 1 && delta < 32768 ? delta - 1 : 0;
    this.droppedTotal += dropped;
    return dropped;
  }

  /** Total packets lost across the session so far. */
  totalDropped(): number {
    return this.droppedTotal;
  }
}

/**
 * Estimate Muse electrode contact quality directly from decoded EEG microvolt statistics
 * (railed amplitude `>= 990 µV`, flatline `std < 0.5 µV`, or severe high-impedance noise
 * `std > 120 µV`) rather than assuming a vendor GATT HSI characteristic.
 */
export function assessMuseElectrodeContact(
  samplesUv: readonly number[],
  channelIndex = 0,
  droppedPackets = 0,
): MuseElectrodeContactAssessment {
  if (samplesUv.length === 0) {
    return {
      state: "lost",
      quality: 0,
      stdUv: 0,
      maxAbsUv: 0,
      annotation: {
        code: "eeg.electrode_contact_lost",
        severity: "invalid",
        channel_index: channelIndex,
        detail: "empty EEG window",
      },
    };
  }
  let mean = 0;
  let maxAbsUv = 0;
  for (let i = 0; i < samplesUv.length; i += 1) {
    mean += samplesUv[i];
    maxAbsUv = Math.max(maxAbsUv, Math.abs(samplesUv[i]));
  }
  mean /= samplesUv.length;
  let varSum = 0;
  for (let i = 0; i < samplesUv.length; i += 1) {
    const d = samplesUv[i] - mean;
    varSum += d * d;
  }
  const stdUv = Math.sqrt(varSum / samplesUv.length);

  if (maxAbsUv >= 990 || stdUv < 0.5 || stdUv > 150) {
    return {
      state: "lost",
      quality: 0,
      stdUv,
      maxAbsUv,
      annotation: {
        code: "eeg.electrode_contact_lost",
        severity: "invalid",
        channel_index: channelIndex,
        detail:
          maxAbsUv >= 990
            ? "electrode railed"
            : stdUv < 0.5
              ? "electrode flatline"
              : "high-impedance saturation",
      },
    };
  }
  if (stdUv > 80 || droppedPackets > 0) {
    return {
      state: "marginal",
      quality: 0.5,
      stdUv,
      maxAbsUv,
      annotation: {
        code: droppedPackets > 0 ? "eeg.packet_loss" : "eeg.electrode_contact_marginal",
        severity: "warning",
        channel_index: channelIndex,
        detail: droppedPackets > 0 ? `${droppedPackets} dropped packets` : "elevated impedance noise",
      },
    };
  }
  return {
    state: "good",
    quality: 1,
    stdUv,
    maxAbsUv,
    annotation: {
      code: "eeg.electrode_contact_ok",
      severity: "information",
      channel_index: channelIndex,
      detail: "electrode contact good",
    },
  };
}

/** Convert a decoded Muse EEG packet + signal-derived contact assessment into a `SignalFrameV1`. */
export function museEegToSignalFrame(
  packet: ParsedMuseEegPacket,
  options: {
    streamId: string;
    sourceId: string;
    epochId: string;
    sequence: number;
    droppedPackets?: number;
    ticksNs?: number;
  },
): SignalFrameV1 {
  const dropped = options.droppedPackets ?? 0;
  const contact = assessMuseElectrodeContact(packet.samplesUv, 0, dropped);
  const frame = buildSignalFrame({
    streamId: options.streamId,
    sourceId: options.sourceId,
    sourceKind: "neuro.ble.muse_eeg",
    manufacturer: "Interaxon",
    model: "Muse 2/S",
    epochId: options.epochId,
    sequence: options.sequence,
    numeratorHz: 256,
    denominator: 1,
    uncertaintyNs: 4_000_000,
    channels: [
      {
        index: 0,
        channel_id: packet.channel,
        measure_id: `eeg.${packet.channel}`,
        unit_ucum: "uV",
      },
    ],
    channelValues: [packet.samplesUv],
    quality:
      dropped > 0
        ? [
            contact.annotation,
            {
              code: "transport.packet_loss",
              severity: "warning",
              channel_index: 0,
              detail: `dropped ${dropped} packets (${dropped * 12} samples) before frame`,
            },
          ]
        : [contact.annotation],
    ticksNs: options.ticksNs,
  });
  return frame;
}

/** Convert a decoded Muse 24-bit PPG packet (`64 Hz`) into a canonical `SignalFrameV1`. */
export function musePpgToSignalFrame(
  packet: ParsedMusePpgPacket,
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
    sourceKind: "wearable.ble.muse_ppg",
    manufacturer: "Interaxon",
    model: "Muse 2/S",
    epochId: options.epochId,
    sequence: options.sequence,
    numeratorHz: 64,
    denominator: 1,
    uncertaintyNs: 4_000_000,
    channels: [
      {
        index: 0,
        channel_id: packet.channel,
        measure_id: `cardiac.ppg_${packet.channel}`,
        unit_ucum: "1",
      },
    ],
    channelValues: [packet.samplesRaw24],
    ticksNs: options.ticksNs,
  });
}

/** Convert a decoded Muse IMU packet (`52 Hz`) into a canonical `SignalFrameV1`. */
export function museImuToSignalFrame(
  packet: ParsedMuseImuPacket,
  options: {
    streamId: string;
    sourceId: string;
    epochId: string;
    sequence: number;
    ticksNs?: number;
  },
): SignalFrameV1 {
  const unit = packet.kind === "acc" ? "[g_0]" : "deg/s";
  return buildSignalFrame({
    streamId: options.streamId,
    sourceId: options.sourceId,
    sourceKind: `motion.ble.muse_${packet.kind}`,
    manufacturer: "Interaxon",
    model: "Muse 2/S",
    epochId: options.epochId,
    sequence: options.sequence,
    numeratorHz: 52,
    denominator: 1,
    uncertaintyNs: 4_000_000,
    channels: [
      { index: 0, channel_id: `${packet.kind}_x`, measure_id: `motion.${packet.kind}_x`, unit_ucum: unit },
      { index: 1, channel_id: `${packet.kind}_y`, measure_id: `motion.${packet.kind}_y`, unit_ucum: unit },
      { index: 2, channel_id: `${packet.kind}_z`, measure_id: `motion.${packet.kind}_z`, unit_ucum: unit },
    ],
    channelValues: [packet.axes[0], packet.axes[1], packet.axes[2]],
    ticksNs: options.ticksNs,
  });
}

async function writeMuseControl(
  control: BleCharacteristicLike,
  command: string,
): Promise<void> {
  const bytes = encodeMuseCommand(command);
  if (typeof control.writeValueWithoutResponse === "function") {
    await control.writeValueWithoutResponse(bytes);
    return;
  }
  if (typeof control.writeValue === "function") {
    await control.writeValue(bytes);
    return;
  }
  throw new Error("Muse GATT control characteristic does not support writes");
}

/**
 * Connect to a Muse 2 / Muse S headband via Chromium Web Bluetooth (`0xFE8D`), configure
 * preset `p21` (4-ch EEG + IMU) or `p50` (EEG + 64 Hz 24-bit PPG + IMU), compute
 * signal-derived electrode contact quality driving `ControlTrustGate`, and emit canonical
 * `fluctara.frame.v1` frames into both `onFrame` and an optional local WASM worklet.
 */
export async function connectMuseBleSensor(options: {
  bluetooth: NavigatorBluetoothLike;
  onFrame: (frame: SignalFrameV1) => void;
  onContactLoss?: (channel: MuseEegChannel, detail: string) => void;
  onError?: (err: Error) => void;
  onUnexpectedDisconnect?: () => void;
  workletSession?: ClosedLoopWorkletSession | null;
  preset?: MusePreset;
  includeAux?: boolean;
  includePpg?: boolean;
  includeImu?: boolean;
  streamId?: string;
  epochId?: string;
}): Promise<BrowserSensorSession> {
  const preset: MusePreset = options.preset ?? "p50";
  const streamId = options.streamId ?? "ble.muse";
  const epochId = options.epochId ?? `muse-ep-${Date.now()}`;
  const includeAux = options.includeAux ?? false;
  const includePpg = options.includePpg ?? preset === "p50";
  const includeImu = options.includeImu ?? true;

  const device = await options.bluetooth.requestDevice({
    filters: [{ services: [MUSE_SERVICE_UUID] }],
  });
  if (!device.gatt) {
    throw new Error("Selected Muse Bluetooth device does not expose a GATT server");
  }
  const server = await device.gatt.connect();

  const sourceId = device.id || "muse-ble-device";
  let seq = 0;
  let controlChar: BleCharacteristicLike | null = null;
  let disconnected = false;
  const subscriptions: Array<{
    char: BleCharacteristicLike;
    listener: (ev: Event) => void;
  }> = [];

  const handleRadioDrop = () => {
    if (!disconnected) {
      disconnected = true;
      options.onUnexpectedDisconnect?.();
    }
  };

  const cleanup = async (): Promise<void> => {
    disconnected = true;
    device.removeEventListener?.("gattserverdisconnected", handleRadioDrop);
    if (controlChar) {
      try {
        await writeMuseControl(controlChar, "h");
      } catch {
        // Headband may already have disconnected.
      }
    }
    for (const { char, listener } of subscriptions) {
      char.removeEventListener("characteristicvaluechanged", listener);
      try {
        await char.stopNotifications();
      } catch {
        // Ignore stopNotifications fault on radio teardown.
      }
    }
    subscriptions.length = 0;
    if (device.gatt?.connected !== false) {
      device.gatt?.disconnect();
    }
  };

  const emitFrame = (frame: SignalFrameV1) => {
    options.workletSession?.ingestSignalFrame(frame);
    options.onFrame(frame);
  };

  const eegChannels: MuseEegChannel[] = includeAux
    ? ["tp9", "af7", "af8", "tp10", "aux"]
    : ["tp9", "af7", "af8", "tp10"];
  const childStreamIds: string[] = eegChannels.map((ch) => `${streamId}.eeg.${ch}`);
  if (includePpg) {
    childStreamIds.push(`${streamId}.ppg1`, `${streamId}.ppg2`, `${streamId}.ppg3`);
  }
  if (includeImu) {
    childStreamIds.push(`${streamId}.acc`, `${streamId}.gyro`);
  }

  try {
    const service = await server.getPrimaryService(MUSE_SERVICE_UUID);
    controlChar = await service.getCharacteristic(MUSE_CONTROL_CHAR_UUID);

    for (const ch of eegChannels) {
      const char = await service.getCharacteristic(MUSE_EEG_CHAR_UUIDS[ch]);
      const lossTracker = new MusePacketLossTracker();
      const listener = (ev: Event) => {
        const target = ev.target as { value?: DataView | null } | null;
        const view = target?.value ?? char.value;
        if (!view) return;
        try {
          const parsed = parseMuseEegPacket(view, ch);
          const dropped = lossTracker.observe(parsed.packetIndex);
          seq += 1;
          const frame = museEegToSignalFrame(parsed, {
            streamId: `${streamId}.eeg.${ch}`,
            sourceId,
            epochId,
            sequence: seq,
            droppedPackets: dropped,
          });
          const contact = assessMuseElectrodeContact(parsed.samplesUv, 0, dropped);
          if (contact.state === "lost") {
            options.onContactLoss?.(ch, contact.annotation.detail);
          }
          emitFrame(frame);
        } catch (err) {
          options.onError?.(err instanceof Error ? err : new Error("Invalid Muse EEG packet"));
        }
      };
      char.addEventListener("characteristicvaluechanged", listener);
      subscriptions.push({ char, listener });
      await char.startNotifications();
    }

    if (includePpg) {
      const ppgChannels: MusePpgChannel[] = ["ppg1", "ppg2", "ppg3"];
      for (const ch of ppgChannels) {
        const char = await service.getCharacteristic(MUSE_PPG_CHAR_UUIDS[ch]);
        const listener = (ev: Event) => {
          const target = ev.target as { value?: DataView | null } | null;
          const view = target?.value ?? char.value;
          if (!view) return;
          try {
            const parsed = parseMusePpgPacket(view, ch);
            seq += 1;
            emitFrame(
              musePpgToSignalFrame(parsed, {
                streamId: `${streamId}.${ch}`,
                sourceId,
                epochId,
                sequence: seq,
              }),
            );
          } catch (err) {
            options.onError?.(err instanceof Error ? err : new Error("Invalid Muse PPG packet"));
          }
        };
        char.addEventListener("characteristicvaluechanged", listener);
        subscriptions.push({ char, listener });
        await char.startNotifications();
      }
    }

    if (includeImu) {
      for (const kind of ["acc", "gyro"] as const) {
        const char = await service.getCharacteristic(MUSE_IMU_CHAR_UUIDS[kind]);
        const listener = (ev: Event) => {
          const target = ev.target as { value?: DataView | null } | null;
          const view = target?.value ?? char.value;
          if (!view) return;
          try {
            const parsed = parseMuseImuPacket(view, kind);
            seq += 1;
            emitFrame(
              museImuToSignalFrame(parsed, {
                streamId: `${streamId}.${kind}`,
                sourceId,
                epochId,
                sequence: seq,
              }),
            );
          } catch (err) {
            options.onError?.(err instanceof Error ? err : new Error("Invalid Muse IMU packet"));
          }
        };
        char.addEventListener("characteristicvaluechanged", listener);
        subscriptions.push({ char, listener });
        await char.startNotifications();
      }
    }

    // Halt, select preset (p21 or p50), and start streaming ("d").
    await writeMuseControl(controlChar, "h");
    await writeMuseControl(controlChar, preset);
    await writeMuseControl(controlChar, "d");
    device.addEventListener?.("gattserverdisconnected", handleRadioDrop);
  } catch (err) {
    await cleanup();
    throw err;
  }

  return {
    pluginId: "ble.muse_2_s_eeg_ppg",
    streamId,
    childStreamIds,
    label: device.name || "Muse 2/S",
    disconnect: cleanup,
  };
}
