// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — OpenBCI Cyton/Daisy 33-byte binary decoder tests

import { describe, expect, it, vi } from "vitest";
import type { SignalFrameV1 } from "../sensor-bus";
import type { NavigatorSerialLike, SerialPortLike } from "../sensor-bus";
import {
  ADS1299_DEFAULT_GAIN,
  ADS1299_VREF_VOLTS,
  OPENBCI_ACCEL_G_PER_COUNT,
  OPENBCI_CYTON_CHANNEL_MAP,
  OPENBCI_CYTON_UV_PER_COUNT,
  OPENBCI_DAISY_CHANNEL_MAP,
  OPENBCI_PACKET_BYTES,
  OPENBCI_START_BYTE,
  OPENBCI_STOP_STANDARD_ACCEL,
  OPENBCI_STOP_STANDARD_RAW_AUX,
  OPENBCI_STOP_TIME_SYNCED_ACCEL,
  OPENBCI_STOP_TIME_SYNCED_RAW_AUX,
  OPENBCI_STOP_TIME_SYNCED_SET_ACCEL,
  OPENBCI_STOP_TIME_SYNCED_SET_RAW_AUX,
  OPENBCI_STOP_USER_DEFINED,
  OpenBciCytonParser,
  computeAds1299UvPerCount,
  connectOpenBciCytonSensor,
  decodeSigned24BitBe,
  isValidOpenBciStopByte,
  openBciSamplesToSignalFrame,
  parseOpenBciAux,
} from "./openbci-cyton";

function buildCytonPacket(
  sampleNum: number,
  counts8: readonly number[],
  stopByte = OPENBCI_STOP_STANDARD_ACCEL,
  aux6: readonly number[] = [0, 0, 0, 0, 0, 0],
): Uint8Array {
  const pkt = new Uint8Array(OPENBCI_PACKET_BYTES);
  pkt[0] = OPENBCI_START_BYTE;
  pkt[1] = sampleNum & 0xff;
  for (let ch = 0; ch < 8; ch += 1) {
    const c = counts8[ch] ?? 0;
    const u = c < 0 ? (c + 0x1000000) & 0xffffff : c & 0xffffff;
    pkt[2 + ch * 3] = (u >>> 16) & 0xff;
    pkt[3 + ch * 3] = (u >>> 8) & 0xff;
    pkt[4 + ch * 3] = u & 0xff;
  }
  for (let i = 0; i < 6; i += 1) {
    pkt[26 + i] = aux6[i] ?? 0;
  }
  pkt[32] = stopByte;
  return pkt;
}

