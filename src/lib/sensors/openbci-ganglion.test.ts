// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — OpenBCI Ganglion WebBLE 18/19-bit delta decompression tests

import { describe, expect, it } from "vitest";
import type { SignalFrameV1 } from "../sensor-bus";
import type { BleCharacteristicLike, NavigatorBluetoothLike } from "../sensor-bus";
import {
  GANGLION_BLE_RECEIVE_UUID,
  GANGLION_BLE_SEND_UUID,
  GANGLION_BLE_SERVICE_UUID,
  OPENBCI_GANGLION_ACCEL_G_PER_COUNT,
  OPENBCI_GANGLION_CHANNEL_MAP,
  OPENBCI_GANGLION_UV_PER_COUNT,
  OpenBciGanglionDecoder,
  connectOpenBciGanglionSensor,
  decodeGanglion18BitDelta,
  decodeGanglion19BitDelta,
  ganglionPacketsToSignalFrame,
  unpackMsbBitFields,
} from "./openbci-ganglion";

function encodeGanglionDeltaWord(signedDelta: number, bits: 18 | 19): number {
  const mask = bits === 18 ? 0x3ffff : 0x7ffff;
  if (signedDelta < 0) {
    // OpenBCI Ganglion firmware places negative sign bit at bit 0 (LSB = 1)
    return ((signedDelta | 1) & mask) >>> 0;
  }
  return (signedDelta & ~1 & mask) >>> 0;
}

function packMsbBitFields(words: readonly number[], bitWidth: number, totalBytes: number): Uint8Array {
  const out = new Uint8Array(totalBytes);
  let bitCursor = 0;
  for (const w of words) {
    for (let b = bitWidth - 1; b >= 0; b -= 1) {
      const bit = (w >>> b) & 1;
      const byteIdx = bitCursor >>> 3;
      const bitInByte = 7 - (bitCursor & 7);
      out[byteIdx] |= bit << bitInByte;
      bitCursor += 1;
    }
  }
  return out;
}

function buildRawPacket(counts4: readonly number[]): Uint8Array {
  const pkt = new Uint8Array(20);
  pkt[0] = 0;
  for (let ch = 0; ch < 4; ch += 1) {
    const c = counts4[ch];
    const u = c < 0 ? (c + 0x1000000) & 0xffffff : c & 0xffffff;
    pkt[1 + ch * 3] = (u >>> 16) & 0xff;
    pkt[2 + ch * 3] = (u >>> 8) & 0xff;
    pkt[3 + ch * 3] = u & 0xff;
  }
  return pkt;
}

function buildCompressed18Packet(id: number, deltas8: readonly number[], accelByte = 0): Uint8Array {
  const pkt = new Uint8Array(20);
  pkt[0] = id;
  const words = deltas8.map((d) => encodeGanglionDeltaWord(d, 18));
  pkt.set(packMsbBitFields(words, 18, 18), 1);
  pkt[19] = accelByte & 0xff;
  return pkt;
}

function buildCompressed19Packet(id: number, deltas8: readonly number[]): Uint8Array {
  const pkt = new Uint8Array(20);
  pkt[0] = id;
  const words = deltas8.map((d) => encodeGanglionDeltaWord(d, 19));
  pkt.set(packMsbBitFields(words, 19, 19), 1);
  return pkt;
}

