// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Muse 2/S 0xFE8D 12-bit EEG, 24-bit PPG, 52 Hz IMU & signal-derived contact quality tests
import { describe, expect, it, vi } from "vitest";
import type { ClosedLoopWorkletSession } from "@/lib/closedloop-worklet-engine";
import type { BleCharacteristicLike, NavigatorBluetoothLike, SignalFrameV1 } from "@/lib/sensor-bus";
import {
  MUSE_ACC_SCALE_G_PER_LSB,
  MUSE_CONTROL_CHAR_UUID,
  MUSE_EEG_CHAR_UUIDS,
  MUSE_EEG_OFFSET_COUNTS,
  MUSE_EEG_SCALE_UV_PER_LSB,
  MUSE_GYRO_SCALE_DPS_PER_LSB,
  MUSE_IMU_CHAR_UUIDS,
  MUSE_PPG_CHAR_UUIDS,
  MUSE_SERVICE_UUID,
  MusePacketLossTracker,
  assessMuseElectrodeContact,
  connectMuseBleSensor,
  encodeMuseCommand,
  museEegToSignalFrame,
  museImuToSignalFrame,
  musePpgToSignalFrame,
  parseMuseEegPacket,
  parseMuseImuPacket,
  parseMusePpgPacket,
} from "./muse-ble";

function packMuseEegPacket(packetIndex: number, raw12: readonly number[]): DataView {
  if (raw12.length !== 12) throw new Error("expected 12 samples");
  const buf = new ArrayBuffer(20);
  const view = new DataView(buf);
  view.setUint16(0, packetIndex, false);
  for (let i = 0; i < 6; i += 1) {
    const s0 = raw12[i * 2] & 0xfff;
    const s1 = raw12[i * 2 + 1] & 0xfff;
    const off = 2 + i * 3;
    view.setUint8(off, (s0 >> 4) & 0xff);
    view.setUint8(off + 1, ((s0 & 0x0f) << 4) | ((s1 >> 8) & 0x0f));
    view.setUint8(off + 2, s1 & 0xff);
  }
  return view;
}

function packMusePpgPacket(packetIndex: number, raw24: readonly number[]): DataView {
  if (raw24.length !== 6) throw new Error("expected 6 PPG samples");
  const buf = new ArrayBuffer(20);
  const view = new DataView(buf);
  view.setUint16(0, packetIndex, false);
  for (let i = 0; i < 6; i += 1) {
    const v = raw24[i] >>> 0;
    const off = 2 + i * 3;
    view.setUint8(off, (v >> 16) & 0xff);
    view.setUint8(off + 1, (v >> 8) & 0xff);
    view.setUint8(off + 2, v & 0xff);
  }
  return view;
}

function packMuseImuPacket(packetIndex: number, triplets: ReadonlyArray<readonly [number, number, number]>): DataView {
  const buf = new ArrayBuffer(20);
  const view = new DataView(buf);
  view.setUint16(0, packetIndex, false);
  for (let i = 0; i < 3; i += 1) {
    const off = 2 + i * 6;
    view.setInt16(off, triplets[i][0], false);
    view.setInt16(off + 2, triplets[i][1], false);
    view.setInt16(off + 4, triplets[i][2], false);
  }
  return view;
}

