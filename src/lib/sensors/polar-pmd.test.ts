// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Polar PMD binary frame decoder, ECG/RR/ACC frames & WebBluetooth session tests
import { describe, expect, it, vi } from "vitest";
import type { ClosedLoopWorkletSession } from "@/lib/closedloop-worklet-engine";
import type { BleCharacteristicLike, NavigatorBluetoothLike, SignalFrameV1 } from "@/lib/sensor-bus";
import {
  POLAR_ECG_SAMPLE_RATE_HZ,
  POLAR_PMD_CONTROL_POINT_UUID,
  POLAR_PMD_DATA_UUID,
  POLAR_PMD_SERVICE_UUID,
  POLAR_PMD_TYPE_ACC,
  POLAR_PMD_TYPE_ECG,
  buildPolarStartAccCommand,
  buildPolarStartEcgCommand,
  buildPolarStopCommand,
  connectPolarPmdSensor,
  decodeSignedInt24LE,
  parsePolarPmdControlResponse,
  parsePolarPmdFrame,
  polarAccToSignalFrame,
  polarEcgToSignalFrame,
  polarRrToSignalFrame,
} from "./polar-pmd";
import { makeSyntheticEcg } from "./ecg-fixtures";

function makePmdHeader(type: number, tsNs: bigint, frameType: number, payload: number[]): DataView {
  const buf = new ArrayBuffer(10 + payload.length);
  const view = new DataView(buf);
  view.setUint8(0, type);
  view.setUint32(1, Number(tsNs & BigInt(0xffffffff)), true);
  view.setUint32(5, Number((tsNs >> BigInt(32)) & BigInt(0xffffffff)), true);
  view.setUint8(9, frameType);
  for (let i = 0; i < payload.length; i += 1) view.setUint8(10 + i, payload[i] & 0xff);
  return view;
}

function encodeInt24LE(v: number): [number, number, number] {
  const u = v < 0 ? v + 0x1000000 : v;
  return [u & 0xff, (u >> 8) & 0xff, (u >> 16) & 0xff];
}