describe("OpenBCI Cyton & Daisy 33-byte binary protocol", () => {
  it("decodes exact 24-bit big-endian two's-complement rails and ADS1299 scale", () => {
    expect(decodeSigned24BitBe(new Uint8Array([0x80, 0x00, 0x00]), 0)).toBe(-8_388_608);
    expect(decodeSigned24BitBe(new Uint8Array([0x7f, 0xff, 0xff]), 0)).toBe(8_388_607);
    expect(decodeSigned24BitBe(new Uint8Array([0xff, 0xff, 0xff]), 0)).toBe(-1);
    expect(decodeSigned24BitBe(new Uint8Array([0x00, 0x00, 0x00]), 0)).toBe(0);
    expect(() => decodeSigned24BitBe(new Uint8Array([0x00, 0x01]), 0)).toThrow();

    const expectedScale = (ADS1299_VREF_VOLTS / ADS1299_DEFAULT_GAIN / 8_388_607) * 1e6;
    expect(OPENBCI_CYTON_UV_PER_COUNT).toBeCloseTo(expectedScale, 12);
    expect(computeAds1299UvPerCount(12, 4.5)).toBeCloseTo(expectedScale * 2, 12);
    expect(() => computeAds1299UvPerCount(0, 4.5)).toThrow();
  });

  it("decodes all 7 stop-byte aux modes (0xC0..0xC6) including 32-bit BE board timestamps", () => {
    expect(isValidOpenBciStopByte(0xc0)).toBe(true);
    expect(isValidOpenBciStopByte(0xc6)).toBe(true);
    expect(isValidOpenBciStopByte(0xc7)).toBe(false);
    expect(isValidOpenBciStopByte(0xbf)).toBe(false);

    // 0xC0 standard accel: +1600, -1600, +8000 -> +0.2g, -0.2g, +1.0g
    const accelAux = parseOpenBciAux(
      OPENBCI_STOP_STANDARD_ACCEL,
      new Uint8Array([0x06, 0x40, 0xf9, 0xc0, 0x1f, 0x40]),
    );
    expect(accelAux.mode).toBe("standard_accel");
    expect(accelAux.accelG?.[0]).toBeCloseTo(1600 * OPENBCI_ACCEL_G_PER_COUNT, 9);
    expect(accelAux.accelG?.[1]).toBeCloseTo(-1600 * OPENBCI_ACCEL_G_PER_COUNT, 9);
    expect(accelAux.accelG?.[2]).toBeCloseTo(8000 * OPENBCI_ACCEL_G_PER_COUNT, 9);

    // Zero accel bytes -> null accelG
    const zeroAccel = parseOpenBciAux(OPENBCI_STOP_STANDARD_ACCEL, new Uint8Array(6));
    expect(zeroAccel.accelG).toBeNull();

    expect(parseOpenBciAux(OPENBCI_STOP_STANDARD_RAW_AUX, new Uint8Array(6)).mode).toBe(
      "standard_raw_aux",
    );
    expect(parseOpenBciAux(OPENBCI_STOP_USER_DEFINED, new Uint8Array(6)).mode).toBe("user_defined");

    // 0xC3..0xC6 time-synced board ms timestamp = 0x01020304 = 16909060 ms
    const tsAux = new Uint8Array([0xaa, 0xbb, 0x01, 0x02, 0x03, 0x04]);
    for (const [stop, mode] of [
      [OPENBCI_STOP_TIME_SYNCED_SET_ACCEL, "time_synced_set_accel"],
      [OPENBCI_STOP_TIME_SYNCED_ACCEL, "time_synced_accel"],
      [OPENBCI_STOP_TIME_SYNCED_SET_RAW_AUX, "time_synced_set_raw_aux"],
      [OPENBCI_STOP_TIME_SYNCED_RAW_AUX, "time_synced_raw_aux"],
    ] as const) {
      const parsed = parseOpenBciAux(stop, tsAux);
      expect(parsed.mode).toBe(mode);
      expect(parsed.boardTimestampMs).toBe(0x01020304);
    }

    expect(() => parseOpenBciAux(OPENBCI_STOP_STANDARD_ACCEL, new Uint8Array(5))).toThrow();
    expect(() => parseOpenBciAux(0xff, new Uint8Array(6))).toThrow();
  });

  it("reassembles 1-byte fragmented streams, resyncs across garbage, and tracks modulo-256 drops", () => {
    const parser = new OpenBciCytonParser();
    const p1 = buildCytonPacket(254, [1000, -1000, 8_388_607, -8_388_608, -1, 0, 500, -500]);
    const p2 = buildCytonPacket(2, [2000, -2000, 10, -10, 0, 0, 0, 0]); // skipped 255, 0, 1 -> 3 drops!
    // Prepend 3 garbage bytes + a false 0xA0 header with bad stop byte 0xFF
    const falseFrame = new Uint8Array(OPENBCI_PACKET_BYTES);
    falseFrame[0] = OPENBCI_START_BYTE;
    falseFrame[32] = 0xff;
    const wire = new Uint8Array(3 + 1 + p1.byteLength + p2.byteLength);
    wire.set([0x11, 0x22, 0x33], 0);
    wire[3] = 0xa0; // decoy start byte followed immediately by real p1 -> bad stop byte at offset 3+32
    // Actually use clean decoy bytes [0x11, 0x22, 0x33, 0x44] then p1 then p2:
    const wireClean = new Uint8Array(4 + p1.byteLength + p2.byteLength);
    wireClean.set([0x11, 0x22, 0xa0, 0x99], 0);
    wireClean.set(p1, 4);
    wireClean.set(p2, 4 + p1.byteLength);

    const out = [];
    for (let i = 0; i < wireClean.byteLength; i += 1) {
      out.push(...parser.push(wireClean.subarray(i, i + 1)));
    }
    expect(out).toHaveLength(2);
    expect(out[0].sampleNumber).toBe(254);
    expect(out[0].resyncBytesSkipped).toBe(4);
    expect(out[0].eegMicrovolts[0]).toBeCloseTo(1000 * OPENBCI_CYTON_UV_PER_COUNT, 9);
    expect(out[0].eegMicrovolts[3]).toBeCloseTo(-8_388_608 * OPENBCI_CYTON_UV_PER_COUNT, 6);
    expect(out[0].eegMicrovolts[4]).toBeCloseTo(-1 * OPENBCI_CYTON_UV_PER_COUNT, 9);

    expect(out[1].sampleNumber).toBe(2);
    expect(out[1].droppedPackets).toBe(3);
    expect(parser.droppedPacketsTotal).toBe(3);
    expect(parser.resyncBytesTotal).toBe(4);

    const frame = openBciSamplesToSignalFrame(out, {
      daisyMode: false,
      streamId: "openbci.cyton",
      sourceId: "cyton-test",
      epochId: "ep-1",
      sequence: 1,
      transportKind: "web_serial",
      ticksNs: 1_000_000,
    });
    expect(frame.sampling_rate.numerator_hz).toBe(250);
    expect(frame.channels.map((c) => c.channel_id)).toEqual(
      OPENBCI_CYTON_CHANNEL_MAP.map((s) => `eeg.${s.toLowerCase()}`),
    );
    expect(frame.channels.every((c) => !("reference" in c))).toBe(true);
    expect("tick_rate_hz" in frame.time).toBe(false);
    expect(frame.time.role).toBe("host_receive");
    expect(frame.time.origin).toBe("host_observed");
    expect(frame.missing).toEqual([]);
    expect(frame.quality.some((q) => q.code === "openbci.packet_drop" && q.severity === "invalid")).toBe(
      true,
    );
    expect(frame.quality.some((q) => q.code === "openbci.framing_resync")).toBe(true);

    parser.reset();
    expect(parser.droppedPacketsTotal).toBe(0);
    expect(parser.resyncBytesTotal).toBe(0);
    expect(() =>
      openBciSamplesToSignalFrame([], {
        daisyMode: false,
        streamId: "openbci.cyton",
        sourceId: "cyton-test",
        epochId: "ep-1",
        sequence: 1,
        transportKind: "web_serial",
      }),
    ).toThrow();
  });

  it("pairs and averages Cyton+Daisy 16-channel odd/even packets at 125 Hz and recovers after drops", () => {
    const parser = new OpenBciCytonParser({ daisyMode: true });
    // Packet 1 (odd = Cyton ch 1..8), Packet 2 (even = Daisy ch 9..16) -> first pair unaveraged
    const odd1 = buildCytonPacket(1, [100, 100, 100, 100, 100, 100, 100, 100]);
    const even2 = buildCytonPacket(2, [200, 200, 200, 200, 200, 200, 200, 200]);
    // Packet 3 (odd = Cyton 300), Packet 4 (even = Daisy 400) -> averaged: (100+300)/2 = 200, (200+400)/2 = 300
    const odd3 = buildCytonPacket(3, [300, 300, 300, 300, 300, 300, 300, 300]);
    const even4 = buildCytonPacket(4, [400, 400, 400, 400, 400, 400, 400, 400]);
    // Drop packet 5 -> arrive at even 6 (discarded partial), then odd 7 + even 8 (fresh unaveraged pair!)
    const even6 = buildCytonPacket(6, [600, 600, 600, 600, 600, 600, 600, 600]);
    const odd7 = buildCytonPacket(7, [700, 700, 700, 700, 700, 700, 700, 700]);
    const even8 = buildCytonPacket(8, [800, 800, 800, 800, 800, 800, 800, 800]);
    // Drop packet 9 & 10 -> arrive at odd 11 + even 12
    const odd11 = buildCytonPacket(11, [1100, 1100, 1100, 1100, 1100, 1100, 1100, 1100]);
    const even12 = buildCytonPacket(12, [1200, 1200, 1200, 1200, 1200, 1200, 1200, 1200]);

    const stream = new Uint8Array(OPENBCI_PACKET_BYTES * 9);
    [odd1, even2, odd3, even4, even6, odd7, even8, odd11, even12].forEach((p, idx) =>
      stream.set(p, idx * OPENBCI_PACKET_BYTES),
    );
    const out = parser.push(stream);
    expect(out).toHaveLength(4);
    expect(out[0].eegMicrovolts).toHaveLength(16);
    expect(out[0].eegMicrovolts[0]).toBeCloseTo(100 * OPENBCI_CYTON_UV_PER_COUNT, 9);
    expect(out[0].eegMicrovolts[8]).toBeCloseTo(200 * OPENBCI_CYTON_UV_PER_COUNT, 9);
    // Averaged second sample
    expect(out[1].eegMicrovolts[0]).toBeCloseTo(200 * OPENBCI_CYTON_UV_PER_COUNT, 9);
    expect(out[1].eegMicrovolts[8]).toBeCloseTo(300 * OPENBCI_CYTON_UV_PER_COUNT, 9);
    // Recovered after drop at packet 6 (unaveraged 700/800)
    expect(out[2].eegMicrovolts[0]).toBeCloseTo(700 * OPENBCI_CYTON_UV_PER_COUNT, 9);
    expect(out[2].eegMicrovolts[8]).toBeCloseTo(800 * OPENBCI_CYTON_UV_PER_COUNT, 9);
    // Recovered after drop arriving on odd 11 -> carries droppedPackets = 2
    expect(out[3].droppedPackets).toBe(2);
    expect(out[3].eegMicrovolts[0]).toBeCloseTo(1100 * OPENBCI_CYTON_UV_PER_COUNT, 9);

    const frame = openBciSamplesToSignalFrame(out, {
      daisyMode: true,
      streamId: "openbci.cyton_daisy",
      sourceId: "daisy-test",
      epochId: "ep-daisy",
      sequence: 1,
      transportKind: "web_serial",
    });
    expect(frame.sampling_rate.numerator_hz).toBe(125);
    expect(frame.channels.map((c) => c.channel_id)).toEqual(
      OPENBCI_DAISY_CHANNEL_MAP.map((s) => `eeg.${s.toLowerCase()}`),
    );
    expect(frame.channels.every((c) => !("reference" in c))).toBe(true);
    expect(frame.missing).toEqual([]);

    // Exact Daisy drop sequence 1,2,3,4,6,7,8: missing odd packet 5 must survive on the
    // recovered pair ending at 8 rather than being wiped when packet 7 arrives.
    const dropParser = new OpenBciCytonParser({ daisyMode: true });
    const dropSeq = [1, 2, 3, 4, 6, 7, 8];
    const emitted = dropSeq.flatMap((n) => dropParser.push(buildCytonPacket(n, [n, n, n, n, n, n, n, n])));
    expect(emitted).toHaveLength(3);
    expect(emitted.map((s) => s.sampleNumber)).toEqual([2, 4, 8]);
    expect(emitted[0].droppedPackets).toBe(0);
    expect(emitted[1].droppedPackets).toBe(0);
    expect(emitted[2].droppedPackets).toBe(1);
    expect(out[2].droppedPackets).toBe(1);
    expect(frame.quality.some((q) => q.code === "openbci.packet_drop" && q.severity === "invalid")).toBe(
      true,
    );
  });

  it("streams end-to-end over WebSerial, sending start/stop/Daisy commands cleanly", async () => {
    const written: Uint8Array[] = [];
    const chunks = [
      new TextEncoder().encode("OpenBCI V3 8-16 channel\r\n$$$"),
      buildCytonPacket(1, [10, 20, 30, 40, 50, 60, 70, 80]),
      buildCytonPacket(2, [15, 25, 35, 45, 55, 65, 75, 85]),
      buildCytonPacket(3, [12, 22, 32, 42, 52, 62, 72, 82]),
      buildCytonPacket(4, [18, 28, 38, 48, 58, 68, 78, 88]),
    ];
    let idx = 0;
    let closed = false;
    let releaseRead: (() => void) | null = null;
    const port: SerialPortLike = {
      async open() {},
      async close() {
        closed = true;
        releaseRead?.();
      },
      readable: {
        getReader() {
          return {
            async read() {
              if (idx < chunks.length) {
                return { value: chunks[idx++], done: false };
              }
              await new Promise<void>((resolve) => {
                releaseRead = resolve;
              });
              return { done: true };
            },
            releaseLock() {},
            async cancel() {
              releaseRead?.();
            },
          };
        },
      },
      writable: {
        getWriter() {
          return {
            async write(chunk: Uint8Array) {
              written.push(new Uint8Array(chunk));
            },
            releaseLock() {},
          };
        },
      },
    };
    const serial: NavigatorSerialLike = {
      async requestPort() {
        return port;
      },
    };
    const frames: SignalFrameV1[] = [];
    const session = await connectOpenBciCytonSensor({
      serial,
      daisyMode: true,
      frameBatchSamples: 2,
      onFrame: (frame) => frames.push(frame),
    });
    // Wait for async read loop to drain
    await new Promise((r) => setTimeout(r, 10));
    await session.disconnect();

    expect(closed).toBe(true);
    expect(session.pluginId).toBe("serial.openbci_cyton_daisy");
    expect(frames).toHaveLength(1);
    expect(frames[0].channels).toHaveLength(16);
    expect(frames[0].sample_count).toBe(2);
    // Sent 'C' (0x43), 'b' (0x62), and 's' (0x73) on disconnect
    expect(written.map((w) => w[0])).toEqual([0x76, 0x43, 0x62, 0x73]);

    await expect(
      connectOpenBciCytonSensor({ onFrame: () => undefined }),
    ).rejects.toThrow("Either WebSerial or WebUSB");
  });

  it("refuses startup errors and missing $$$ ready markers with bounded transport cleanup", async () => {
    let closedErr = 0;
    const errSerial = {
      requestPort: async () => ({
        open: async () => undefined,
        close: async () => { closedErr += 1; },
        readable: {
          getReader: () => {
            let sent = false;
            return {
              read: async () => {
                if (!sent) {
                  sent = true;
                  return { done: false, value: new TextEncoder().encode("Failure: Daisy not found$$$") };
                }
                return { done: true };
              },
              releaseLock: () => undefined,
              cancel: async () => undefined,
            };
          },
        },
        writable: { getWriter: () => ({ write: async () => undefined, releaseLock: () => undefined }) },
      }),
    };
    await expect(
      connectOpenBciCytonSensor({
        serial: errSerial,
        onFrame: () => undefined,
      }),
    ).rejects.toThrow(/startup error/i);
    expect(closedErr).toBe(1);

    let closedEof = 0;
    const eofSerial = {
      requestPort: async () => ({
        open: async () => undefined,
        close: async () => { closedEof += 1; },
        readable: {
          getReader: () => ({
            read: async () => ({ done: true }),
            releaseLock: () => undefined,
            cancel: async () => undefined,
          }),
        },
        writable: { getWriter: () => ({ write: async () => undefined, releaseLock: () => undefined }) },
      }),
    };
    await expect(
      connectOpenBciCytonSensor({
        serial: eofSerial,
        onFrame: () => undefined,
      }),
    ).rejects.toThrow(/startup-ready marker/i);
    expect(closedEof).toBe(1);
  });

  it("closes WebUSB transport and fires onUnexpectedDisconnect once on terminal stall after an admitted frame", async () => {
    const close = vi.fn().mockResolvedValue(undefined);
    const releaseInterface = vi.fn().mockResolvedValue(undefined);
    const readyBytes = new TextEncoder().encode("OpenBCI V3 16 channel\n$$$");
    // Build 16 valid Cyton+Daisy packets (8 paired frames -> 1 full 8-sample Daisy batch)
    const rawPackets = new Uint8Array(18 * 33);
    for (let i = 0; i < 18; i += 1) {
      const off = i * 33;
      rawPackets[off] = 0xa0;
      rawPackets[off + 1] = i;
      rawPackets[off + 32] = 0xc0;
    }
    let readStep = 0;
    const device = {
      vendorId: 0x10c4,
      productId: 0xea60,
      productName: "CP2102 OpenBCI Daisy",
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
      transferIn: vi.fn(async () => {
        readStep += 1;
        if (readStep === 1) {
          return { status: "ok" as const, data: new DataView(readyBytes.buffer) };
        }
        if (readStep === 2) {
          return { status: "ok" as const, data: new DataView(rawPackets.buffer) };
        }
        return { status: "stall" as const, data: undefined };
      }),
    };

    const frames: unknown[] = [];
    const errors: Error[] = [];
    const onUnexpectedDisconnect = vi.fn();

    const session = await connectOpenBciCytonSensor({
      usb: { requestDevice: vi.fn().mockResolvedValue(device) },
      daisyMode: true,
      streamId: "openbci.daisy.stall",
      onFrame: (f) => frames.push(f),
      onError: (e) => errors.push(e),
      onUnexpectedDisconnect,
    });

    await new Promise((r) => setTimeout(r, 30));
    expect(frames.length).toBeGreaterThanOrEqual(1);
    expect(errors.length).toBe(1);
    expect(errors[0].message).toMatch(/stall/i);
    expect(onUnexpectedDisconnect).toHaveBeenCalledTimes(1);
    expect(releaseInterface).toHaveBeenCalledTimes(1);
    expect(close).toHaveBeenCalledTimes(1);

    // Calling disconnect() after automatic retirement is idempotent (no duplicate close).
    await session.disconnect();
    expect(close).toHaveBeenCalledTimes(1);
    expect(onUnexpectedDisconnect).toHaveBeenCalledTimes(1);
  });

  it("retires stream, reports notice, and closes transport on unexpected null/done end of stream", async () => {
    const chunks = [
      new TextEncoder().encode("OpenBCI V3 8 channel\r\n$$$"),
      buildCytonPacket(1, [10, 20, 30, 40, 50, 60, 70, 80]),
      buildCytonPacket(2, [15, 25, 35, 45, 55, 65, 75, 85]),
    ];
    let idx = 0;
    const close = vi.fn().mockResolvedValue(undefined);
    const port: SerialPortLike = {
      open: vi.fn().mockResolvedValue(undefined),
      close,
      readable: {
        getReader() {
          return {
            async read() {
              if (idx < chunks.length) return { value: chunks[idx++], done: false };
              return { done: true };
            },
            releaseLock() {},
            async cancel() {},
          };
        },
      },
      writable: {
        getWriter: () => ({ write: async () => undefined, releaseLock: () => undefined }),
      },
    };
    const frames: SignalFrameV1[] = [];
    const errors: Error[] = [];
    const onUnexpectedDisconnect = vi.fn();

    const session = await connectOpenBciCytonSensor({
      serial: { requestPort: async () => port },
      frameBatchSamples: 2,
      onFrame: (f) => frames.push(f),
      onError: (e) => errors.push(e),
      onUnexpectedDisconnect,
    });

    await new Promise((r) => setTimeout(r, 30));
    expect(frames).toHaveLength(1);
    expect(errors).toHaveLength(1);
    expect(errors[0].message).toMatch(/ended the stream unexpectedly/i);
    expect(onUnexpectedDisconnect).toHaveBeenCalledTimes(1);
    expect(close).toHaveBeenCalledTimes(1);

    await session.disconnect();
    expect(close).toHaveBeenCalledTimes(1);
    expect(onUnexpectedDisconnect).toHaveBeenCalledTimes(1);
  });

  it("treats WebSerial line FramingError as terminal through the unified teardown path", async () => {
    const chunks = [
      new TextEncoder().encode("OpenBCI V3 8 channel\r\n$$$"),
      buildCytonPacket(1, [10, 20, 30, 40, 50, 60, 70, 80]),
      buildCytonPacket(2, [15, 25, 35, 45, 55, 65, 75, 85]),
    ];
    let idx = 0;
    const close = vi.fn().mockResolvedValue(undefined);
    const port: SerialPortLike = {
      open: vi.fn().mockResolvedValue(undefined),
      close,
      readable: {
        getReader() {
          return {
            async read() {
              if (idx < chunks.length) return { value: chunks[idx++], done: false };
              throw new DOMException("Serial line framing error", "FramingError");
            },
            releaseLock() {},
            async cancel() {},
          };
        },
      },
      writable: {
        getWriter: () => ({ write: async () => undefined, releaseLock: () => undefined }),
      },
    };
    const frames: SignalFrameV1[] = [];
    const errors: Error[] = [];
    const onUnexpectedDisconnect = vi.fn();

    const session = await connectOpenBciCytonSensor({
      serial: { requestPort: async () => port },
      frameBatchSamples: 2,
      onFrame: (f) => frames.push(f),
      onError: (e) => errors.push(e),
      onUnexpectedDisconnect,
    });

    await new Promise((r) => setTimeout(r, 30));
    expect(frames).toHaveLength(1);
    expect(errors).toHaveLength(1);
    expect(errors[0].message).toMatch(/framing/i);
    expect(onUnexpectedDisconnect).toHaveBeenCalledTimes(1);
    expect(close).toHaveBeenCalledTimes(1);

    await session.disconnect();
    expect(close).toHaveBeenCalledTimes(1);
  });
});