describe("Muse 2/S command encoder and 20-byte binary decoders", () => {
  it("encodes length-prefixed ASCII control commands and refuses empty/overlong commands", () => {
    expect(Array.from(encodeMuseCommand("p50"))).toEqual([4, 0x70, 0x35, 0x30, 0x0a]);
    expect(Array.from(encodeMuseCommand("p21"))).toEqual([4, 0x70, 0x32, 0x31, 0x0a]);
    expect(Array.from(encodeMuseCommand("d"))).toEqual([2, 0x64, 0x0a]);
    expect(() => encodeMuseCommand("")).toThrow(/1\.\.16/);
    expect(() => encodeMuseCommand("x".repeat(17))).toThrow(/1\.\.16/);
  });

  it("unpacks 12-bit big-endian Muse EEG packets to exact µV calibration vectors", () => {
    const raw12 = [0, 1024, 2048, 3072, 4095, 2100, 1996, 2048, 2248, 1848, 2060, 2036];
    const parsed = parseMuseEegPacket(packMuseEegPacket(0x1234, raw12), "af7");
    expect(parsed.packetIndex).toBe(0x1234);
    expect(parsed.channel).toBe("af7");
    expect(parsed.samplesUv).toHaveLength(12);
    for (let i = 0; i < 12; i += 1) {
      const expected = (raw12[i] - MUSE_EEG_OFFSET_COUNTS) * MUSE_EEG_SCALE_UV_PER_LSB;
      expect(parsed.samplesUv[i]).toBeCloseTo(expected, 10);
    }
    expect(parsed.samplesUv[0]).toBe(-1000);
    expect(parsed.samplesUv[2]).toBe(0);
    expect(parsed.samplesUv[4]).toBeCloseTo(999.51171875, 8);
    expect(() => parseMuseEegPacket(new DataView(new ArrayBuffer(19)), "tp9")).toThrow(/20 bytes/);
  });

  it("unpacks 24-bit unsigned big-endian 64 Hz Muse PPG packets accurately", () => {
    const raw24 = [0x000001, 0x123456, 0x7fffff, 0x800000, 0xabcdef, 0xffffff];
    const parsed = parseMusePpgPacket(packMusePpgPacket(42, raw24), "ppg2");
    expect(parsed.packetIndex).toBe(42);
    expect(parsed.channel).toBe("ppg2");
    expect(parsed.samplesRaw24).toEqual(raw24);
    expect(() => parseMusePpgPacket(new DataView(new ArrayBuffer(18)), "ppg1")).toThrow(/20 bytes/);
  });

  it("unpacks 52 Hz Muse ACC and GYRO 16-bit signed big-endian packets accurately", () => {
    const triplets: ReadonlyArray<readonly [number, number, number]> = [
      [16384, -8192, 0],
      [100, -200, 300],
      [-32768, 32767, 1000],
    ];
    const acc = parseMuseImuPacket(packMuseImuPacket(7, triplets), "acc");
    expect(acc.axes[0][0]).toBeCloseTo(16384 * MUSE_ACC_SCALE_G_PER_LSB, 6);
    expect(acc.axes[1][0]).toBeCloseTo(-8192 * MUSE_ACC_SCALE_G_PER_LSB, 6);

    const gyro = parseMuseImuPacket(packMuseImuPacket(8, triplets), "gyro");
    expect(gyro.axes[0][0]).toBeCloseTo(16384 * MUSE_GYRO_SCALE_DPS_PER_LSB, 5);
    expect(() => parseMuseImuPacket(new DataView(new ArrayBuffer(10)), "acc")).toThrow(/20 bytes/);
  });

  it("cleans up earlier GATT subscriptions when mid-startup subscription fails", async () => {
    let calls = 0;
    const stopSpy = vi.fn().mockResolvedValue(undefined);
    const disconnectSpy = vi.fn();
    const btMock = {
      requestDevice: async () => ({
        id: "muse-fail",
        name: "Muse 2",
        gatt: {
          connected: true,
          connect: async () => ({
            getPrimaryService: async () => ({
              getCharacteristic: async () => {
                calls += 1;
                return {
                  startNotifications: async function () {
                    if (calls === 4) {
                      throw new Error("GATT subscribe failed on AF8");
                    }
                    return this;
                  },
                  stopNotifications: stopSpy,
                  writeValueWithoutResponse: vi.fn().mockResolvedValue(undefined),
                  addEventListener: vi.fn(),
                  removeEventListener: vi.fn(),
                };
              },
            }),
          }),
          disconnect: disconnectSpy,
        },
      }),
    };
    await expect(
      connectMuseBleSensor({
        bluetooth: btMock,
        onFrame: vi.fn(),
      }),
    ).rejects.toThrow("GATT subscribe failed on AF8");
    expect(stopSpy).toHaveBeenCalled();
    expect(disconnectSpy).toHaveBeenCalledTimes(1);
  });
});

