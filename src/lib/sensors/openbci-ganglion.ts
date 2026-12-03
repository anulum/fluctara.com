// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Browser Chromium WebBluetooth OpenBCI Ganglion (200 Hz 18/19-bit delta) driver

import {
  buildSignalFrame,
  type BrowserSensorSession,
  type NavigatorBluetoothLike,
  type SignalChannelDescriptor,
  type SignalFrameV1,
  type SignalMissingSpan,
  type SignalQualityAnnotation,
} from "../sensor-bus";
import { decodeSigned24BitBe } from "./openbci-cyton";

/** OpenBCI Ganglion Simblee BLE primary GATT service UUID (0xFE84). */
export const GANGLION_BLE_SERVICE_UUID = "0000fe84-0000-1000-8000-00805f9b34fb";

/** OpenBCI Ganglion BLE receive (notify) GATT characteristic UUID. */
export const GANGLION_BLE_RECEIVE_UUID = "2d30c082-f39f-4ce6-923f-3484ea480596";

/** OpenBCI Ganglion BLE send (write) GATT characteristic UUID. */
export const GANGLION_BLE_SEND_UUID = "2d30c083-f39f-4ce6-923f-3484ea480596";

/** OpenBCI Ganglion BLE disconnect GATT characteristic UUID. */
export const GANGLION_BLE_DISCONNECT_UUID = "2d30c084-f39f-4ce6-923f-3484ea480596";

/** OpenBCI Ganglion MCP3912 scale factor in µV/count: 1.2 / (8388607 * 1.5 * 51) * 1e6. */
export const OPENBCI_GANGLION_UV_PER_COUNT = (1.2 / (8_388_607 * 1.5 * 51)) * 1e6;

/** OpenBCI Ganglion LIS2DH accelerometer scale factor in g per signed 8-bit count. */
export const OPENBCI_GANGLION_ACCEL_G_PER_COUNT = 0.016;

/** Nominal OpenBCI Ganglion EEG sampling rate in hertz. */
export const OPENBCI_GANGLION_SAMPLE_RATE_HZ = 200;

/** Default 10-20 electrode channel labels for 4-channel OpenBCI Ganglion. */
export const OPENBCI_GANGLION_CHANNEL_MAP = ["Fp1", "Fp2", "O1", "O2"] as const;

/** ASCII command byte (`'b'`) starting EEG streaming on OpenBCI Ganglion firmware. */
export const GANGLION_CMD_START = new Uint8Array([0x62]);

/** ASCII command byte (`'s'`) stopping EEG streaming on OpenBCI Ganglion firmware. */
export const GANGLION_CMD_STOP = new Uint8Array([0x73]);

/** ASCII command byte (`'n'`) enabling accelerometer streaming on OpenBCI Ganglion firmware. */
export const GANGLION_CMD_ACCEL_START = new Uint8Array([0x6e]);

/** ASCII command byte (`'N'`) disabling accelerometer streaming on OpenBCI Ganglion firmware. */
export const GANGLION_CMD_ACCEL_STOP = new Uint8Array([0x4e]);

/**
 * Unpack `count` MSB-first unsigned bit-fields of width `bitWidth` from `bytes` starting at `byteOffset`.
 */
export function unpackMsbBitFields(
  bytes: Uint8Array,
  byteOffset: number,
  bitWidth: number,
  count: number,
): number[] {
  const totalBits = bitWidth * count;
  if (byteOffset < 0 || byteOffset + Math.ceil(totalBits / 8) > bytes.byteLength) {
    throw new Error("Insufficient bytes for Ganglion bit-field unpacking");
  }
  const out: number[] = new Array(count);
  let bitCursor = byteOffset * 8;
  for (let i = 0; i < count; i += 1) {
    let val = 0;
    for (let b = 0; b < bitWidth; b += 1) {
      const byteIdx = bitCursor >>> 3;
      const bitInByte = 7 - (bitCursor & 7);
      val = (val << 1) | ((bytes[byteIdx] >>> bitInByte) & 1);
      bitCursor += 1;
    }
    out[i] = val >>> 0;
  }
  return out;
}

/**
 * Decode an OpenBCI Ganglion 18-bit compressed delta into a signed 32-bit integer.
 * Per OpenBCI Ganglion firmware, bit 0 (LSB) carries the sign flag (1 = negative, 0 = positive).
 */
export function decodeGanglion18BitDelta(raw18: number): number {
  const masked = raw18 & 0x0003ffff;
  if ((masked & 0x00000001) !== 0) {
    return (masked | 0xfffc0000) | 0;
  }
  return masked;
}

/**
 * Decode an OpenBCI Ganglion 19-bit compressed delta into a signed 32-bit integer.
 * Per OpenBCI Ganglion firmware, bit 0 (LSB) carries the sign flag (1 = negative, 0 = positive).
 */
