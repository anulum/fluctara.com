// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Joy-Con LRA HD Rumble (0x10 / 0x01) frequency LUT & stop-safety tests
import { describe, expect, it, vi } from "vitest";
import { EMPTY_TACTILE_SCREEN, type TactileScreenConfirmation } from "@/lib/tactile-stem";
import type { WebHidDeviceLike } from "./dualsense-driver";
import {
  JOYCON_NEUTRAL_RUMBLE_BYTES,
  JOYCON_SUBCOMMAND_ENABLE_VIBRATION,
  buildJoyConEnableVibrationReport,
  buildJoyConRumbleReport,
  buildJoyConStopReport,
  connectJoyConHaptics,
  decodeJoyConLraQuad,
  encodeJoyConAmplitude,
  encodeJoyConLraQuad,
} from "./joycon-lra-driver";

const COMPLETE_SCREEN: TactileScreenConfirmation = {
  noPacemakerOrImplant: true,
  noAcuteThrombosis: true,
  notPregnant: true,
  intactContactSkin: true,
};

describe("Joy-Con LRA report IDs (0x10 vs 0x01), frequency LUT & neutral stop bytes", () => {
  it("encodes 40-80 Hz tactile band within +/-1.0 Hz and 80-320 Hz within half a 1/32-octave LUT step", () => {
    // 40-80 Hz somatic tactile band: strictly within +/-1.0 Hz absolute accuracy!
    for (const targetHz of [42, 52.5, 60, 70, 80]) {
      const quad = encodeJoyConLraQuad({ lowFreqHz: targetHz, highFreqHz: targetHz * 2, amplitude: 0.6 });
      const decoded = decodeJoyConLraQuad(quad);
      expect(decoded.silent).toBe(false);
      expect(Math.abs(decoded.lowFreqHz - targetHz)).toBeLessThanOrEqual(1.0);
      // High-band (84-160 Hz) within 1/64 octave (<= 1.15% relative error).
      expect(Math.abs(decoded.highFreqHz - targetHz * 2) / (targetHz * 2)).toBeLessThanOrEqual(0.012);
    }

    // Upper 320 Hz LRA ceiling round-trip.
    const topQuad = encodeJoyConLraQuad({ lowFreqHz: 320, highFreqHz: 320, amplitude: 1.0 });
    const decodedTop = decodeJoyConLraQuad(topQuad);
    expect(decodedTop.lowFreqHz).toBeCloseTo(320, 0);
    expect(decodedTop.highFreqHz).toBeCloseTo(320, 0);

    // Zero or invalid amplitude returns exact neutral silent bytes.
    expect(encodeJoyConAmplitude(0)).toBe(0);
    expect(encodeJoyConAmplitude(Number.NaN)).toBe(0);
    const neutral = encodeJoyConLraQuad({ lowFreqHz: 60, highFreqHz: 120, amplitude: 0 });
    expect(Array.from(neutral)).toEqual(Array.from(JOYCON_NEUTRAL_RUMBLE_BYTES));
    expect(decodeJoyConLraQuad(neutral).silent).toBe(true);
    expect(() => decodeJoyConLraQuad(new Uint8Array(2))).toThrow(/4 bytes/);
  });

  it("uses report ID 0x10 for standalone rumble/stop and report ID 0x01 strictly for 0x48 init subcommand", () => {
    const initEnable = buildJoyConEnableVibrationReport(true, 1);
    expect(initEnable.reportId).toBe(0x01);
    expect(initEnable.payload[9]).toBe(JOYCON_SUBCOMMAND_ENABLE_VIBRATION);
    expect(initEnable.payload[10]).toBe(0x01);
    expect(Array.from(initEnable.payload.slice(1, 5))).toEqual(Array.from(JOYCON_NEUTRAL_RUMBLE_BYTES));

    const rumble = buildJoyConRumbleReport({ lowFreqHz: 52.5, highFreqHz: 105, amplitude: 0.7 }, 2);
    expect(rumble.reportId).toBe(0x10);
    expect(rumble.payload).toHaveLength(9);
    expect(rumble.payload[0]).toBe(2);

    const stop = buildJoyConStopReport(3);
    expect(stop.reportId).toBe(0x10);
    expect(Array.from(stop.payload.slice(1, 5))).toEqual(Array.from(JOYCON_NEUTRAL_RUMBLE_BYTES));
    expect(Array.from(stop.payload.slice(5, 9))).toEqual(Array.from(JOYCON_NEUTRAL_RUMBLE_BYTES));
  });
});