describe("Muse packet-loss tracking, signal-derived electrode contact quality & WebBluetooth session", () => {
  it("tracks wrap-around 16-bit sequence numbers and detects genuine packet drops", () => {
    const tracker = new MusePacketLossTracker();
    expect(tracker.observe(65534)).toBe(0);
    expect(tracker.observe(65535)).toBe(0);
    expect(tracker.observe(0)).toBe(0); // clean wrap-around, 0 drops
    expect(tracker.observe(4)).toBe(3); // packets 1, 2, 3 missing
    expect(tracker.totalDropped()).toBe(3);
  });

  it("derives electrode contact quality from EEG amplitude/variance statistics without assuming GATT HSI", () => {
    const good = assessMuseElectrodeContact([-18, -10, 5, 14, 22, 9, -6, -15, -20, -4, 11, 19]);
    expect(good.state).toBe("good");
    expect(good.annotation.severity).toBe("information");
    expect(good.annotation.detail).toBe("electrode contact good");

    const marginal = assessMuseElectrodeContact([-140, 130, -120, 110, -100, 95, -90, 85, -135, 125, -110, 105]);
    expect(marginal.state).toBe("marginal");
    expect(marginal.annotation.severity).toBe("warning");

    const dropped = assessMuseElectrodeContact([-18, -10, 5, 14, 22, 9, -6, -15, -20, -4, 11, 19], 0, 2);
    expect(dropped.state).toBe("marginal");
    expect(dropped.annotation.code).toBe("eeg.packet_loss");

    const flatline = assessMuseElectrodeContact(new Array(12).fill(0));
    expect(flatline.state).toBe("lost");
    expect(flatline.annotation.severity).toBe("invalid");
    expect(flatline.annotation.code).toBe("eeg.electrode_contact_lost");

    const railed = assessMuseElectrodeContact([999.5, -1000, 999.5, -1000, 0, 0, 0, 0, 0, 0, 0, 0]);
    expect(railed.state).toBe("lost");
    expect(railed.annotation.detail).toContain("railed");

    const empty = assessMuseElectrodeContact([]);
    expect(empty.state).toBe("lost");
  });

  it("streams p50 EEG, 24-bit PPG, IMU and drives ControlTrustGate hold on electrode contact loss", async () => {
    const listeners = new Map<string, (ev: Event) => void>();
    const writes: number[][] = [];
    const makeChar = (uuid: string): BleCharacteristicLike => {
      const c: BleCharacteristicLike = {
        startNotifications: vi.fn(async () => c),
        stopNotifications: vi.fn(async () => c),
        addEventListener: vi.fn((_, cb) => { listeners.set(uuid, cb); }),
        removeEventListener: vi.fn(),
        writeValueWithoutResponse: vi.fn(async (buf: BufferSource) => {
          const u8 = buf instanceof Uint8Array ? buf : new Uint8Array(buf as ArrayBuffer);
          writes.push(Array.from(u8));
        }),
      };
      return c;
    };
    const chars = new Map<string, BleCharacteristicLike>();
    const allUuids = [
      MUSE_CONTROL_CHAR_UUID,
      ...Object.values(MUSE_EEG_CHAR_UUIDS),
      ...Object.values(MUSE_PPG_CHAR_UUIDS),
      ...Object.values(MUSE_IMU_CHAR_UUIDS),
    ];
    for (const u of allUuids) chars.set(u, makeChar(u));

    const disconnect = vi.fn();
    const bluetooth: NavigatorBluetoothLike = {
      requestDevice: vi.fn(async () => ({
        id: "muse-s-01",
        name: "MuseS-1234",
        gatt: {
          connected: true,
          connect: async () => ({
            getPrimaryService: async (svc: number | string) => {
              expect(svc).toBe(MUSE_SERVICE_UUID);
              return {
                getCharacteristic: async (u: number | string) => chars.get(String(u))!,
              };
            },
          }),
          disconnect,
        },
      })),
    };

    const frames: SignalFrameV1[] = [];
    const contactLosses: Array<{ ch: string; detail: string }> = [];
    const errors: Error[] = [];
    const ingestSignalFrame = vi.fn();
    const workletSession = { ingestSignalFrame } as unknown as ClosedLoopWorkletSession;

    const session = await connectMuseBleSensor({
      bluetooth,
      preset: "p50",
      includeAux: true,
      workletSession,
      onFrame: (f) => frames.push(f),
      onContactLoss: (ch, detail) => contactLosses.push({ ch, detail }),
      onError: (e) => errors.push(e),
    });

    // Sent halt ("h"), preset ("p50"), start ("d").
    expect(writes.slice(0, 3)).toEqual([
      Array.from(encodeMuseCommand("h")),
      Array.from(encodeMuseCommand("p50")),
      Array.from(encodeMuseCommand("d")),
    ]);

    // Deliver clean EEG packet on AF7 -> severity information.
    const cleanRaw = [2010, 2030, 2060, 2080, 2070, 2040, 2020, 2005, 2015, 2050, 2075, 2055];
    listeners.get(MUSE_EEG_CHAR_UUIDS.af7)!({
      target: { value: packMuseEegPacket(1, cleanRaw) },
    } as unknown as Event);

    // Deliver railed contact-loss packet on AF7 with packet jump (seq 1 -> 5 = 3 dropped).
    const railedRaw = [4095, 0, 4095, 0, 4095, 0, 4095, 0, 4095, 0, 4095, 0];
    listeners.get(MUSE_EEG_CHAR_UUIDS.af7)!({
      target: { value: packMuseEegPacket(5, railedRaw) },
    } as unknown as Event);

    // Deliver 24-bit PPG packet on PPG2 and 52 Hz IMU packet on ACC.
    listeners.get(MUSE_PPG_CHAR_UUIDS.ppg2)!({
      target: { value: packMusePpgPacket(10, [100000, 100250, 100500, 100300, 100100, 100050]) },
    } as unknown as Event);
    listeners.get(MUSE_IMU_CHAR_UUIDS.acc)!({
      target: { value: packMuseImuPacket(11, [[100, -50, 16384], [102, -48, 16380], [99, -52, 16390]]) },
    } as unknown as Event);
    // Malformed packets report errors without crashing.
    listeners.get(MUSE_EEG_CHAR_UUIDS.tp9)!({ target: { value: new DataView(new ArrayBuffer(5)) } } as unknown as Event);
    listeners.get(MUSE_PPG_CHAR_UUIDS.ppg1)!({ target: { value: new DataView(new ArrayBuffer(5)) } } as unknown as Event);
    listeners.get(MUSE_IMU_CHAR_UUIDS.gyro)!({ target: { value: new DataView(new ArrayBuffer(5)) } } as unknown as Event);

    expect(contactLosses).toHaveLength(1);
    expect(contactLosses[0].ch).toBe("af7");
    const railedFrame = frames.find((f) => f.quality.some((q) => q.severity === "invalid"));
    expect(railedFrame).toBeDefined();
    expect(railedFrame?.missing).toEqual([]);
    expect(railedFrame?.quality.some((q) => q.code === "transport.packet_loss" && q.detail?.includes("3 packets"))).toBe(true);
    expect(ingestSignalFrame).toHaveBeenCalledWith(railedFrame);
    expect(frames.some((f) => f.channels[0].measure_id === "cardiac.ppg_ppg2")).toBe(true);
    expect(frames.some((f) => f.channels[0].measure_id === "motion.acc_x")).toBe(true);
    expect(errors).toHaveLength(3);

    // Standalone builders cover all fields cleanly.
    const fEeg = museEegToSignalFrame(parseMuseEegPacket(packMuseEegPacket(1, cleanRaw), "tp9"), {
      streamId: "s", sourceId: "m", epochId: "e", sequence: 1,
    });
    expect(fEeg.sampling_rate.numerator_hz).toBe(256);
    const fPpg = musePpgToSignalFrame(parseMusePpgPacket(packMusePpgPacket(1, [1, 2, 3, 4, 5, 6]), "ppg3"), {
      streamId: "s", sourceId: "m", epochId: "e", sequence: 2,
    });
    expect(fPpg.sampling_rate.numerator_hz).toBe(64);
    const fImu = museImuToSignalFrame(parseMuseImuPacket(packMuseImuPacket(1, [[1, 2, 3], [4, 5, 6], [7, 8, 9]]), "gyro"), {
      streamId: "s", sourceId: "m", epochId: "e", sequence: 3,
    });
    expect(fImu.sampling_rate.numerator_hz).toBe(52);

    await session.disconnect();
    expect(writes.at(-1)).toEqual(Array.from(encodeMuseCommand("h")));
    expect(disconnect).toHaveBeenCalledTimes(1);

    await expect(
      connectMuseBleSensor({
        bluetooth: { requestDevice: async () => ({ id: "no-gatt", gatt: null }) },
        onFrame: vi.fn(),
      }),
    ).rejects.toThrow(/GATT server/);
  });
});