export function decodeGanglion19BitDelta(raw19: number): number {
  const masked = raw19 & 0x0007ffff;
  if ((masked & 0x00000001) !== 0) {
    return (masked | 0xfff80000) | 0;
  }
  return masked;
}

/** Decoded result of one 20-byte OpenBCI Ganglion BLE notification packet. */
export interface GanglionDecodedPacket {
  /** Leading Ganglion packet type/sequence byte (0..207). */
  packetId: number;
  /** Packet classification. */
  kind: "raw_uncompressed" | "compressed_18bit" | "compressed_19bit" | "impedance" | "ascii";
  /** Decoded EEG samples in microvolts (0, 1, or 2 samples of 4 channels each). */
  eegSamplesUv: number[][];
  /** Optional single-axis accelerometer reading decoded from byte 19 in 18-bit mode. */
  accelAxisG: {
    /** Axis this packet carries; the three axes arrive in turn. */
    axis: "x" | "y" | "z";
    /** Acceleration on that axis in standard gravities. */
    valueG: number;
  } | null;
  /** Optional ASCII impedance or status fragment for packet IDs 201..207. */
  messageText: string | null;
  /** Number of dropped Ganglion BLE packets inferred from modulo-100 sequence gap. */
  droppedPackets: number;
  /** Whether delta decompression ran before an uncompressed ID 0 baseline was observed. */
  missingBaseline: boolean;
}

/**
 * Stateful OpenBCI Ganglion BLE packet decoder supporting uncompressed raw (ID 0),
 * 18-bit compressed + accel (IDs 1..100), 19-bit compressed (IDs 101..200),
 * and impedance/ASCII packets (IDs 201..207).
 */
export class OpenBciGanglionDecoder {
  private lastCounts: [number, number, number, number] = [0, 0, 0, 0];
  private hasBaseline = false;
  private lastCompressedId: number | null = null;
  private totalDropped = 0;

  /** Total cumulative dropped BLE packets detected since instantiation or reset. */
  get droppedPacketsTotal(): number {
    return this.totalDropped;
  }

  /** Reset baseline counts and packet sequence state. */
  reset(): void {
    this.lastCounts = [0, 0, 0, 0];
    this.hasBaseline = false;
    this.lastCompressedId = null;
    this.totalDropped = 0;
  }