describe("Polar PMD command builders and binary frame parser", () => {
  it("builds exact Polar PMD start/stop control-point commands", () => {
    expect(Array.from(buildPolarStartEcgCommand())).toEqual([
      0x02, 0x00, 0x00, 0x01, 0x82, 0x00, 0x01, 0x01, 0x0e, 0x00,
    ]);
    expect(Array.from(buildPolarStartAccCommand(200, 8, 16))).toEqual([
      0x02, 0x02, 0x00, 0x01, 0xc8, 0x00, 0x01, 0x01, 0x10, 0x00, 0x02, 0x01, 0x08, 0x00,
    ]);
    expect(Array.from(buildPolarStopCommand(POLAR_PMD_TYPE_ECG))).toEqual([0x03, 0x00]);
    expect(Array.from(buildPolarStopCommand(POLAR_PMD_TYPE_ACC))).toEqual([0x03, 0x02]);
  });

  it("decodes signed 24-bit little-endian ECG µV calibration vectors including negative rails", () => {
    const samples = [0, 1250, -1250, 8388607, -8388608, -1, 32768];
    const payload = samples.flatMap(encodeInt24LE);
    const ts = BigInt("720000000000000000");
    const frame = parsePolarPmdFrame(makePmdHeader(POLAR_PMD_TYPE_ECG, ts, 0x00, payload));
    expect(frame.kind).toBe("ecg");
    if (frame.kind !== "ecg") throw new Error("expected ecg");
    expect(frame.timestampNs).toBe(ts);
    expect(frame.sampleRateHz).toBe(130);
    expect(frame.samplesUv).toEqual(samples);

    // Direct 24-bit check for -1 (0xFF 0xFF 0xFF).
    const dv = new DataView(new Uint8Array([0xff, 0xff, 0xff]).buffer);
    expect(decodeSignedInt24LE(dv, 0)).toBe(-1);
  });

  it("decodes raw 8-bit, 16-bit, 24-bit and delta-compressed Polar PMD ACC frames", () => {
    const ts = BigInt(1_000_000_000);
    // 8-bit raw (frameType 0x00)
    const f8 = parsePolarPmdFrame(makePmdHeader(POLAR_PMD_TYPE_ACC, ts, 0x00, [10, 0xf6, 100]), 25);
    expect(f8.kind === "acc" && f8.axesMg).toEqual([[10], [-10], [100]]);
    // 16-bit raw (frameType 0x01): (1000, -500, 980) mG
    const b16 = new ArrayBuffer(6);
    const d16 = new DataView(b16);
    d16.setInt16(0, 1000, true);
    d16.setInt16(2, -500, true);
    d16.setInt16(4, 980, true);
    const f16 = parsePolarPmdFrame(makePmdHeader(POLAR_PMD_TYPE_ACC, ts, 0x01, Array.from(new Uint8Array(b16))), 50);
    expect(f16.kind === "acc" && f16.axesMg).toEqual([[1000], [-500], [980]]);
    // 24-bit raw (frameType 0x02)
    const f24 = parsePolarPmdFrame(
      makePmdHeader(POLAR_PMD_TYPE_ACC, ts, 0x02, [...encodeInt24LE(512), ...encodeInt24LE(-1024), ...encodeInt24LE(2048)]),
      200,
    );
    expect(f24.kind === "acc" && f24.axesMg).toEqual([[512], [-1024], [2048]]);

    // Delta-compressed 16-bit ACC (frameType 0x81): ref=(100, -200, 1000), deltaBits=4, 1 sample delta=(+2, -3, +1)
    const refBuf = new ArrayBuffer(6);
    const refDv = new DataView(refBuf);
    refDv.setInt16(0, 100, true);
    refDv.setInt16(2, -200, true);
    refDv.setInt16(4, 1000, true);
    // 4-bit signed values: +2 = 0b0010, -3 = 0b1101, +1 = 0b0001 -> packed LSB-first:
    // byte0 = (0b1101 << 4) | 0b0010 = 0xD2, byte1 = 0x01
    const deltaPayload = [...new Uint8Array(refBuf), 4, 1, 0xd2, 0x01];
    const fDelta = parsePolarPmdFrame(makePmdHeader(POLAR_PMD_TYPE_ACC, ts, 0x81, deltaPayload), 50);
    expect(fDelta.kind === "acc" && fDelta.axesMg).toEqual([
      [100, 102],
      [-200, -203],
      [1000, 1001],
    ]);

    // Delta-compressed type 0x80 matches Polar SDK AccData.swift: 16-bit signed LE ref + scale factor.
    const ref80Buf = new ArrayBuffer(6);
    const ref80Dv = new DataView(ref80Buf);
    ref80Dv.setInt16(0, -1000, true);
    ref80Dv.setInt16(2, 500, true);
    ref80Dv.setInt16(4, 980, true);
    const fDelta80 = parsePolarPmdFrame(
      makePmdHeader(POLAR_PMD_TYPE_ACC, ts, 0x80, [...new Uint8Array(ref80Buf), 4, 0]),
      50,
      2,
    );
    expect(fDelta80.kind === "acc" && fDelta80.axesMg).toEqual([[-2000], [1000], [1960]]);
    const fDelta24 = parsePolarPmdFrame(
      makePmdHeader(POLAR_PMD_TYPE_ACC, ts, 0x82, [...encodeInt24LE(1), ...encodeInt24LE(-2), ...encodeInt24LE(3), 4, 0]),
      50,
    );
    expect(fDelta24.kind === "acc" && fDelta24.axesMg).toEqual([[1], [-2], [3]]);
  });

  it("fails closed on truncated, misaligned, or unsupported Polar PMD packets", () => {
    const ts = BigInt(0);
    expect(() => parsePolarPmdFrame(new DataView(new ArrayBuffer(5)))).toThrow(/at least 10/);
    expect(() => parsePolarPmdFrame(makePmdHeader(POLAR_PMD_TYPE_ECG, ts, 0x01, [0, 0, 0]))).toThrow(/ECG frame type/);
    expect(() => parsePolarPmdFrame(makePmdHeader(POLAR_PMD_TYPE_ECG, ts, 0x00, [0, 0]))).toThrow(/multiple of 3/);
    expect(() => parsePolarPmdFrame(makePmdHeader(POLAR_PMD_TYPE_ACC, ts, 0x05, [0, 0, 0]))).toThrow(/ACC frame type/);
    expect(() => parsePolarPmdFrame(makePmdHeader(POLAR_PMD_TYPE_ACC, ts, 0x01, [0, 0]))).toThrow(/stride/);
    expect(() => parsePolarPmdFrame(makePmdHeader(POLAR_PMD_TYPE_ACC, ts, 0x81, [0, 0]))).toThrow(/truncated before delta/);
    expect(() => parsePolarPmdFrame(makePmdHeader(POLAR_PMD_TYPE_ACC, ts, 0x80, [1, 2, 3, 4, 5, 6, 0, 1]))).toThrow(/bit width/);
    expect(() => parsePolarPmdFrame(makePmdHeader(POLAR_PMD_TYPE_ACC, ts, 0x80, [1, 2, 3, 4, 5, 6, 8, 5, 0]))).toThrow(/bitstream truncated/);
    expect(() => parsePolarPmdFrame(makePmdHeader(0x09, ts, 0x00, [0]))).toThrow(/measurement type/);
  });
});