/** Options of the fake Muse headband below. */
interface FakeMuseOptions {
  id?: string;
  name?: string | null;
  write?: "withoutResponse" | "withResponse" | "none";
  failPrimaryService?: boolean;
  stopRejects?: boolean;
}

/** A fake Muse 2/S headband whose characteristics notify like the real 0xFE8D service. */
function makeFakeMuse(options: FakeMuseOptions = {}) {
  const commands: string[] = [];
  const listeners = new Map<string, (ev: Event) => void>();
  const chars = new Map<string, BleCharacteristicLike>();
  const write = vi.fn(async (buf: BufferSource) => {
    const u8 = buf instanceof Uint8Array ? buf : new Uint8Array(buf as ArrayBuffer);
    commands.push(String.fromCharCode(...u8.slice(1, u8[0])));
  });
  const writeMode = options.write ?? "withoutResponse";
  const characteristic = (uuid: string): BleCharacteristicLike => {
    const existing = chars.get(uuid);
    if (existing) return existing;
    const created: BleCharacteristicLike = {
      startNotifications: vi.fn(async () => created),
      stopNotifications: vi.fn(async () => {
        if (options.stopRejects) throw new Error("stop notifications failed");
        return created;
      }),
      addEventListener: vi.fn((_: string, cb: (ev: Event) => void) => {
        listeners.set(uuid, cb);
      }),
      removeEventListener: vi.fn(),
      value: null,
      ...(uuid === MUSE_CONTROL_CHAR_UUID && writeMode === "withoutResponse" ? { writeValueWithoutResponse: write } : {}),
      ...(uuid === MUSE_CONTROL_CHAR_UUID && writeMode === "withResponse" ? { writeValue: write } : {}),
    };
    chars.set(uuid, created);
    return created;
  };
  const gatt = {
    connected: true,
    connect: vi.fn(async () => ({
      getPrimaryService: vi.fn(async () => {
        if (options.failPrimaryService) throw new Error("no Muse service");
        return { getCharacteristic: vi.fn(async (uuid: number | string) => characteristic(String(uuid))) };
      }),
    })),
    disconnect: vi.fn(() => {
      gatt.connected = false;
    }),
  };
  let radioDrop: (() => void) | null = null;
  const device = {
    id: options.id ?? "muse-s-01",
    name: options.name === undefined ? "Muse-S 1234" : options.name,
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
    commands,
    chars,
    notify: (uuid: string, ev: unknown) => listeners.get(uuid)?.(ev as Event),
    dropRadio: () => radioDrop?.(),
  };
}