  /** Decode one Ganglion BLE notification payload (up to 20 bytes). */
  decodePacket(packet: Uint8Array): GanglionDecodedPacket {
    if (packet.byteLength < 1) {
      throw new Error("Ganglion BLE packet cannot be empty");
    }
    const packetId = packet[0];

    // Packet ID 0: raw uncompressed 4x 24-bit big-endian baseline
    if (packetId === 0) {
      if (packet.byteLength < 13) {
        throw new Error("Ganglion raw packet (ID 0) requires at least 13 bytes");
      }
      const sampleUv: number[] = new Array(4);
      for (let ch = 0; ch < 4; ch += 1) {
        const count = decodeSigned24BitBe(packet, 1 + ch * 3);
        this.lastCounts[ch] = count;
        sampleUv[ch] = count * OPENBCI_GANGLION_UV_PER_COUNT;
      }
      this.hasBaseline = true;
      this.lastCompressedId = null;
      return {
        packetId,
        kind: "raw_uncompressed",
        eegSamplesUv: [sampleUv],
        accelAxisG: null,
        messageText: null,
        droppedPackets: 0,
        missingBaseline: false,
      };
    }

    // Packet IDs 1..100: 18-bit compressed (8 deltas in bytes 1..18) + byte 19 accel
    if (packetId >= 1 && packetId <= 100) {
      if (packet.byteLength < 20) {
        throw new Error("Ganglion 18-bit compressed packet requires 20 bytes");
      }
      const dropped = this.computeCompressedDrops(packetId, 1, 100);
      const rawFields = unpackMsbBitFields(packet, 1, 18, 8);
      const sample1: number[] = new Array(4);
      const sample2: number[] = new Array(4);
      for (let ch = 0; ch < 4; ch += 1) {
        this.lastCounts[ch] -= decodeGanglion18BitDelta(rawFields[ch]);
        sample1[ch] = this.lastCounts[ch] * OPENBCI_GANGLION_UV_PER_COUNT;
      }
      for (let ch = 0; ch < 4; ch += 1) {
        this.lastCounts[ch] -= decodeGanglion18BitDelta(rawFields[4 + ch]);
        sample2[ch] = this.lastCounts[ch] * OPENBCI_GANGLION_UV_PER_COUNT;
      }
      const rawAccel = packet[19];
      const signedAccel = rawAccel >= 128 ? rawAccel - 256 : rawAccel;
      const mod10 = packetId % 10;
      const accelAxisG =
        mod10 === 1
          ? { axis: "x" as const, valueG: signedAccel * OPENBCI_GANGLION_ACCEL_G_PER_COUNT }
          : mod10 === 2
            ? { axis: "y" as const, valueG: signedAccel * OPENBCI_GANGLION_ACCEL_G_PER_COUNT }
            : mod10 === 3
              ? { axis: "z" as const, valueG: signedAccel * OPENBCI_GANGLION_ACCEL_G_PER_COUNT }
              : null;

      return {
        packetId,
        kind: "compressed_18bit",
        eegSamplesUv: [sample1, sample2],
        accelAxisG,
        messageText: null,
        droppedPackets: dropped,
        missingBaseline: !this.hasBaseline,
      };
    }

    // Packet IDs 101..200: 19-bit compressed (8 deltas in bytes 1..19)
    if (packetId >= 101 && packetId <= 200) {
      if (packet.byteLength < 20) {
        throw new Error("Ganglion 19-bit compressed packet requires 20 bytes");
      }
      const dropped = this.computeCompressedDrops(packetId, 101, 200);
      const rawFields = unpackMsbBitFields(packet, 1, 19, 8);
      const sample1: number[] = new Array(4);
      const sample2: number[] = new Array(4);
      for (let ch = 0; ch < 4; ch += 1) {
        this.lastCounts[ch] -= decodeGanglion19BitDelta(rawFields[ch]);
        sample1[ch] = this.lastCounts[ch] * OPENBCI_GANGLION_UV_PER_COUNT;
      }
      for (let ch = 0; ch < 4; ch += 1) {
        this.lastCounts[ch] -= decodeGanglion19BitDelta(rawFields[4 + ch]);
        sample2[ch] = this.lastCounts[ch] * OPENBCI_GANGLION_UV_PER_COUNT;
      }
      return {
        packetId,
        kind: "compressed_19bit",
        eegSamplesUv: [sample1, sample2],
        accelAxisG: null,
        messageText: null,
        droppedPackets: dropped,
        missingBaseline: !this.hasBaseline,
      };
    }

    // Packet IDs 201..205: impedance; 206..207: multi-packet ASCII status
    if (packetId >= 201 && packetId <= 207) {
      const text = new TextDecoder().decode(packet.subarray(1)).replace(/\0+$/g, "");
      return {
        packetId,
        kind: packetId <= 205 ? "impedance" : "ascii",
        eegSamplesUv: [],
        accelAxisG: null,
        messageText: text,
        droppedPackets: 0,
        missingBaseline: !this.hasBaseline,
      };
    }

    throw new Error(`Unsupported OpenBCI Ganglion packet ID ${packetId}`);
  }

  private computeCompressedDrops(packetId: number, rangeMin: number, rangeMax: number): number {
    let dropped = 0;
    if (
      this.lastCompressedId !== null &&
      this.lastCompressedId >= rangeMin &&
      this.lastCompressedId <= rangeMax
    ) {
      const span = rangeMax - rangeMin + 1;
      const expected = rangeMin + ((this.lastCompressedId - rangeMin + 1) % span);
      if (packetId !== expected) {
        dropped = (packetId - expected + span) % span;
        this.totalDropped += dropped;
        // Any lost compressed delta packet offsets all subsequent delta reconstructions
        // until an uncompressed absolute baseline packet (ID 0) arrives.
        this.hasBaseline = false;
      }
    }
    this.lastCompressedId = packetId;
    return dropped;
  }
}

/** Build a canonical 200 Hz 4-channel fluctara.frame.v1 SignalFrame from decoded Ganglion packets. */
export function ganglionPacketsToSignalFrame(
  packets: readonly GanglionDecodedPacket[],
  options: {
    streamId: string;
    sourceId: string;
    epochId: string;
    sequence: number;
    ticksNs?: number;
  },
): SignalFrameV1 {
  const sampleRows: number[][] = [];
  const missing: SignalMissingSpan[] = [];
  let droppedPackets = 0;
  let missingBaseline = false;

  for (const pkt of packets) {
    if (pkt.droppedPackets > 0) {
      droppedPackets += pkt.droppedPackets;
    }
    if (pkt.missingBaseline) {
      missingBaseline = true;
    }
    for (const row of pkt.eegSamplesUv) {
      sampleRows.push(row);
    }
  }
  if (sampleRows.length === 0) {
    throw new Error("Cannot build Ganglion SignalFrame with zero EEG samples");
  }

  const channels: SignalChannelDescriptor[] = OPENBCI_GANGLION_CHANNEL_MAP.map((site, index) => ({
    index,
    channel_id: `eeg.${site.toLowerCase()}`,
    measure_id: "eeg.cortical",
    unit_ucum: "uV",
  }));
  const channelValues: number[][] = [0, 1, 2, 3].map((ch) => sampleRows.map((row) => row[ch]));

  const quality: SignalQualityAnnotation[] = [];
  if (droppedPackets > 0) {
    quality.push({
      code: "openbci.ganglion_packet_drop",
      severity: droppedPackets >= 2 ? "invalid" : "warning",
      channel_index: null,
      detail: `Dropped ${droppedPackets} Ganglion BLE packet(s)`,
    });
  }
  if (missingBaseline) {
    quality.push({
      code: "openbci.ganglion_missing_baseline",
      severity: "warning",
      channel_index: null,
      detail: "Delta packets arrived prior to raw uncompressed baseline (packet ID 0)",
    });
  }

  return buildSignalFrame({
    streamId: options.streamId,
    sourceId: options.sourceId,
    sourceKind: "neuro.web_bluetooth.openbci_ganglion",
    manufacturer: "OpenBCI",
    model: "Ganglion 4-ch",
    epochId: options.epochId,
    sequence: options.sequence,
    numeratorHz: OPENBCI_GANGLION_SAMPLE_RATE_HZ,
    denominator: 1,
    uncertaintyNs: 8_000_000,
    channels,
    channelValues,
    quality,
    missing,
    ticksNs: options.ticksNs,
  });
}