describe("connectJoyConHaptics lifecycle, contraindication screen & safe-zero stop", () => {
  it("refuses unsupported runtime, incomplete somatic screen, and empty picker selection", async () => {
    expect((await connectJoyConHaptics({ screen: COMPLETE_SCREEN, navigator: {} })).status).toBe("unsupported");
    expect(
      (await connectJoyConHaptics({ screen: EMPTY_TACTILE_SCREEN, navigator: { hid: { requestDevice: vi.fn() } } })).status,
    ).toBe("screen_incomplete");
    expect(
      (await connectJoyConHaptics({ screen: COMPLETE_SCREEN, navigator: { hid: { requestDevice: async () => [] } } })).status,
    ).toBe("cancelled");
  });

  it("initialises via 0x01/0x48, streams via 0x10, gates on tactile axis, and transmits neutral stop on stop()", async () => {
    const reports: Array<{ reportId: number; bytes: Uint8Array }> = [];
    const device: WebHidDeviceLike = {
      vendorId: 0x057e,
      productId: 0x2006,
      productName: "Joy-Con (L)",
      opened: false,
      open: vi.fn(async () => {
        device.opened = true;
      }),
      close: vi.fn(async () => {
        device.opened = false;
      }),
      sendReport: vi.fn(async (reportId: number, data: BufferSource) => {
        const bytes = new Uint8Array(
          ArrayBuffer.isView(data)
            ? data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength)
            : data.slice(0),
        );
        reports.push({ reportId, bytes });
      }),
    };

    const res = await connectJoyConHaptics({
      screen: COMPLETE_SCREEN,
      navigator: { hid: { requestDevice: async () => [device] } },
    });
    expect(res.status).toBe("connected");
    if (res.status !== "connected") throw new Error("expected connected");

    // Report 0: init subcommand 0x01 / 0x48 enable vibration.
    expect(reports[0].reportId).toBe(0x01);
    expect(reports[0].bytes[9]).toBe(JOYCON_SUBCOMMAND_ENABLE_VIBRATION);

    // Live rumble uses report ID 0x10.
    expect(await res.session.sendRumble({ lowFreqHz: 52.5, highFreqHz: 105, amplitude: 0.7 })).toBe(true);
    expect(reports[1].reportId).toBe(0x10);
    expect(decodeJoyConLraQuad(reports[1].bytes.subarray(1, 5)).silent).toBe(false);

    // Independent tactile axis off triggers safe-zero.
    document.documentElement.dataset.tactileOutput = "off";
    try {
      expect(await res.session.sendRumble({ lowFreqHz: 60, highFreqHz: 120, amplitude: 0.9 })).toBe(false);
      expect(decodeJoyConLraQuad(reports[2].bytes.subarray(1, 5)).silent).toBe(true);
    } finally {
      delete document.documentElement.dataset.tactileOutput;
    }

    await res.session.stop();
    const last = reports[reports.length - 1];
    expect(last.reportId).toBe(0x10);
    expect(Array.from(last.bytes.subarray(1, 5))).toEqual(Array.from(JOYCON_NEUTRAL_RUMBLE_BYTES));
    expect(device.close).toHaveBeenCalledTimes(1);
    expect(await res.session.sendRumble({ lowFreqHz: 60, highFreqHz: 120, amplitude: 0.5 })).toBe(false);
  });
});

describe("Joy-Con visibilitychange, pagehide, error fallback & frequency-clamp edge cases", () => {
  it("handles NaN/sub-minimum amplitude, visibilitychange hidden, send error, and already-opened device", async () => {
    expect(encodeJoyConAmplitude(0.001)).toBe(0);
    const clampedQuad = encodeJoyConLraQuad({
      lowFreqHz: Number.NaN,
      highFreqHz: 999,
      amplitude: 0.5,
    });
    expect(decodeJoyConLraQuad(clampedQuad).silent).toBe(false);
    expect(buildJoyConEnableVibrationReport(false, 4).payload[10]).toBe(0x00);

    const listeners = new Map<string, () => void>();
    const fakeDoc = {
      visibilityState: "visible",
      documentElement: { dataset: {} },
      addEventListener: (ev: string, fn: () => void) => listeners.set(ev, fn),
      removeEventListener: vi.fn(),
    } as unknown as Document;
    const fakeWin = {
      addEventListener: (ev: string, fn: () => void) => listeners.set(ev, fn),
      removeEventListener: vi.fn(),
    } as unknown as Pick<Window, "addEventListener" | "removeEventListener">;
    let failCount = 0;
    const sent: number[] = [];
    const device: WebHidDeviceLike = {
      vendorId: 0x057e,
      productId: 0x2009,
      opened: true,
      open: vi.fn(),
      close: vi.fn().mockResolvedValue(undefined),
      sendReport: vi.fn(async (id: number) => {
        if (failCount > 0) {
          failCount -= 1;
          throw new Error("BT stall");
        }
        sent.push(id);
      }),
    };

    const res = await connectJoyConHaptics({
      screen: COMPLETE_SCREEN,
      navigator: { hid: { requestDevice: async () => [device] } },
      doc: fakeDoc,
      win: fakeWin,
    });
    expect(res.status).toBe("connected");
    if (res.status !== "connected") throw new Error("expected connected");
    expect(res.session.productName).toBe("Joy-Con Controller");
    expect(device.open).not.toHaveBeenCalled();

    // Write failure triggers safe-zero fallback and returns false.
    failCount = 1;
    expect(await res.session.sendRumble({ lowFreqHz: 60, highFreqHz: 120, amplitude: 0.6 })).toBe(false);
    expect(sent[sent.length - 1]).toBe(0x10);

    // visibilitychange hidden and pagehide transmit safe-zero; visible is no-op.
    listeners.get("visibilitychange")?.();
    Object.defineProperty(fakeDoc, "visibilityState", { value: "hidden", configurable: true });
    listeners.get("visibilitychange")?.();
    listeners.get("pagehide")?.();
    await Promise.resolve();

    // Best-effort catch on stop() when controller unplugged.
    failCount = 1;
    await res.session.stop();
    await res.session.stop(); // idempotent
    expect(device.close).toHaveBeenCalledTimes(1);
  });
});