describe("Polar PMD WebBluetooth session", () => {
  it("builds canonical acquisition_device SignalFrames and streams through WebBluetooth into worklet", async () => {
    const ecgFrame = polarEcgToSignalFrame(
      { kind: "ecg", timestampNs: BigInt(1000), sampleRateHz: 130, samplesUv: [100, -50] },
      { streamId: "ble.polar.ecg", sourceId: "h10", epochId: "ep1", sequence: 1 },
    );
    expect(ecgFrame.time.role).toBe("source_device");
    expect(ecgFrame.time.origin).toBe("device_measured");
    expect(ecgFrame.channels[0].measure_id).toBe("cardiac.ecg");

    const rrFrame = polarRrToSignalFrame([800.25], {
      streamId: "ble.polar.rr",
      sourceId: "h10",
      epochId: "ep1",
      sequence: 2,
    });
    expect(rrFrame.channels[0].measure_id).toBe("cardiac.rr");

    const accFrame = polarAccToSignalFrame(
      { kind: "acc", timestampNs: BigInt(2000), sampleRateHz: 50, axesMg: [[1], [2], [980]] },
      { streamId: "ble.polar.acc", sourceId: "h10", epochId: "ep1", sequence: 3 },
    );
    expect(accFrame.channels).toHaveLength(3);

    // Control-point 0xF0 response parser checks.
    const okAck = parsePolarPmdControlResponse(new DataView(new Uint8Array([0xf0, 0x02, 0x00, 0x00]).buffer));
    expect(okAck).toEqual({ opCode: 2, measurementType: 0, status: 0, ok: true, statusName: "SUCCESS" });
    const badAck = parsePolarPmdControlResponse(new DataView(new Uint8Array([0xf0, 0x02, 0x02, 0x03]).buffer));
    expect(badAck.ok).toBe(false);
    expect(badAck.statusName).toBe("NOT_SUPPORTED");
    expect(() => parsePolarPmdControlResponse(new DataView(new Uint8Array([0x01, 0x02]).buffer))).toThrow(/Invalid Polar PMD/);

    // End-to-end WebBluetooth session streaming real binary ECG + ACC packets with 0xF0 control-point acks.
    let notifyCb: ((ev: Event) => void) | null = null;
    let cpNotifyCb: ((ev: Event) => void) | null = null;
    const writes: number[][] = [];
    const cpChar: BleCharacteristicLike = {
      startNotifications: vi.fn(async () => cpChar),
      stopNotifications: vi.fn(async () => cpChar),
      addEventListener: vi.fn((_, cb) => { cpNotifyCb = cb; }),
      removeEventListener: vi.fn(),
      writeValue: vi.fn(async (buf: BufferSource) => {
        const u8 = buf instanceof Uint8Array ? buf : new Uint8Array(buf as ArrayBuffer);
        writes.push(Array.from(u8));
        if (u8[0] === 0x02 && cpNotifyCb) {
          const ack = new Uint8Array([0xf0, u8[0], u8[1], 0x00, 0x00]);
          cpNotifyCb({ target: { value: new DataView(ack.buffer) } } as unknown as Event);
        }
      }),
    };
    const dataChar: BleCharacteristicLike = {
      startNotifications: vi.fn(async () => dataChar),
      stopNotifications: vi.fn(async () => dataChar),
      addEventListener: vi.fn((_, cb) => { notifyCb = cb; }),
      removeEventListener: vi.fn(),
      value: null,
    };
    const disconnect = vi.fn();
    const bluetooth: NavigatorBluetoothLike = {
      requestDevice: vi.fn(async () => ({
        id: "polar-h10-01",
        name: "Polar H10 A1B2",
        gatt: {
          connected: true,
          connect: async () => ({
            getPrimaryService: async (uuid: number | string) => {
              expect(uuid).toBe(POLAR_PMD_SERVICE_UUID);
              return {
                getCharacteristic: async (c: number | string) =>
                  c === POLAR_PMD_CONTROL_POINT_UUID ? cpChar : c === POLAR_PMD_DATA_UUID ? dataChar : dataChar,
              };
            },
          }),
          disconnect,
        },
      })),
    };

    const frames: SignalFrameV1[] = [];
    const errors: Error[] = [];
    const ingestSignalFrame = vi.fn();
    const workletSession = { ingestSignalFrame } as unknown as ClosedLoopWorkletSession;

    const session = await connectPolarPmdSensor({
      bluetooth,
      workletSession,
      onFrame: (f) => frames.push(f),
      onError: (e) => errors.push(e),
    });

    expect(writes).toHaveLength(2); // Start ECG + Start ACC
    const ecgSamples = makeSyntheticEcg(POLAR_ECG_SAMPLE_RATE_HZ, 75, 4);
    for (let start = 0; start < ecgSamples.length; start += 65) {
      const chunk = ecgSamples.slice(start, start + 65).map((v) => Math.round(v));
      const view = makePmdHeader(
        POLAR_PMD_TYPE_ECG,
        BigInt(start) * BigInt(7_692_308),
        0x00,
        chunk.flatMap(encodeInt24LE),
      );
      notifyCb!({ target: { value: view } } as unknown as Event);
    }
    // Deliver one 16-bit ACC packet and one malformed packet to exercise error path.
    const accView = makePmdHeader(POLAR_PMD_TYPE_ACC, BigInt(50_000_000), 0x01, [10, 0, 20, 0, 232, 3]);
    notifyCb!({ target: { value: accView } } as unknown as Event);
    notifyCb!({ target: { value: new DataView(new ArrayBuffer(3)) } } as unknown as Event);
    notifyCb!({ target: { value: null } } as unknown as Event);

    expect(frames.some((f) => f.channels[0].measure_id === "cardiac.ecg")).toBe(true);
    expect(frames.some((f) => f.channels[0].measure_id === "cardiac.rr")).toBe(true);
    expect(frames.some((f) => f.channels[0].measure_id === "motion.acc_x")).toBe(true);
    expect(ingestSignalFrame).toHaveBeenCalled();
    expect(errors).toHaveLength(1);

    await session.disconnect();
    expect(writes.slice(-2)).toEqual([[0x03, 0x00], [0x03, 0x02]]);
    expect(disconnect).toHaveBeenCalledTimes(1);

    // Missing GATT server refuses fail-closed.
    await expect(
      connectPolarPmdSensor({
        bluetooth: { requestDevice: async () => ({ id: "no-gatt", gatt: null }) },
        onFrame: vi.fn(),
      }),
    ).rejects.toThrow(/GATT server/);

    // Polar Verity Sense refuses fail-closed instead of requesting ECG it lacks.
    await expect(
      connectPolarPmdSensor({
        bluetooth: { requestDevice: async () => ({ id: "verity-1", name: "Polar Sense 9A12", gatt: null }) },
        onFrame: vi.fn(),
      }),
    ).rejects.toThrow(/Polar Verity Sense/);

    // Non-zero control-point rejection on ACC cleans up ECG stream, notifications, and GATT.
    let rejectCpCb: ((ev: Event) => void) | null = null;
    const rejectWrites: number[][] = [];
    const rejectStopCp = vi.fn(async () => rejectCpChar);
    const rejectStopData = vi.fn(async () => rejectDataChar);
    const rejectDisconnect = vi.fn();
    const rejectCpChar: BleCharacteristicLike = {
      startNotifications: vi.fn(async () => rejectCpChar),
      stopNotifications: rejectStopCp,
      addEventListener: vi.fn((_, cb) => { rejectCpCb = cb; }),
      removeEventListener: vi.fn(),
      writeValue: vi.fn(async (buf: BufferSource) => {
        const u8 = buf instanceof Uint8Array ? buf : new Uint8Array(buf as ArrayBuffer);
        rejectWrites.push(Array.from(u8));
        if (u8[0] === 0x02 && rejectCpCb) {
          const status = u8[1] === POLAR_PMD_TYPE_ECG ? 0x00 : 0x03; // NOT_SUPPORTED on ACC
          const ack = new Uint8Array([0xf0, u8[0], u8[1], status, 0x00]);
          rejectCpCb({ target: { value: new DataView(ack.buffer) } } as unknown as Event);
        }
      }),
    };
    const rejectDataChar: BleCharacteristicLike = {
      startNotifications: vi.fn(async () => rejectDataChar),
      stopNotifications: rejectStopData,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    };
    await expect(
      connectPolarPmdSensor({
        bluetooth: {
          requestDevice: async () => ({
            id: "polar-reject",
            name: "Polar H10",
            gatt: {
              connected: true,
              connect: async () => ({
                getPrimaryService: async () => ({
                  getCharacteristic: async (c: number | string) =>
                    c === POLAR_PMD_CONTROL_POINT_UUID ? rejectCpChar : rejectDataChar,
                }),
              }),
              disconnect: rejectDisconnect,
            },
          }),
        },
        onFrame: vi.fn(),
      }),
    ).rejects.toThrow(/NOT_SUPPORTED/);
    expect(rejectWrites.some((w) => w[0] === 0x03 && w[1] === POLAR_PMD_TYPE_ECG)).toBe(true);
    expect(rejectStopCp).toHaveBeenCalledTimes(1);
    expect(rejectStopData).toHaveBeenCalledTimes(1);
    expect(rejectDisconnect).toHaveBeenCalledTimes(1);
  });

  it("suppresses early ECG frames if ACC startup rejects and avoids unhandledRejection on GATT write failure", async () => {
    const unhandled: unknown[] = [];
    const onUnhandled = (reason: unknown) => {
      unhandled.push(reason);
    };
    process.on("unhandledRejection", onUnhandled);
    try {
      // Case A: ECG start succeeds, peripheral emits an early ECG frame, then ACC start fails with error status.
      const cpListeners: Array<(ev: Event) => void> = [];
      const dataListeners: Array<(ev: Event) => void> = [];
      let gattConnected = true;
      const stopWrites: Uint8Array[] = [];

      const controlPoint = {
        value: null as DataView | null,
        startNotifications: vi.fn().mockResolvedValue(undefined),
        stopNotifications: vi.fn().mockResolvedValue(undefined),
        addEventListener: vi.fn((_t: string, cb: EventListenerOrEventListenerObject) => {
          if (typeof cb === "function") cpListeners.push(cb);
        }),
        removeEventListener: vi.fn(),
        writeValue: vi.fn(async (buf: BufferSource) => {
          return controlPoint.writeValueWithResponse(buf);
        }),
        writeValueWithResponse: vi.fn(async (buf: BufferSource) => {
          const bytes = new Uint8Array(buf instanceof ArrayBuffer ? buf : buf.buffer);
          if (bytes[0] === 0x03) {
            stopWrites.push(bytes.slice());
            return;
          }
          if (bytes[0] === 0x02 && bytes[1] === 0x00) {
            // ACK ECG start OK, then immediately deliver an early ECG packet before ACC start completes.
            const ack = new Uint8Array([0xf0, 0x02, 0x00, 0x00, 0x00]);
            const ackEv = { target: { value: new DataView(ack.buffer) } } as unknown as Event;
            for (const cb of cpListeners) cb(ackEv);
            const earlyEcg = new Uint8Array(10 + 3 * 2);
            earlyEcg[0] = 0x00;
            earlyEcg[9] = 0x00;
            const dataEv = { target: { value: new DataView(earlyEcg.buffer) } } as unknown as Event;
            for (const cb of dataListeners) cb(dataEv);
          } else if (bytes[0] === 0x02 && bytes[1] === 0x02) {
            // Reject ACC start with INVALID_STATE (0x08).
            const nack = new Uint8Array([0xf0, 0x02, 0x02, 0x08, 0x00]);
            const nackEv = { target: { value: new DataView(nack.buffer) } } as unknown as Event;
            for (const cb of cpListeners) cb(nackEv);
          }
        }),
      };
      const dataChar = {
        value: null as DataView | null,
        startNotifications: vi.fn().mockResolvedValue(undefined),
        stopNotifications: vi.fn().mockResolvedValue(undefined),
        addEventListener: vi.fn((_t: string, cb: EventListenerOrEventListenerObject) => {
          if (typeof cb === "function") dataListeners.push(cb);
        }),
        removeEventListener: vi.fn(),
      };
      const service = {
        getCharacteristic: vi.fn(async (uuid: string) =>
          uuid === POLAR_PMD_CONTROL_POINT_UUID ? controlPoint : dataChar,
        ),
      };
      const gatt = {
        get connected() {
          return gattConnected;
        },
        connect: vi.fn().mockResolvedValue({ getPrimaryService: vi.fn().mockResolvedValue(service) }),
        disconnect: vi.fn(() => {
          gattConnected = false;
        }),
        getPrimaryService: vi.fn().mockResolvedValue(service),
      };
      const bluetooth = {
        requestDevice: vi.fn().mockResolvedValue({
          id: "polar-partial-1",
          name: "Polar H10 Partial",
          gatt,
          addEventListener: vi.fn(),
          removeEventListener: vi.fn(),
        }),
      };

      const frames: unknown[] = [];
      await expect(
        connectPolarPmdSensor({
          bluetooth,
          streamId: "polar.partial",
          onFrame: (f) => frames.push(f),
          ackTimeoutMs: 500,
        }),
      ).rejects.toThrow(/rejected start command/i);

      expect(frames).toHaveLength(0);
      expect(stopWrites.some((w) => w[0] === 0x03 && w[1] === 0x00)).toBe(true);
      expect(gatt.disconnect).toHaveBeenCalledTimes(1);

      // Case B: First GATT write rejects immediately -> zero unhandledRejection events after microtask flush.
      const failingCp = {
        ...controlPoint,
        writeValue: vi.fn().mockRejectedValue(new Error("GATT write failed")),
        writeValueWithResponse: vi.fn().mockRejectedValue(new Error("GATT write failed")),
      };
      const serviceFail = {
        getCharacteristic: vi.fn(async (uuid: string) =>
          uuid === POLAR_PMD_CONTROL_POINT_UUID ? failingCp : dataChar,
        ),
      };
      const gattFail = {
        connected: true,
        connect: vi.fn().mockResolvedValue({ getPrimaryService: vi.fn().mockResolvedValue(serviceFail) }),
        disconnect: vi.fn(),
        getPrimaryService: vi.fn().mockResolvedValue(serviceFail),
      };
      await expect(
        connectPolarPmdSensor({
          bluetooth: {
            requestDevice: vi.fn().mockResolvedValue({
              id: "polar-write-fail",
              name: "Polar H10 WriteFail",
              gatt: gattFail,
              addEventListener: vi.fn(),
              removeEventListener: vi.fn(),
            }),
          },
          streamId: "polar.writefail",
          onFrame: () => undefined,
          ackTimeoutMs: 500,
        }),
      ).rejects.toThrow("GATT write failed");

      await new Promise((r) => setTimeout(r, 20));
      expect(unhandled).toEqual([]);
    } finally {
      process.off("unhandledRejection", onUnhandled);
    }
  });

  it("times out and tears down at ackTimeoutMs even when the GATT write remains pending", async () => {
    const unhandled: unknown[] = [];
    const onUnhandled = (reason: unknown) => {
      unhandled.push(reason);
    };
    process.on("unhandledRejection", onUnhandled);
    try {
      let resolveHeldWrite!: () => void;
      const stopNotificationsCp = vi.fn().mockResolvedValue(undefined);
      const stopNotificationsData = vi.fn().mockResolvedValue(undefined);
      const cpListeners: Array<(ev: Event) => void> = [];
      const dataListeners: Array<(ev: Event) => void> = [];
      const heldCp = {
        value: null,
        startNotifications: vi.fn().mockResolvedValue(undefined),
        stopNotifications: stopNotificationsCp,
        addEventListener: vi.fn((_ev: string, fn: (ev: Event) => void) => cpListeners.push(fn)),
        removeEventListener: vi.fn((_ev: string, fn: (ev: Event) => void) => {
          const i = cpListeners.indexOf(fn);
          if (i !== -1) cpListeners.splice(i, 1);
        }),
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
      const dataChar = {
        value: null,
        startNotifications: vi.fn().mockResolvedValue(undefined),
        stopNotifications: stopNotificationsData,
        addEventListener: vi.fn((_ev: string, fn: (ev: Event) => void) => dataListeners.push(fn)),
        removeEventListener: vi.fn((_ev: string, fn: (ev: Event) => void) => {
          const i = dataListeners.indexOf(fn);
          if (i !== -1) dataListeners.splice(i, 1);
        }),
      };
      const service = {
        getCharacteristic: vi.fn(async (uuid: string) =>
          uuid === POLAR_PMD_CONTROL_POINT_UUID ? heldCp : dataChar,
        ),
      };
      let connected = true;
      const gatt = {
        get connected() {
          return connected;
        },
        connect: vi.fn().mockResolvedValue({ getPrimaryService: vi.fn().mockResolvedValue(service) }),
        disconnect: vi.fn(() => {
          connected = false;
        }),
        getPrimaryService: vi.fn().mockResolvedValue(service),
      };
      const frames: unknown[] = [];
      const startedAt = Date.now();
      await expect(
        connectPolarPmdSensor({
          bluetooth: {
            requestDevice: vi.fn().mockResolvedValue({
              id: "polar-held-write",
              name: "Polar H10 HeldWrite",
              gatt,
              addEventListener: vi.fn(),
              removeEventListener: vi.fn(),
            }),
          },
          streamId: "polar.held",
          onFrame: (f) => frames.push(f),
          ackTimeoutMs: 60,
        }),
      ).rejects.toThrow(/timed out/i);
      const elapsedMs = Date.now() - startedAt;

      // Must fail at the deadline while the transport write is STILL unresolved.
      expect(elapsedMs).toBeLessThan(350);
      expect(gatt.disconnect).toHaveBeenCalledTimes(1);
      expect(stopNotificationsCp).toHaveBeenCalledTimes(1);
      expect(stopNotificationsData).toHaveBeenCalledTimes(1);
      expect(cpListeners).toHaveLength(0);
      expect(dataListeners).toHaveLength(0);

      // Late completion of the held write must not emit frames or raise unhandledRejection.
      resolveHeldWrite();
      await new Promise((r) => setTimeout(r, 30));
      expect(frames).toHaveLength(0);
      expect(unhandled).toEqual([]);
    } finally {
      process.off("unhandledRejection", onUnhandled);
    }
  });
});

/** Options of the fake Polar H10 below. */
interface FakePolarOptions {
  id?: string;
  name?: string | null;
  write?: "withResponse" | "withoutResponse" | "none";
  ackOnWrite?: boolean;
  failPrimaryService?: boolean;
  failDataCharacteristic?: boolean;
  writeRejectsAfterAck?: boolean;
  stopRejects?: boolean;
}

/** A fake Polar H10 that acknowledges start commands through its control point like the real strap. */
function makeFakePolar(options: FakePolarOptions = {}) {
  let cpListener: ((ev: Event) => void) | null = null;
  let dataListener: ((ev: Event) => void) | null = null;
  let radioDrop: (() => void) | null = null;
  const writes: number[][] = [];
  const ackView = (u8: Uint8Array, status = 0x00) =>
    new DataView(new Uint8Array([0xf0, u8[0], u8[1], status, 0x00]).buffer);
  const write = vi.fn(async (buf: BufferSource) => {
    const u8 = buf instanceof Uint8Array ? buf : new Uint8Array(buf as ArrayBuffer);
    writes.push(Array.from(u8));
    if (u8[0] === 0x02 && (options.ackOnWrite ?? true)) {
      cpListener?.({ target: { value: ackView(u8) } } as unknown as Event);
    }
    if (u8[0] === 0x02 && options.writeRejectsAfterAck) throw new Error("late GATT write failure");
    if (u8[0] === 0x03 && options.stopRejects) throw new Error("stop write failed");
  });
  const writeMode = options.write ?? "withResponse";
  const cpChar: BleCharacteristicLike = {
    startNotifications: vi.fn(async () => cpChar),
    stopNotifications: vi.fn(async () => {
      if (options.stopRejects) throw new Error("stop notifications failed");
      return cpChar;
    }),
    addEventListener: vi.fn((_: string, cb: (ev: Event) => void) => {
      cpListener = cb;
    }),
    removeEventListener: vi.fn(),
    value: null,
    ...(writeMode === "withResponse" ? { writeValue: write } : {}),
    ...(writeMode === "withoutResponse" ? { writeValueWithoutResponse: write } : {}),
  };
  const dataChar: BleCharacteristicLike = {
    startNotifications: vi.fn(async () => dataChar),
    stopNotifications: vi.fn(async () => {
      if (options.stopRejects) throw new Error("stop notifications failed");
      return dataChar;
    }),
    addEventListener: vi.fn((_: string, cb: (ev: Event) => void) => {
      dataListener = cb;
    }),
    removeEventListener: vi.fn(),
    value: null,
  };
  const service = {
    getCharacteristic: vi.fn(async (uuid: number | string) => {
      if (uuid === POLAR_PMD_DATA_UUID && options.failDataCharacteristic) throw new Error("no PMD data characteristic");
      return uuid === POLAR_PMD_CONTROL_POINT_UUID ? cpChar : dataChar;
    }),
  };
  const gatt = {
    connected: true,
    connect: vi.fn(async () => ({
      getPrimaryService: vi.fn(async () => {
        if (options.failPrimaryService) throw new Error("no PMD service");
        return service;
      }),
    })),
    disconnect: vi.fn(() => {
      gatt.connected = false;
    }),
  };
  const device = {
    id: options.id ?? "polar-h10-01",
    name: options.name === undefined ? "Polar H10 A1B2" : options.name,
    gatt,
    addEventListener: vi.fn((_: "gattserverdisconnected", cb: () => void) => {
      radioDrop = cb;
    }),
    removeEventListener: vi.fn(),
  };
  const bluetooth: NavigatorBluetoothLike = { requestDevice: vi.fn(async () => device) };
  return {
    bluetooth,
    device,
    gatt,
    cpChar,
    dataChar,
    writes,
    ackView,
    notifyCp: (ev: unknown) => cpListener?.(ev as Event),
    notifyData: (ev: unknown) => dataListener?.(ev as Event),
    dropRadio: () => radioDrop?.(),
  };
}

/** One Polar PMD ECG notification carrying `samples` µV values. */
function ecgPacket(samples: number[]): DataView {
  return makePmdHeader(POLAR_PMD_TYPE_ECG, BigInt(1_000_000), 0x00, samples.flatMap(encodeInt24LE));
}

describe("Polar PMD session edge cases", () => {
  it("names an unknown control-point status by its code", () => {
    const ack = parsePolarPmdControlResponse(new DataView(new Uint8Array([0xf0, 0x02, 0x00, 0x7f]).buffer));
    expect(ack.ok).toBe(false);
    expect(ack.statusName).toBe("UNKNOWN_0x7f");
  });

  it("writes commands without response when the control point only supports that", async () => {
    const fake = makeFakePolar({ write: "withoutResponse" });
    const session = await connectPolarPmdSensor({ bluetooth: fake.bluetooth, onFrame: vi.fn() });
    expect(fake.writes.map((w) => w.slice(0, 2))).toEqual([[0x02, POLAR_PMD_TYPE_ECG], [0x02, POLAR_PMD_TYPE_ACC]]);
    await session.disconnect();
    expect(fake.writes.slice(-2)).toEqual([[0x03, POLAR_PMD_TYPE_ECG], [0x03, POLAR_PMD_TYPE_ACC]]);
  });

  it("refuses a control point that supports no GATT write and releases the device", async () => {
    const fake = makeFakePolar({ write: "none" });
    await expect(connectPolarPmdSensor({ bluetooth: fake.bluetooth, onFrame: vi.fn(), ackTimeoutMs: 200 })).rejects.toThrow(
      /does not support GATT writes/,
    );
    expect(fake.gatt.disconnect).toHaveBeenCalledTimes(1);
  });

  it("streams ECG and RR only when ACC is disabled", async () => {
    const fake = makeFakePolar();
    const session = await connectPolarPmdSensor({ bluetooth: fake.bluetooth, onFrame: vi.fn(), enableAcc: false });
    expect(session.childStreamIds).toEqual(["ble.polar_pmd.ecg", "ble.polar_pmd.rr"]);
    expect(fake.writes).toHaveLength(1);
    await session.disconnect();
    expect(fake.writes.slice(1)).toEqual([[0x03, POLAR_PMD_TYPE_ECG]]);
  });

  it("falls back to a generic source id and label for an unnamed device", async () => {
    const fake = makeFakePolar({ id: "", name: null });
    const frames: SignalFrameV1[] = [];
    const session = await connectPolarPmdSensor({ bluetooth: fake.bluetooth, onFrame: (f) => frames.push(f) });
    expect(session.label).toBe("Polar H10");
    fake.notifyData({ target: { value: ecgPacket([10, 20, 30]) } });
    expect(frames[0].source.source_id).toBe("polar-pmd-device");
    await session.disconnect();
  });

  it("ignores control-point notifications it cannot use and accepts the acknowledgement it waits for", async () => {
    const fake = makeFakePolar({ ackOnWrite: false, write: "withResponse" });
    const pending = connectPolarPmdSensor({ bluetooth: fake.bluetooth, onFrame: vi.fn(), enableAcc: false });
    await vi.waitFor(() => expect(fake.writes).toHaveLength(1));
    const start = new Uint8Array(fake.writes[0]);
    fake.notifyCp({ target: null });
    fake.notifyCp({ target: { value: new DataView(new Uint8Array([0x01, 0x02]).buffer) } });
    fake.notifyCp({ target: { value: fake.ackView(new Uint8Array([0x02, POLAR_PMD_TYPE_ACC])) } });
    let settled = false;
    void pending.then(() => {
      settled = true;
    });
    await Promise.resolve();
    expect(settled).toBe(false);
    // Chromium's event target is the characteristic itself; here the value is read from it.
    fake.cpChar.value = fake.ackView(start);
    fake.notifyCp({ target: null });
    const session = await pending;
    expect(session.childStreamIds).toHaveLength(2);
    await session.disconnect();
  });

  it("reads a data notification from the characteristic when the event carries no value", async () => {
    const fake = makeFakePolar();
    const frames: SignalFrameV1[] = [];
    const session = await connectPolarPmdSensor({ bluetooth: fake.bluetooth, onFrame: (f) => frames.push(f) });
    fake.dataChar.value = ecgPacket([5, 6]);
    fake.notifyData({ target: null });
    expect(frames.map((f) => f.channels[0].measure_id)).toEqual(["cardiac.ecg"]);
    await session.disconnect();
  });

  it("ignores a GATT write that fails after its acknowledgement arrived", async () => {
    const fake = makeFakePolar({ writeRejectsAfterAck: true });
    const session = await connectPolarPmdSensor({ bluetooth: fake.bluetooth, onFrame: vi.fn() });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(session.childStreamIds).toHaveLength(3);
    await session.disconnect();
  });

  it("reports a non-Error thrown while handling a packet as an invalid packet", async () => {
    const fake = makeFakePolar();
    const errors: Error[] = [];
    const session = await connectPolarPmdSensor({
      bluetooth: fake.bluetooth,
      onFrame: () => {
        throw "consumer failure";
      },
      onError: (e) => errors.push(e),
    });
    fake.notifyData({ target: { value: ecgPacket([1]) } });
    expect(errors.map((e) => e.message)).toEqual(["Invalid Polar PMD packet"]);
    await session.disconnect();
  });

  it("reports an unexpected radio drop once, and none after a deliberate disconnect", async () => {
    const fake = makeFakePolar();
    const onUnexpectedDisconnect = vi.fn();
    const session = await connectPolarPmdSensor({ bluetooth: fake.bluetooth, onFrame: vi.fn(), onUnexpectedDisconnect });
    fake.dropRadio();
    fake.dropRadio();
    expect(onUnexpectedDisconnect).toHaveBeenCalledTimes(1);
    await session.disconnect();

    const second = makeFakePolar();
    const onSecondDrop = vi.fn();
    const deliberate = await connectPolarPmdSensor({
      bluetooth: second.bluetooth,
      onFrame: vi.fn(),
      onUnexpectedDisconnect: onSecondDrop,
    });
    await deliberate.disconnect();
    second.dropRadio();
    expect(onSecondDrop).not.toHaveBeenCalled();
    expect(second.device.removeEventListener).toHaveBeenCalledWith("gattserverdisconnected", expect.any(Function));
  });

  it("still releases the device when stopping the streams fails", async () => {
    const fake = makeFakePolar({ stopRejects: true });
    const session = await connectPolarPmdSensor({ bluetooth: fake.bluetooth, onFrame: vi.fn() });
    await session.disconnect();
    expect(fake.gatt.disconnect).toHaveBeenCalledTimes(1);
  });

  it("does not disconnect a GATT server that is already gone", async () => {
    const fake = makeFakePolar();
    const session = await connectPolarPmdSensor({ bluetooth: fake.bluetooth, onFrame: vi.fn() });
    fake.gatt.connected = false;
    await session.disconnect();
    expect(fake.gatt.disconnect).not.toHaveBeenCalled();
  });

  it("releases the device when the PMD service is missing", async () => {
    const fake = makeFakePolar({ failPrimaryService: true });
    await expect(connectPolarPmdSensor({ bluetooth: fake.bluetooth, onFrame: vi.fn() })).rejects.toThrow(/no PMD service/);
    expect(fake.writes).toEqual([]);
    expect(fake.gatt.disconnect).toHaveBeenCalledTimes(1);
  });

  it("releases the device without touching notifications when the data characteristic is missing", async () => {
    const fake = makeFakePolar({ failDataCharacteristic: true });
    await expect(connectPolarPmdSensor({ bluetooth: fake.bluetooth, onFrame: vi.fn() })).rejects.toThrow(
      /no PMD data characteristic/,
    );
    expect(fake.cpChar.stopNotifications).not.toHaveBeenCalled();
    expect(fake.cpChar.removeEventListener).not.toHaveBeenCalled();
    expect(fake.gatt.disconnect).toHaveBeenCalledTimes(1);
  });
});
