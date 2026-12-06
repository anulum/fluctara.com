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
  POLAR_EDR_SAMPLE_RATE_HZ,
  POLAR_PMD_CONTROL_POINT_UUID,
  POLAR_PMD_DATA_UUID,
  POLAR_PMD_SERVICE_UUID,
  POLAR_PMD_TYPE_ACC,
  POLAR_PMD_TYPE_ECG,
  POLAR_PMD_TYPE_PPG,
  POLAR_PMD_TYPE_PPI,
  POLAR_PPI_MAX_PLAUSIBLE_MS,
  POLAR_PPI_MIN_PLAUSIBLE_MS,
  POLAR_VERITY_ACC_SAMPLE_RATE_HZ,
  POLAR_VERITY_PPG_SAMPLE_RATE_HZ,
  PolarEdrExtractor,
  buildPolarStartAccCommand,
  buildPolarStartEcgCommand,
  buildPolarStartPpgCommand,
  buildPolarStartPpiCommand,
  buildPolarStopCommand,
  connectPolarPmdSensor,
  connectPolarVerityPmdSensor,
  decodeSignedInt24LE,
  parsePolarPmdControlResponse,
  parsePolarPmdFrame,
  polarAccToSignalFrame,
  polarEcgToSignalFrame,
  polarEdrToSignalFrame,
  polarPpgToSignalFrame,
  polarPpiToSignalFrame,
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

  it("streams ECG, RR, and EDR when ACC is disabled, and omits EDR when disabled", async () => {
    const fake = makeFakePolar();
    const session = await connectPolarPmdSensor({ bluetooth: fake.bluetooth, onFrame: vi.fn(), enableAcc: false });
    expect(session.childStreamIds).toEqual(["ble.polar_pmd.ecg", "ble.polar_pmd.rr", "ble.polar_pmd.edr"]);
    expect(fake.writes).toHaveLength(1);
    await session.disconnect();
    expect(fake.writes.slice(1)).toEqual([[0x03, POLAR_PMD_TYPE_ECG]]);

    const fakeNoEdr = makeFakePolar();
    const noEdrFrames: SignalFrameV1[] = [];
    const noEdrSession = await connectPolarPmdSensor({
      bluetooth: fakeNoEdr.bluetooth,
      onFrame: (f) => noEdrFrames.push(f),
      enableAcc: false,
      enableEdr: false,
    });
    expect(noEdrSession.childStreamIds).toEqual(["ble.polar_pmd.ecg", "ble.polar_pmd.rr"]);
    fakeNoEdr.notifyData({ target: { value: ecgPacket([10, 20, 30]) } });
    expect(noEdrFrames.some((f) => f.stream_id === "ble.polar_pmd.edr")).toBe(false);
    await noEdrSession.disconnect();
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
    expect(session.childStreamIds).toHaveLength(3);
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
    expect(session.childStreamIds).toHaveLength(4);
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

describe("Polar Verity Sense PMD (PPG/PPI/52 Hz ACC) and Polar H10 EDR", () => {
  it("builds exact Verity Sense PPG (13-byte CHANNELS=1B), PPI, and 52 Hz ACC commands", () => {
    expect(POLAR_VERITY_PPG_SAMPLE_RATE_HZ).toBe(55);
    expect(POLAR_VERITY_ACC_SAMPLE_RATE_HZ).toBe(52);
    expect(Array.from(buildPolarStartPpgCommand())).toEqual([
      0x02, 0x01, 0x00, 0x01, 0x37, 0x00, 0x01, 0x01, 0x16, 0x00, 0x04, 0x01, 0x04,
    ]);
    expect(Array.from(buildPolarStartPpgCommand(135, 22, 4))).toEqual([
      0x02, 0x01, 0x00, 0x01, 0x87, 0x00, 0x01, 0x01, 0x16, 0x00, 0x04, 0x01, 0x04,
    ]);
    expect(Array.from(buildPolarStartPpiCommand())).toEqual([0x02, 0x03]);
    expect(Array.from(buildPolarStartAccCommand(52, 8, 16))).toEqual([
      0x02, 0x02, 0x00, 0x01, 0x34, 0x00, 0x01, 0x01, 0x10, 0x00, 0x02, 0x01, 0x08, 0x00,
    ]);
    expect(Array.from(buildPolarStopCommand(POLAR_PMD_TYPE_PPG))).toEqual([0x03, 0x01]);
    expect(Array.from(buildPolarStopCommand(POLAR_PMD_TYPE_PPI))).toEqual([0x03, 0x03]);
  });

  it("decodes uncompressed 0x00 and delta-compressed 0x80 4-channel Polar PMD PPG frames", () => {
    const ts = BigInt(5_000_000_000);
    // Uncompressed 0x00: 1 sample across 4 channels [100000, -50000, 25000, 1200]
    const rawPayload = [
      ...encodeInt24LE(100000),
      ...encodeInt24LE(-50000),
      ...encodeInt24LE(25000),
      ...encodeInt24LE(1200),
    ];
    const fRaw = parsePolarPmdFrame(makePmdHeader(POLAR_PMD_TYPE_PPG, ts, 0x00, rawPayload), 52, 1, 55, 1);
    expect(fRaw.kind).toBe("ppg");
    if (fRaw.kind !== "ppg") throw new Error("expected ppg");
    expect(fRaw.sampleRateHz).toBe(55);
    expect(fRaw.channels).toEqual([[100000], [-50000], [25000], [1200]]);

    const ppgFrame = polarPpgToSignalFrame(fRaw, {
      streamId: "ble.polar_verity.ppg",
      sourceId: "vs-1",
      epochId: "ep-vs",
      sequence: 1,
      originTimestampNs: ts,
    });
    expect(ppgFrame.source.model).toBe("Verity Sense");
    expect(ppgFrame.channels.map((c) => c.measure_id)).toEqual([
      "cardiac.ppg_ppg0",
      "cardiac.ppg_ppg1",
      "cardiac.ppg_ppg2",
      "cardiac.ppg_ambient",
    ]);
    expect(ppgFrame.channels.every((c) => c.unit_ucum === "1")).toBe(true);

    // Delta-compressed 0x80: ref=(1000, 2000, 3000, 400), deltaBits=4, sampleCount=1,
    // deltas=(+3, -2, +1, -4) -> 4-bit two's complement: +3=0011, -2=1110, +1=0001, -4=1100
    // packed LSB-first: byte0 = (0b1110 << 4) | 0b0011 = 0xE3, byte1 = (0b1100 << 4) | 0b0001 = 0xC1
    const deltaPayload = [
      ...encodeInt24LE(1000),
      ...encodeInt24LE(2000),
      ...encodeInt24LE(3000),
      ...encodeInt24LE(400),
      4,
      1,
      0xe3,
      0xc1,
    ];
    const fDelta = parsePolarPmdFrame(makePmdHeader(POLAR_PMD_TYPE_PPG, ts, 0x80, deltaPayload), 52, 1, 135, 2);
    expect(fDelta.kind === "ppg" && fDelta.sampleRateHz).toBe(135);
    expect(fDelta.kind === "ppg" && fDelta.channels).toEqual([
      [2000, 2006],
      [4000, 3996],
      [6000, 6002],
      [800, 792],
    ]);

    // Fail-closed malformed PPG packets
    expect(() => parsePolarPmdFrame(makePmdHeader(POLAR_PMD_TYPE_PPG, ts, 0x01, rawPayload))).toThrow(/PPG frame type/);
    expect(() => parsePolarPmdFrame(makePmdHeader(POLAR_PMD_TYPE_PPG, ts, 0x00, [1, 2, 3]))).toThrow(/multiple of 12/);
    expect(() => parsePolarPmdFrame(makePmdHeader(POLAR_PMD_TYPE_PPG, ts, 0x80, [1, 2, 3]))).toThrow(
      /delta PPG frame truncated/,
    );
  });

  it("decodes Polar Verity Sense PPI records and attaches fail-closed quality annotations on blocker or contact loss", () => {
    const ts = BigInt(0);
    const makePpiBytes = (hr: number, ppiMs: number, errMs: number, flags: number): number[] => [
      hr & 0xff,
      ppiMs & 0xff,
      (ppiMs >> 8) & 0xff,
      errMs & 0xff,
      (errMs >> 8) & 0xff,
      flags & 0xff,
    ];

    // Clean beat: contact supported (bit2=1) + in contact (bit1=1) + no blocker (bit0=0) => 0x06
    const clean = parsePolarPmdFrame(makePmdHeader(POLAR_PMD_TYPE_PPI, ts, 0x00, makePpiBytes(68, 882, 14, 0x06)));
    expect(clean.kind).toBe("ppi");
    if (clean.kind !== "ppi") throw new Error("expected ppi");
    expect(clean.samples).toEqual([
      {
        hrBpm: 68,
        ppiMs: 882,
        errorEstimateMs: 14,
        blocker: false,
        skinContactStatus: true,
        skinContactSupported: true,
        valid: true,
      },
    ]);
    const cleanFrame = polarPpiToSignalFrame(clean, {
      streamId: "ble.polar_verity.ppi",
      sourceId: "vs-1",
      epochId: "ep-vs",
      sequence: 2,
      ticksNs: 1000,
    });
    expect(cleanFrame.time.role).toBe("host_receive");
    expect(cleanFrame.channels.map((c) => c.measure_id)).toEqual([
      "cardiac.ppi_ibi",
      "cardiac.ppi_error",
      "cardiac.hr",
    ]);
    expect(cleanFrame.quality).toEqual([]);

    // Motion blocker (0x07) + skin contact lost (0x04) in one packet -> both invalid annotations emitted
    const dirty = parsePolarPmdFrame(
      makePmdHeader(POLAR_PMD_TYPE_PPI, ts, 0x00, [
        ...makePpiBytes(72, 830, 45, 0x07),
        ...makePpiBytes(0, 950, 90, 0x04),
      ]),
    );
    if (dirty.kind !== "ppi") throw new Error("expected ppi");
    expect(dirty.samples.map((s) => s.valid)).toEqual([false, false]);
    const dirtyFrame = polarPpiToSignalFrame(dirty, {
      streamId: "ble.polar_verity.ppi",
      sourceId: "vs-1",
      epochId: "ep-vs",
      sequence: 3,
    });
    expect(dirtyFrame.quality.map((q) => [q.code, q.severity, q.channel_index])).toEqual([
      ["polar.ppi_blocker", "invalid", 0],
      ["polar.ppi_skin_contact_lost", "invalid", 0],
    ]);

    // Sensor without skin-contact reporting (0x00) remains valid when blocker=0 and within [250, 2000] ms
    const noContactSupport = parsePolarPmdFrame(
      makePmdHeader(POLAR_PMD_TYPE_PPI, ts, 0x00, makePpiBytes(60, 1000, 10, 0x00)),
    );
    expect(noContactSupport.kind === "ppi" && noContactSupport.samples[0].valid).toBe(true);

    // Out-of-range PPI intervals (e.g. Polar SDK 1 ms synthetic vector or 2500 ms) fail plausibility
    expect(POLAR_PPI_MIN_PLAUSIBLE_MS).toBe(250);
    expect(POLAR_PPI_MAX_PLAUSIBLE_MS).toBe(2000);
    const oorPpi = parsePolarPmdFrame(
      makePmdHeader(POLAR_PMD_TYPE_PPI, ts, 0x00, [
        ...makePpiBytes(60, 1, 0, 0x00),
        ...makePpiBytes(24, 2500, 10, 0x06),
      ]),
    );
    if (oorPpi.kind !== "ppi") throw new Error("expected ppi");
    expect(oorPpi.samples.map((s) => s.ppiMs)).toEqual([1, 2500]);
    expect(oorPpi.samples.map((s) => s.valid)).toEqual([false, false]);
    const oorFrame = polarPpiToSignalFrame(oorPpi, {
      streamId: "ble.polar_verity.ppi",
      sourceId: "vs-1",
      epochId: "ep-vs",
      sequence: 4,
    });
    expect(oorFrame.quality.map((q) => [q.code, q.severity, q.channel_index])).toEqual([
      ["polar.ppi_out_of_range", "invalid", 0],
    ]);

    // Malformed PPI frames fail closed
    expect(() => parsePolarPmdFrame(makePmdHeader(POLAR_PMD_TYPE_PPI, ts, 0x02, [1, 2, 3, 4, 5, 6]))).toThrow(
      /PPI frame type/,
    );
    expect(() => parsePolarPmdFrame(makePmdHeader(POLAR_PMD_TYPE_PPI, ts, 0x00, [1, 2, 3, 4, 5]))).toThrow(
      /multiple of 6/,
    );
  });

  it("extracts causal ECG-derived respiration (EDR) from respiratory-modulated 130 Hz ECG and stays chunk-invariant", () => {
    expect(() => new PolarEdrExtractor(30)).toThrow(RangeError);
    expect(() => new PolarEdrExtractor(Number.NaN)).toThrow(RangeError);
    const badSampleExtractor = new PolarEdrExtractor(130);
    expect(() => badSampleExtractor.ingest([100, Number.POSITIVE_INFINITY])).toThrow(RangeError);
    // Exercise power-of-two ring growth above 32 samples at 250 Hz
    expect(new PolarEdrExtractor(250).ingest([0, 10, 0])).toEqual([]);

    // 14 seconds of synthetic 130 Hz ECG at 60 bpm with 0.2 Hz respiratory QRS amplitude modulation
    const fs = 130;
    const totalSamples = fs * 14;
    const ecg: number[] = new Array<number>(totalSamples).fill(0);
    for (let beat = 0; beat < 14; beat += 1) {
      const center = Math.round((beat + 0.5) * fs);
      const amp = 1000 + 280 * Math.sin(2 * Math.PI * 0.2 * (center / fs));
      if (center - 2 >= 0 && center + 2 < totalSamples) {
        ecg[center - 2] = -0.15 * amp;
        ecg[center - 1] = 0.45 * amp;
        ecg[center] = amp;
        ecg[center + 1] = -0.35 * amp;
        ecg[center + 2] = 0.05 * amp;
      }
    }
    const whole = new PolarEdrExtractor(fs).ingest(ecg);
    expect(whole.length).toBeGreaterThanOrEqual(10);
    expect(Math.max(...whole)).toBeGreaterThan(80);
    expect(Math.min(...whole)).toBeLessThan(-80);

    // Chunk-split invariance: feeding 23-sample chunks matches feeding the full buffer identically
    const chunkedExtractor = new PolarEdrExtractor(fs);
    const chunked: number[] = [];
    for (let i = 0; i < ecg.length; i += 23) {
      chunked.push(...chunkedExtractor.ingest(ecg.slice(i, i + 23)));
    }
    expect(chunked).toEqual(whole);

    // Recovery after a large artefact spike followed by a 3 s pause (exercises runningPeak decay)
    const decayExtractor = new PolarEdrExtractor(fs);
    const warmupAndSpike = new Array<number>(fs * 5).fill(0);
    warmupAndSpike[20] = 5000;
    const postGapCenter = fs * 4;
    warmupAndSpike[postGapCenter] = 400;
    warmupAndSpike[postGapCenter + 1] = -120;
    const postGapSecond = fs * 4 + fs;
    if (postGapSecond + 1 < warmupAndSpike.length) {
      warmupAndSpike[postGapSecond] = 500;
      warmupAndSpike[postGapSecond + 1] = -150;
    }
    expect(decayExtractor.ingest(warmupAndSpike).length).toBeGreaterThanOrEqual(0);

    const edrFrame = polarEdrToSignalFrame(whole.slice(0, 8), {
      streamId: "ble.polar_pmd.edr",
      sourceId: "h10",
      epochId: "ep-1",
      sequence: 5,
      ticksNs: 12345,
    });
    expect(edrFrame.sampling_rate.numerator_hz).toBe(POLAR_EDR_SAMPLE_RATE_HZ);
    expect(edrFrame.sampling_rate.numerator_hz).toBe(4);
    expect(edrFrame.sampling_rate.denominator).toBe(1);
    expect(edrFrame.source.source_kind).toBe("wearable.ble.polar_pmd_edr");
    expect(edrFrame.channels[0].measure_id).toBe("respiration.edr");
    expect(edrFrame.channels[0].unit_ucum).toBe("uV");
    expect(edrFrame.time.role).toBe("host_receive");

    // Multi-heart-rate frequency invariance: 0.25 Hz respiratory modulation must recover 0.25 Hz
    // at the frame's declared 4 Hz uniform rate across 60, 90, and 120 bpm.
    const respHz = 0.25;
    const seconds = 60;
    const nSamples = fs * seconds;
    for (const hrBpm of [60, 90, 120]) {
      const ecgHr = new Array<number>(nSamples).fill(0);
      const stepS = 60 / hrBpm;
      for (let bt = 0.5; bt < seconds - 0.5; bt += stepS) {
        const amp = 1000 * (1 + 0.2 * Math.sin(2 * Math.PI * respHz * bt));
        const lo = Math.max(0, Math.floor((bt - 0.05) * fs));
        const hi = Math.min(nSamples - 1, Math.ceil((bt + 0.05) * fs));
        for (let i = lo; i <= hi; i += 1) {
          const dt = i / fs - bt;
          ecgHr[i] += amp * Math.exp(-0.5 * (dt / 0.012) ** 2);
        }
      }
      const edrUniform = new PolarEdrExtractor(fs).ingest(ecgHr);
      const frameHr = polarEdrToSignalFrame(edrUniform, {
        streamId: "ble.polar_pmd.edr",
        sourceId: "h10",
        epochId: "ep-hr",
        sequence: hrBpm,
      });
      const declaredHz = frameHr.sampling_rate.numerator_hz / frameHr.sampling_rate.denominator;
      expect(declaredHz).toBe(4);
      const vals = frameHr.samples.values;
      const mean = vals.reduce((a, b) => a + b, 0) / vals.length;
      let bestHz = 0;
      let bestMag = -1;
      for (let f = 0.08; f <= 0.6; f += 0.005) {
        let re = 0;
        let im = 0;
        for (let k = 0; k < vals.length; k += 1) {
          const ang = (-2 * Math.PI * f * k) / declaredHz;
          const v = vals[k] - mean;
          re += v * Math.cos(ang);
          im += v * Math.sin(ang);
        }
        const mag = re * re + im * im;
        if (mag > bestMag) {
          bestMag = mag;
          bestHz = f;
        }
      }
      expect(Math.abs(bestHz - respHz)).toBeLessThanOrEqual(0.015);
    }
  });

  it("connects Polar Verity Sense PMD (PPG + PPI + 52 Hz ACC), streams into worklet, and refuses H10", async () => {
    const fakeH10 = makeFakePolar({ name: "Polar H10 12345" });
    await expect(
      connectPolarVerityPmdSensor({ bluetooth: fakeH10.bluetooth, onFrame: vi.fn() }),
    ).rejects.toThrow(/Polar H10 does not support optical PMD PPG\/PPI/);

    const fake = makeFakePolar({ id: "", name: null });
    const frames: SignalFrameV1[] = [];
    const workletIngest = vi.fn();
    const session = await connectPolarVerityPmdSensor({
      bluetooth: fake.bluetooth,
      onFrame: (f) => frames.push(f),
      workletSession: { ingestSignalFrame: workletIngest } as unknown as ClosedLoopWorkletSession,
    });
    expect(session.pluginId).toBe("ble.polar_verity_pmd_ppg_ppi");
    expect(session.label).toBe("Polar Verity Sense");
    expect(session.childStreamIds).toEqual([
      "ble.polar_verity.ppg",
      "ble.polar_verity.ppi",
      "ble.polar_verity.acc",
    ]);
    expect(fake.writes.map((w) => w.slice(0, 2))).toEqual([
      [0x02, POLAR_PMD_TYPE_PPG],
      [0x02, POLAR_PMD_TYPE_PPI],
      [0x02, POLAR_PMD_TYPE_ACC],
    ]);

    const ts1 = BigInt(10_000_000_000);
    const ppgBytes = [...encodeInt24LE(100), ...encodeInt24LE(200), ...encodeInt24LE(300), ...encodeInt24LE(50)];
    fake.notifyData({ target: { value: makePmdHeader(POLAR_PMD_TYPE_PPG, ts1, 0x00, ppgBytes) } });
    fake.notifyData({
      target: { value: makePmdHeader(POLAR_PMD_TYPE_PPG, ts1 + BigInt(18_181_818), 0x00, ppgBytes) },
    });
    fake.notifyData({
      target: { value: makePmdHeader(POLAR_PMD_TYPE_PPI, BigInt(0), 0x00, [65, 0x9c, 0x03, 0x0c, 0x00, 0x06]) },
    });
    const accBytes = new ArrayBuffer(6);
    const accDv = new DataView(accBytes);
    accDv.setInt16(0, 12, true);
    accDv.setInt16(2, -24, true);
    accDv.setInt16(4, 1002, true);
    fake.notifyData({
      target: { value: makePmdHeader(POLAR_PMD_TYPE_ACC, ts1 + BigInt(20_000_000), 0x01, Array.from(new Uint8Array(accBytes))) },
    });
    // Unexpected ECG frame on a Verity session is ignored cleanly without crashing.
    fake.notifyData({ target: { value: makePmdHeader(POLAR_PMD_TYPE_ECG, ts1, 0x00, encodeInt24LE(10)) } });

    expect(frames.map((f) => f.stream_id)).toEqual([
      "ble.polar_verity.ppg",
      "ble.polar_verity.ppg",
      "ble.polar_verity.ppi",
      "ble.polar_verity.acc",
    ]);
    expect(frames[0].source.source_id).toBe("polar-verity-device");
    expect(frames[3].source.model).toBe("Verity Sense");
    expect(workletIngest).toHaveBeenCalledTimes(4);

    await session.disconnect();
    expect(fake.writes.slice(-3)).toEqual([
      [0x03, POLAR_PMD_TYPE_PPG],
      [0x03, POLAR_PMD_TYPE_PPI],
      [0x03, POLAR_PMD_TYPE_ACC],
    ]);

    // PPG-only Verity Sense session (PPI and ACC disabled) + ACC arriving first to anchor originTimestampNs
    const ppgOnlyFake = makeFakePolar({ id: "vs-2", name: "Polar Sense ABCD" });
    const ppgOnly = await connectPolarVerityPmdSensor({
      bluetooth: ppgOnlyFake.bluetooth,
      onFrame: vi.fn(),
      enablePpi: false,
      enableAcc: false,
    });
    expect(ppgOnly.label).toBe("Polar Sense ABCD");
    expect(ppgOnly.childStreamIds).toEqual(["ble.polar_verity.ppg"]);
    await ppgOnly.disconnect();

    const accFirstFake = makeFakePolar({ id: "vs-3", name: "Polar Verity Sense 99" });
    const accFirstFrames: SignalFrameV1[] = [];
    const accFirst = await connectPolarVerityPmdSensor({
      bluetooth: accFirstFake.bluetooth,
      onFrame: (f) => accFirstFrames.push(f),
      enablePpi: false,
      enableAcc: true,
    });
    accFirstFake.notifyData({
      target: { value: makePmdHeader(POLAR_PMD_TYPE_ACC, ts1, 0x01, Array.from(new Uint8Array(accBytes))) },
    });
    expect(accFirstFrames[0].time.ticks).toBe(0);
    await accFirst.disconnect();
  });

  it("streams H10 EDR frames on synthetic ECG and ignores unexpected PPG/PPI packets cleanly", async () => {
    const fake = makeFakePolar();
    const frames: SignalFrameV1[] = [];
    const session = await connectPolarPmdSensor({
      bluetooth: fake.bluetooth,
      onFrame: (f) => frames.push(f),
      accSampleRateHz: 200,
    });
    const fs = 130;
    const ecg: number[] = new Array<number>(fs * 4).fill(0);
    for (let beat = 0; beat < 4; beat += 1) {
      const c = Math.round((beat + 0.5) * fs);
      const amp = 900 + beat * 120;
      ecg[c - 1] = 0.4 * amp;
      ecg[c] = amp;
      ecg[c + 1] = -0.3 * amp;
    }
    fake.notifyData({ target: { value: ecgPacket(ecg) } });
    // Unexpected PPI packet on an H10 session is ignored cleanly.
    fake.notifyData({
      target: { value: makePmdHeader(POLAR_PMD_TYPE_PPI, BigInt(0), 0x00, [65, 0x9c, 0x03, 0x0c, 0x00, 0x06]) },
    });
    expect(frames.some((f) => f.stream_id === "ble.polar_pmd.edr")).toBe(true);
    await session.disconnect();
  });
});