const NOISY_EEG = [2000, 2100, 1990, 2110, 2005, 2095, 1995, 2105, 2010, 2090, 2000, 2100];

describe("Muse session edge cases", () => {
  it("names the reason a signal counts as lost contact", () => {
    expect(assessMuseElectrodeContact(new Array(12).fill(3)).annotation.detail).toBe("electrode flatline");
    const saturated = assessMuseElectrodeContact([-300, 300, -300, 300, -300, 300, -300, 300, -300, 300, -300, 300]);
    expect(saturated.state).toBe("lost");
    expect(saturated.annotation.detail).toBe("high-impedance saturation");
  });

  it("writes control commands with response when write-without-response is unavailable", async () => {
    const fake = makeFakeMuse({ write: "withResponse" });
    const session = await connectMuseBleSensor({ bluetooth: fake.bluetooth, onFrame: vi.fn() });
    expect(fake.commands).toEqual(["h", "p50", "d"]);
    await session.disconnect();
    expect(fake.commands.at(-1)).toBe("h");
  });

  it("refuses a control characteristic without writes and releases the headband", async () => {
    const fake = makeFakeMuse({ write: "none" });
    await expect(connectMuseBleSensor({ bluetooth: fake.bluetooth, onFrame: vi.fn() })).rejects.toThrow(
      /does not support writes/,
    );
    expect(fake.chars.get(MUSE_EEG_CHAR_UUIDS.tp9)?.stopNotifications).toHaveBeenCalledTimes(1);
    expect(fake.gatt.disconnect).toHaveBeenCalledTimes(1);
  });

  it("subscribes to EEG alone with preset p21 and IMU switched off", async () => {
    const fake = makeFakeMuse();
    const session = await connectMuseBleSensor({
      bluetooth: fake.bluetooth,
      onFrame: vi.fn(),
      preset: "p21",
      includeImu: false,
    });
    expect(session.childStreamIds).toEqual(["ble.muse.eeg.tp9", "ble.muse.eeg.af7", "ble.muse.eeg.af8", "ble.muse.eeg.tp10"]);
    expect(fake.chars.has(MUSE_PPG_CHAR_UUIDS.ppg1)).toBe(false);
    expect(fake.chars.has(MUSE_IMU_CHAR_UUIDS.acc)).toBe(false);
    expect(fake.commands).toEqual(["h", "p21", "d"]);
    await session.disconnect();
  });

  it("falls back to a generic source id and label for an unnamed headband", async () => {
    const fake = makeFakeMuse({ id: "", name: null });
    const frames: SignalFrameV1[] = [];
    const session = await connectMuseBleSensor({ bluetooth: fake.bluetooth, onFrame: (f) => frames.push(f) });
    expect(session.label).toBe("Muse 2/S");
    fake.notify(MUSE_EEG_CHAR_UUIDS.tp9, { target: { value: packMuseEegPacket(1, NOISY_EEG) } });
    expect(frames[0].source.source_id).toBe("muse-ble-device");
    await session.disconnect();
  });

  it("reads each stream's value from its characteristic when the event carries none, and skips empty events", async () => {
    const fake = makeFakeMuse();
    const frames: SignalFrameV1[] = [];
    const session = await connectMuseBleSensor({ bluetooth: fake.bluetooth, onFrame: (f) => frames.push(f) });
    const sources: Array<[string, DataView]> = [
      [MUSE_EEG_CHAR_UUIDS.af7, packMuseEegPacket(1, NOISY_EEG)],
      [MUSE_PPG_CHAR_UUIDS.ppg2, packMusePpgPacket(1, [100, 200, 300, 400, 500, 600])],
      [MUSE_IMU_CHAR_UUIDS.gyro, packMuseImuPacket(1, [[1, 2, 3], [4, 5, 6], [7, 8, 9]])],
    ];
    for (const [uuid] of sources) fake.notify(uuid, { target: null });
    expect(frames).toEqual([]);
    for (const [uuid, view] of sources) {
      fake.chars.get(uuid)!.value = view;
      fake.notify(uuid, { target: null });
    }
    expect(frames.map((f) => f.stream_id)).toEqual(["ble.muse.eeg.af7", "ble.muse.ppg2", "ble.muse.gyro"]);
    await session.disconnect();
  });

  it("emits a lost-contact frame without a contact handler and reports non-Error failures per stream", async () => {
    const fake = makeFakeMuse();
    const frames: SignalFrameV1[] = [];
    const quiet = await connectMuseBleSensor({ bluetooth: fake.bluetooth, onFrame: (f) => frames.push(f) });
    fake.notify(MUSE_EEG_CHAR_UUIDS.tp10, { target: { value: packMuseEegPacket(1, new Array(12).fill(2048)) } });
    expect(frames[0].quality.some((q) => q.severity === "invalid")).toBe(true);
    await quiet.disconnect();

    const failing = makeFakeMuse();
    const errors: Error[] = [];
    const session = await connectMuseBleSensor({
      bluetooth: failing.bluetooth,
      onFrame: () => {
        throw "consumer failure";
      },
      onError: (e) => errors.push(e),
    });
    failing.notify(MUSE_EEG_CHAR_UUIDS.tp9, { target: { value: packMuseEegPacket(1, NOISY_EEG) } });
    failing.notify(MUSE_PPG_CHAR_UUIDS.ppg1, { target: { value: packMusePpgPacket(1, [1, 2, 3, 4, 5, 6]) } });
    failing.notify(MUSE_IMU_CHAR_UUIDS.acc, { target: { value: packMuseImuPacket(1, [[1, 1, 1], [2, 2, 2], [3, 3, 3]]) } });
    expect(errors.map((e) => e.message)).toEqual([
      "Invalid Muse EEG packet",
      "Invalid Muse PPG packet",
      "Invalid Muse IMU packet",
    ]);
    await session.disconnect();
  });

  it("reports an unexpected radio drop once", async () => {
    const fake = makeFakeMuse();
    const onUnexpectedDisconnect = vi.fn();
    const session = await connectMuseBleSensor({ bluetooth: fake.bluetooth, onFrame: vi.fn(), onUnexpectedDisconnect });
    fake.dropRadio();
    fake.dropRadio();
    expect(onUnexpectedDisconnect).toHaveBeenCalledTimes(1);
    await session.disconnect();
    expect(fake.device.removeEventListener).toHaveBeenCalledWith("gattserverdisconnected", expect.any(Function));
  });

  it("still releases the headband when stopping notifications fails, and skips a GATT server already gone", async () => {
    const failing = makeFakeMuse({ stopRejects: true });
    const session = await connectMuseBleSensor({ bluetooth: failing.bluetooth, onFrame: vi.fn() });
    await session.disconnect();
    expect(failing.gatt.disconnect).toHaveBeenCalledTimes(1);

    const gone = makeFakeMuse();
    const goneSession = await connectMuseBleSensor({ bluetooth: gone.bluetooth, onFrame: vi.fn() });
    gone.gatt.connected = false;
    await goneSession.disconnect();
    expect(gone.gatt.disconnect).not.toHaveBeenCalled();
  });

  it("releases the headband without a halt command when the Muse service is missing", async () => {
    const fake = makeFakeMuse({ failPrimaryService: true });
    await expect(connectMuseBleSensor({ bluetooth: fake.bluetooth, onFrame: vi.fn() })).rejects.toThrow(/no Muse service/);
    expect(fake.commands).toEqual([]);
    expect(fake.gatt.disconnect).toHaveBeenCalledTimes(1);
  });
});