describe("OpenBCI Ganglion 18-bit & 19-bit delta WebBLE decoder", () => {
  it("decodes exact LSB-signed 18-bit and 19-bit Ganglion delta words", () => {
    expect(decodeGanglion18BitDelta(0x000000)).toBe(0);
    expect(decodeGanglion18BitDelta(0x0003e8)).toBe(1000);
    expect(decodeGanglion18BitDelta(0x0003ffff)).toBe(-1);
    expect(decodeGanglion18BitDelta(0x0003fc17)).toBe(-1001);
    expect(decodeGanglion18BitDelta(0x00020001)).toBe(-131_071);
    // Distinguishing LSB-sign vs MSB-sign vectors:
    // 0x20000 has MSB=1, LSB=0 -> positive +131072 in Ganglion 18-bit format
    expect(decodeGanglion18BitDelta(0x00020000)).toBe(131_072);
    // 0x00001 has MSB=0, LSB=1 -> negative -262143 (0xFFFC0001) in Ganglion 18-bit format
    expect(decodeGanglion18BitDelta(0x00000001)).toBe(-262_143);

    expect(decodeGanglion19BitDelta(0x000000)).toBe(0);
    expect(decodeGanglion19BitDelta(0x0007ffff)).toBe(-1);
    expect(decodeGanglion19BitDelta(0x00040001)).toBe(-262_143);
    expect(decodeGanglion19BitDelta(0x0003fffe)).toBe(262_142);
    // 0x40000 has MSB=1, LSB=0 -> positive +262144 in Ganglion 19-bit format
    expect(decodeGanglion19BitDelta(0x00040000)).toBe(262_144);
    // 0x00001 has MSB=0, LSB=1 -> negative -524287 (0xFFF80001) in Ganglion 19-bit format
    expect(decodeGanglion19BitDelta(0x00000001)).toBe(-524_287);

    expect(() => unpackMsbBitFields(new Uint8Array(4), 0, 18, 8)).toThrow();
  });

  it("decompresses raw ID 0 baseline + 18-bit accel + 19-bit delta packets with exact µV scaling", () => {
    const decoder = new OpenBciGanglionDecoder();
    const raw = decoder.decodePacket(buildRawPacket([10_000, -10_000, 500, -500]));
    expect(raw.kind).toBe("raw_uncompressed");
    expect(raw.missingBaseline).toBe(false);
    expect(raw.eegSamplesUv[0][0]).toBeCloseTo(10_000 * OPENBCI_GANGLION_UV_PER_COUNT, 9);
    expect(raw.eegSamplesUv[0][1]).toBeCloseTo(-10_000 * OPENBCI_GANGLION_UV_PER_COUNT, 9);

    // 18-bit packet ID 1 (X accel = -10 -> -0.16g):
    // Sample 1 deltas: [+200, -301, 0, +100] -> counts [9800, -9699, 500, -600]
    // Sample 2 deltas: [-101, +400, -51, 0] -> counts [9901, -10099, 551, -600]
    const p18x = decoder.decodePacket(
      buildCompressed18Packet(1, [200, -301, 0, 100, -101, 400, -51, 0], 246), // -10 in int8
    );
    expect(p18x.kind).toBe("compressed_18bit");
    expect(p18x.accelAxisG).toEqual({ axis: "x", valueG: -10 * OPENBCI_GANGLION_ACCEL_G_PER_COUNT });
    expect(p18x.eegSamplesUv[0][0]).toBeCloseTo(9800 * OPENBCI_GANGLION_UV_PER_COUNT, 9);
    expect(p18x.eegSamplesUv[0][1]).toBeCloseTo(-9699 * OPENBCI_GANGLION_UV_PER_COUNT, 9);
    expect(p18x.eegSamplesUv[1][0]).toBeCloseTo(9901 * OPENBCI_GANGLION_UV_PER_COUNT, 9);
    expect(p18x.eegSamplesUv[1][1]).toBeCloseTo(-10099 * OPENBCI_GANGLION_UV_PER_COUNT, 9);
    expect(p18x.eegSamplesUv[1][2]).toBeCloseTo(551 * OPENBCI_GANGLION_UV_PER_COUNT, 9);

    // ID 2 -> Y accel, ID 3 -> Z accel, ID 4 -> null accel
    const p18y = decoder.decodePacket(buildCompressed18Packet(2, [0, 0, 0, 0, 0, 0, 0, 0], 20));
    expect(p18y.accelAxisG?.axis).toBe("y");
    const p18z = decoder.decodePacket(buildCompressed18Packet(3, [0, 0, 0, 0, 0, 0, 0, 0], 62));
    expect(p18z.accelAxisG?.axis).toBe("z");
    // Drop IDs 4 & 5 -> arrive at ID 6 (2 dropped packets)
    const p18drop = decoder.decodePacket(buildCompressed18Packet(6, [0, 0, 0, 0, 0, 0, 0, 0], 0));
    expect(p18drop.accelAxisG).toBeNull();
    expect(p18drop.droppedPackets).toBe(2);
    expect(decoder.droppedPacketsTotal).toBe(2);

    // 19-bit compressed packet ID 101 with large deltas (+200000 and -200001)
    const p19 = decoder.decodePacket(
      buildCompressed19Packet(101, [200_000, -200_001, 0, 0, 0, 0, 0, 0]),
    );
    expect(p19.kind).toBe("compressed_19bit");
    expect(p19.eegSamplesUv[0][0]).toBeCloseTo((9901 - 200_000) * OPENBCI_GANGLION_UV_PER_COUNT, 8);
    expect(p19.eegSamplesUv[0][1]).toBeCloseTo(
      (-10099 + 200_001) * OPENBCI_GANGLION_UV_PER_COUNT,
      8,
    );

    // Impedance & ASCII packets
    const impBytes = new Uint8Array([201, ...new TextEncoder().encode("1200Z")]);
    const imp = decoder.decodePacket(impBytes);
    expect(imp.kind).toBe("impedance");
    expect(imp.messageText).toBe("1200Z");

    const asc = decoder.decodePacket(new Uint8Array([207, ...new TextEncoder().encode("$$$")]));
    expect(asc.kind).toBe("ascii");
    expect(asc.messageText).toBe("$$$");

    // SignalFrame conversion carries drops & channels
    const frame = ganglionPacketsToSignalFrame([raw, p18x, p18drop], {
      streamId: "openbci.ganglion",
      sourceId: "ganglion-1",
      epochId: "ep-g1",
      sequence: 1,
      ticksNs: 2_000_000,
    });
    expect(frame.sampling_rate.numerator_hz).toBe(200);
    expect(frame.channels.map((c) => c.channel_id)).toEqual(
      OPENBCI_GANGLION_CHANNEL_MAP.map((s) => `eeg.${s.toLowerCase()}`),
    );
    expect(frame.channels.every((c) => !("reference" in c))).toBe(true);
    expect("tick_rate_hz" in frame.time).toBe(false);
    expect(frame.time.role).toBe("host_receive");
    expect(frame.time.origin).toBe("host_observed");
    expect(frame.sample_count).toBe(5); // 1 raw + 2 + 2
    expect(frame.missing).toEqual([]);
    expect(
      frame.quality.some((q) => q.code === "openbci.ganglion_packet_drop" && q.severity === "invalid"),
    ).toBe(true);
    expect(
      frame.quality.some((q) => q.code === "openbci.ganglion_missing_baseline" && q.severity === "warning"),
    ).toBe(true);

    // Post-gap contiguous compressed packet MUST stay degraded until an uncompressed ID 0 baseline arrives!
    const postGap18 = decoder.decodePacket(buildCompressed18Packet(7, [0, 0, 0, 0, 0, 0, 0, 0], 0));
    expect(postGap18.droppedPackets).toBe(0);
    expect(postGap18.missingBaseline).toBe(true);
    const postGapFrame = ganglionPacketsToSignalFrame([postGap18], {
      streamId: "openbci.ganglion",
      sourceId: "ganglion-1",
      epochId: "ep-g1",
      sequence: 2,
    });
    expect(postGapFrame.missing).toEqual([]);
    expect(
      postGapFrame.quality.some(
        (q) => q.code === "openbci.ganglion_missing_baseline" && q.severity === "warning",
      ),
    ).toBe(true);

    // Uncompressed ID 0 packet restores baseline cleanly for subsequent compressed packets.
    const restoredRaw = decoder.decodePacket(buildRawPacket([100, 200, 300, 400]));
    expect(restoredRaw.missingBaseline).toBe(false);
    const restored19 = decoder.decodePacket(buildCompressed19Packet(102, [10, 0, 0, 0, 0, 0, 0, 0]));
    expect(restored19.missingBaseline).toBe(false);

    // Missing baseline warning & validation guards
    decoder.reset();
    const noBase = decoder.decodePacket(buildCompressed19Packet(101, [0, 0, 0, 0, 0, 0, 0, 0]));
    expect(noBase.missingBaseline).toBe(true);
    const noBaseFrame = ganglionPacketsToSignalFrame([noBase], {
      streamId: "openbci.ganglion",
      sourceId: "ganglion-1",
      epochId: "ep-g2",
      sequence: 2,
    });
    expect(noBaseFrame.quality.some((q) => q.code === "openbci.ganglion_missing_baseline")).toBe(
      true,
    );

    expect(() => decoder.decodePacket(new Uint8Array(0))).toThrow();
    expect(() => decoder.decodePacket(new Uint8Array([0, 1, 2]))).toThrow();
    expect(() => decoder.decodePacket(new Uint8Array([1, 2, 3]))).toThrow();
    expect(() => decoder.decodePacket(new Uint8Array([101, 2, 3]))).toThrow();
    expect(() => decoder.decodePacket(new Uint8Array([250]))).toThrow();
    expect(() =>
      ganglionPacketsToSignalFrame([imp], {
        streamId: "openbci.ganglion",
        sourceId: "g",
        epochId: "e",
        sequence: 1,
      }),
    ).toThrow();
  });

  it("connects via WebBluetooth 0xFE84, enables accel/stream, emits frames, and stops cleanly", async () => {
    const writes: number[] = [];
    let notifyCb: ((ev: Event) => void) | null = null;
    let disconnected = false;
    const receiveChar: BleCharacteristicLike = {
      async startNotifications() {
        return receiveChar;
      },
      async stopNotifications() {
        return receiveChar;
      },
      addEventListener(_type, cb) {
        notifyCb = cb;
      },
      removeEventListener() {
        notifyCb = null;
      },
      value: null,
    };
    const sendChar: BleCharacteristicLike = {
      async startNotifications() {
        return sendChar;
      },
      async stopNotifications() {
        return sendChar;
      },
      addEventListener() {},
      removeEventListener() {},
      async writeValue(val: BufferSource) {
        const bytes =
          val instanceof ArrayBuffer
            ? new Uint8Array(val)
            : new Uint8Array(val.buffer, val.byteOffset, val.byteLength);
        writes.push(bytes[0]);
      },
    };
    const bluetooth: NavigatorBluetoothLike = {
      async requestDevice(opts) {
        expect(opts.filters[0].services).toEqual([GANGLION_BLE_SERVICE_UUID]);
        return {
          id: "ganglion-dev",
          name: "Ganglion-1234",
          gatt: {
            connected: true,
            async connect() {
              return {
                async getPrimaryService() {
                  return {
                    async getCharacteristic(uuid) {
                      if (uuid === GANGLION_BLE_RECEIVE_UUID) return receiveChar;
                      if (uuid === GANGLION_BLE_SEND_UUID) return sendChar;
                      throw new Error(`unexpected char ${String(uuid)}`);
                    },
                  };
                },
              };
            },
            disconnect() {
              disconnected = true;
            },
          },
        };
      },
    };

    const frames: SignalFrameV1[] = [];
    const errors: string[] = [];
    const session = await connectOpenBciGanglionSensor({
      bluetooth,
      enableAccelerometer: true,
      frameBatchPackets: 2,
      onFrame: (frame) => frames.push(frame),
      onError: (err) => errors.push(err.message),
    });

    const p0 = buildRawPacket([1000, 2000, 3000, 4000]);
    const p1 = buildCompressed18Packet(1, [10, -11, 20, -21, 0, 0, 0, 0], 10);
    const bad = new Uint8Array([255]);
    const emit = (bytes: Uint8Array) => {
      receiveChar.value = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
      notifyCb?.(new Event("characteristicvaluechanged"));
    };
    emit(p0);
    emit(p1);
    emit(bad);

    await session.disconnect();
    expect(frames).toHaveLength(1);
    expect(frames[0].sample_count).toBe(3);
    expect(errors).toHaveLength(1);
    expect(writes).toEqual([0x6e, 0x62, 0x73]); // 'n', 'b', 's'
    expect(disconnected).toBe(true);
  });
});