/**
 * Connect to an OpenBCI Ganglion 4-channel EEG headset via Chromium Web Bluetooth (0xFE84),
 * decompressing 18-bit/19-bit delta notifications into canonical fluctara.frame.v1 SignalFrames.
 */
export async function connectOpenBciGanglionSensor(options: {
  bluetooth: NavigatorBluetoothLike;
  onFrame: (frame: SignalFrameV1, packets: GanglionDecodedPacket[]) => void;
  onError?: (err: Error) => void;
  enableAccelerometer?: boolean;
  frameBatchPackets?: number;
  streamId?: string;
  epochId?: string;
}): Promise<BrowserSensorSession> {
  const streamId = options.streamId ?? "openbci.ganglion";
  const epochId = options.epochId ?? `ganglion-ep-${Date.now()}`;
  const batchTarget = options.frameBatchPackets ?? 8;

  const device = await options.bluetooth.requestDevice({
    filters: [{ services: [GANGLION_BLE_SERVICE_UUID] }],
  });
  if (!device.gatt) {
    throw new Error("Selected Ganglion Bluetooth device does not expose a GATT server");
  }
  const server = await device.gatt.connect();
  const service = await server.getPrimaryService(GANGLION_BLE_SERVICE_UUID);
  const receiveChar = await service.getCharacteristic(GANGLION_BLE_RECEIVE_UUID);
  const sendChar = await service.getCharacteristic(GANGLION_BLE_SEND_UUID);

  const decoder = new OpenBciGanglionDecoder();
  const pending: GanglionDecodedPacket[] = [];
  const sourceId = device.id || "openbci-ganglion-ble";
  let seq = 0;

  const listener = (ev: Event) => {
    const target = ev.target as { value?: DataView | null } | null;
    const view = target?.value ?? receiveChar.value;
    if (!view || view.byteLength === 0) return;
    try {
      const bytes = new Uint8Array(view.buffer, view.byteOffset, view.byteLength);
      const parsed = decoder.decodePacket(bytes);
      if (parsed.eegSamplesUv.length === 0) return;
      pending.push(parsed);
      if (pending.length >= batchTarget) {
        const batch = pending.splice(0, batchTarget);
        seq += 1;
        const frame = ganglionPacketsToSignalFrame(batch, {
          streamId,
          sourceId,
          epochId,
          sequence: seq,
        });
        options.onFrame(frame, batch);
      }
    } catch (err) {
      options.onError?.(
        err instanceof Error ? err : new Error("Failed to decode Ganglion BLE packet"),
      );
    }
  };

  receiveChar.addEventListener("characteristicvaluechanged", listener);
  await receiveChar.startNotifications();
  if (sendChar.writeValue) {
    if (options.enableAccelerometer) {
      await sendChar.writeValue(GANGLION_CMD_ACCEL_START);
    }
    await sendChar.writeValue(GANGLION_CMD_START);
  }

  return {
    pluginId: "ble.openbci_ganglion",
    streamId,
    label: device.name || "OpenBCI Ganglion (WebBLE)",
    async disconnect(): Promise<void> {
      receiveChar.removeEventListener("characteristicvaluechanged", listener);
      try {
        if (sendChar.writeValue) {
          await sendChar.writeValue(GANGLION_CMD_STOP);
        }
      } catch {
        // Ignore write errors during radio drop.
      }
      try {
        await receiveChar.stopNotifications();
      } catch {
        // Ignore stop errors if already disconnected.
      }
      if (device.gatt?.connected !== false) {
        device.gatt?.disconnect();
      }
    },
  };
}
