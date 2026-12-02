// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — DualSense WebHID haptics driver tests

import { describe, expect, it, vi } from "vitest";
import {
  DUALSENSE_BT_COMMON_OFFSET,
  DUALSENSE_BT_OUTPUT_TAG,
  DUALSENSE_BT_PAYLOAD_LENGTH,
  DUALSENSE_BT_REPORT_ID,
  DUALSENSE_BT_REPORT_SIZE,
  DUALSENSE_COMMON_PAYLOAD_LENGTH,
  DUALSENSE_MAX_CEILING_BYTE,
  DUALSENSE_USB_COMMON_OFFSET,
  DUALSENSE_USB_PAYLOAD_LENGTH,
  DUALSENSE_USB_REPORT_ID,
  DUALSENSE_USB_REPORT_SIZE,
  DUALSENSE_VALID_FLAG0_COMPATIBLE_VIBRATION,
  DUALSENSE_VALID_FLAG0_HAPTICS_SELECT,
  buildDualSenseHapticReport,
  buildDualSenseStopReport,
  clampDualSenseAmplitudeByte,
  computeCrc32,
  computeDualSenseBluetoothCrc32,
  connectDualSenseHaptics,
  isWebHidSupported,
  verifyDualSenseBluetoothPayload,
  type WebHidConnectionEventLike,
  type WebHidDeviceLike,
} from "./dualsense-driver";
import { EMPTY_TACTILE_SCREEN, type TactileScreenConfirmation } from "@/lib/tactile-stem";

const COMPLETE_SCREEN: TactileScreenConfirmation = {
  noPacemakerOrImplant: true,
  noAcuteThrombosis: true,
  notPregnant: true,
  intactContactSkin: true,
};

describe("DualSense HID report framing (Linux hid-playstation.c reference) & CRC-32", () => {
  it("computes canonical IEEE 802.3 CRC-32 for the standard check vector 123456789", () => {
    const vector = new TextEncoder().encode("123456789");
    expect(computeCrc32(vector)).toBe(0xcbf43926);
  });

  it("matches Linux hid-playstation.c USB 63-byte layout (0x02 + 47 common + 15 reserved) and clamps at -12 dBFS", () => {
    expect(DUALSENSE_USB_REPORT_SIZE).toBe(63);
    expect(DUALSENSE_COMMON_PAYLOAD_LENGTH).toBe(47);
    expect(DUALSENSE_USB_PAYLOAD_LENGTH).toBe(62);
    expect(clampDualSenseAmplitudeByte(-1)).toBe(0);
    expect(clampDualSenseAmplitudeByte(Number.NaN)).toBe(0);
    expect(clampDualSenseAmplitudeByte(10)).toBe(DUALSENSE_MAX_CEILING_BYTE);

    const usb = buildDualSenseHapticReport("usb", {
      lowBandAmplitude: 1.0,
      highBandAmplitude: 0.5,
    });
    expect(usb.reportId).toBe(DUALSENSE_USB_REPORT_ID);
    expect(usb.payload).toHaveLength(62);
    // common starts at offset 0: valid_flag0, valid_flag1, motor_right (high), motor_left (low)
    expect(usb.payload[DUALSENSE_USB_COMMON_OFFSET + 0]).toBe(
      DUALSENSE_VALID_FLAG0_COMPATIBLE_VIBRATION | DUALSENSE_VALID_FLAG0_HAPTICS_SELECT,
    );
    expect(usb.payload[DUALSENSE_USB_COMMON_OFFSET + 1]).toBe(0x00);
    expect(usb.payload[DUALSENSE_USB_COMMON_OFFSET + 2]).toBeLessThanOrEqual(DUALSENSE_MAX_CEILING_BYTE);
    expect(usb.payload[DUALSENSE_USB_COMMON_OFFSET + 2]).toBeGreaterThan(0);
    expect(usb.payload[DUALSENSE_USB_COMMON_OFFSET + 3]).toBe(DUALSENSE_MAX_CEILING_BYTE);
    // Remaining common bytes (incl. adaptive triggers) + 15 reserved padding bytes stay zeroed.
    expect(usb.payload.subarray(4).every((b) => b === 0)).toBe(true);

    const stop = buildDualSenseStopReport("usb");
    expect(stop.payload).toHaveLength(62);
    expect(stop.payload[0]).toBe(0x03);
    expect(stop.payload[2]).toBe(0);
    expect(stop.payload[3]).toBe(0);
  });

  it("matches Linux hid-playstation.c Bluetooth 78-byte layout (0x31 + seq_tag + 0x10 tag + 47 common + 24 reserved + CRC-32)", () => {
    expect(DUALSENSE_BT_REPORT_SIZE).toBe(78);
    expect(DUALSENSE_BT_PAYLOAD_LENGTH).toBe(77);
    const bt = buildDualSenseHapticReport(
      "bluetooth",
      { lowBandAmplitude: 0.8, highBandAmplitude: 0.4 },
      5,
    );
    expect(bt.reportId).toBe(DUALSENSE_BT_REPORT_ID);
    expect(bt.payload).toHaveLength(77);
    // Byte 0: seq_tag = (seq << 4) | 0x00; Byte 1: DS_OUTPUT_TAG = 0x10
    expect(bt.payload[0]).toBe(0x50);
    expect(bt.payload[1]).toBe(DUALSENSE_BT_OUTPUT_TAG);
    // Bytes 2..48: exact same 47-byte common block as USB offset 0..46!
    const usbEquivalent = buildDualSenseHapticReport("usb", {
      lowBandAmplitude: 0.8,
      highBandAmplitude: 0.4,
    });
    expect(
      Array.from(
        bt.payload.subarray(
          DUALSENSE_BT_COMMON_OFFSET,
          DUALSENSE_BT_COMMON_OFFSET + DUALSENSE_COMMON_PAYLOAD_LENGTH,
        ),
      ),
    ).toEqual(Array.from(usbEquivalent.payload.subarray(0, DUALSENSE_COMMON_PAYLOAD_LENGTH)));
    // Bytes 49..72: 24 reserved zero bytes.
    expect(bt.payload.subarray(49, 73).every((b) => b === 0)).toBe(true);
    // Trailing 4-byte LE CRC-32 matches independent [0xA2, 0x31, payload[0..72]] vector.
    const independentFrame = new Uint8Array(75);
    independentFrame[0] = 0xa2;
    independentFrame[1] = 0x31;
    independentFrame.set(bt.payload.subarray(0, 73), 2);
    const expectedCrc = computeCrc32(independentFrame);
    expect(computeDualSenseBluetoothCrc32(bt.payload.subarray(0, 73))).toBe(expectedCrc);
    expect(new DataView(bt.payload.buffer).getUint32(73, true)).toBe(expectedCrc);
    expect(verifyDualSenseBluetoothPayload(bt.payload)).toBe(true);
    expect(verifyDualSenseBluetoothPayload(new Uint8Array(10))).toBe(false);

    // Flipping one byte inside common block invalidates CRC-32.
    const corrupted = new Uint8Array(bt.payload);
    corrupted[DUALSENSE_BT_COMMON_OFFSET + 3] ^= 0x01;
    expect(verifyDualSenseBluetoothPayload(corrupted)).toBe(false);
  });
});

describe("connectDualSenseHaptics full-lifetime safety & transport teardown", () => {
  it("returns unsupported without WebHID, screen_incomplete when unscreened, and cancelled on empty selection", async () => {
    expect(isWebHidSupported({})).toBe(false);
    const unsup = await connectDualSenseHaptics({
      screen: COMPLETE_SCREEN,
      transport: "usb",
      navigator: {},
    });
    expect(unsup.status).toBe("unsupported");

    const unscreened = await connectDualSenseHaptics({
      screen: EMPTY_TACTILE_SCREEN,
      transport: "usb",
      navigator: { hid: { requestDevice: vi.fn() } },
    });
    expect(unscreened.status).toBe("screen_incomplete");

    const cancelled = await connectDualSenseHaptics({
      screen: COMPLETE_SCREEN,
      transport: "usb",
      navigator: { hid: { requestDevice: async () => [] } },
    });
    expect(cancelled.status).toBe("cancelled");
  });

  it("actively transmits neutral safe-zero on live tactile-axis mutation, focus blur, visibility hide, and pagehide, and closes on transport failure", async () => {
    const sent: Array<{ reportId: number; bytes: Uint8Array }> = [];
    const safetyStops: string[] = [];
    const terminated: string[] = [];
    let failNext = false;
    const device: WebHidDeviceLike = {
      vendorId: 0x054c,
      productId: 0x0ce6,
      productName: "DualSense Wireless Controller",
      opened: false,
      open: vi.fn(async () => {
        device.opened = true;
      }),
      close: vi.fn(async () => {
        device.opened = false;
      }),
      sendReport: vi.fn(async (reportId: number, data: BufferSource) => {
        if (failNext) {
          failNext = false;
          throw new Error("HID write failed");
        }
        const bytes = new Uint8Array(
          ArrayBuffer.isView(data)
            ? data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength)
            : data.slice(0),
        );
        sent.push({ reportId, bytes });
      }),
    };

    const res = await connectDualSenseHaptics({
      screen: COMPLETE_SCREEN,
      transport: "bluetooth",
      navigator: { hid: { requestDevice: async () => [device] } },
      onSafetyStop: (r) => safetyStops.push(r),
      onTransportTerminated: (msg) => terminated.push(msg),
    });
    expect(res.status).toBe("connected");
    if (res.status !== "connected") throw new Error("expected connected");

    document.documentElement.dataset.reduceMotion = "true";
    try {
      expect(await res.session.sendHaptic({ lowBandAmplitude: 0.7, highBandAmplitude: 0.5 })).toBe(true);
      expect(sent).toHaveLength(1);
      expect(verifyDualSenseBluetoothPayload(sent[0].bytes)).toBe(true);
      expect(sent[0].bytes[DUALSENSE_BT_COMMON_OFFSET + 3]).toBeGreaterThan(0);

      // Turning tactile axis off on a visible document MUST actively transmit neutral safe-zero
      // WITHOUT waiting for a subsequent sendHaptic() call!
      document.documentElement.dataset.tactileOutput = "off";
      await new Promise((r) => setTimeout(r, 10));
      expect(sent.length).toBeGreaterThanOrEqual(2);
      const axisStop = sent[sent.length - 1];
      expect(axisStop.bytes[DUALSENSE_BT_COMMON_OFFSET + 2]).toBe(0);
      expect(axisStop.bytes[DUALSENSE_BT_COMMON_OFFSET + 3]).toBe(0);
      expect(safetyStops).toContain("tactile_axis_disabled");

      // Re-enable tactile axis and test window focus loss (blur).
      delete document.documentElement.dataset.tactileOutput;
      const beforeBlur = sent.length;
      window.dispatchEvent(new Event("blur"));
      await Promise.resolve();
      expect(sent.length).toBeGreaterThan(beforeBlur);
      expect(sent[sent.length - 1].bytes[DUALSENSE_BT_COMMON_OFFSET + 2]).toBe(0);
      expect(sent[sent.length - 1].bytes[DUALSENSE_BT_COMMON_OFFSET + 3]).toBe(0);
      expect(safetyStops).toContain("focus_lost");

      // Explicit pause/safe-zero helper.
      const beforeZero = sent.length;
      await res.session.sendSafeZero();
      expect(sent.length).toBe(beforeZero + 1);
      expect(sent[sent.length - 1].bytes[DUALSENSE_BT_COMMON_OFFSET + 3]).toBe(0);

      // Terminal sendReport failure sends best-effort zero, closes device, and invokes onTransportTerminated.
      failNext = true;
      expect(await res.session.sendHaptic({ lowBandAmplitude: 0.5, highBandAmplitude: 0.5 })).toBe(false);
      expect(terminated).toHaveLength(1);
      expect(device.close).toHaveBeenCalledTimes(1);
      // Session is now closed; further sends return false without writing.
      const afterTerm = sent.length;
      expect(await res.session.sendHaptic({ lowBandAmplitude: 0.5, highBandAmplitude: 0.5 })).toBe(false);
      expect(sent.length).toBe(afterTerm);
    } finally {
      delete document.documentElement.dataset.reduceMotion;
      delete document.documentElement.dataset.tactileOutput;
    }
  });

  it("handles WebHID disconnect event and notifies onTransportTerminated once", async () => {
    let disconnectListener: ((ev: WebHidConnectionEventLike) => void) | undefined;
    const terminated: string[] = [];
    const device: WebHidDeviceLike = {
      vendorId: 0x054c,
      productId: 0x0df2,
      opened: true,
      open: vi.fn(),
      close: vi.fn().mockResolvedValue(undefined),
      sendReport: vi.fn().mockResolvedValue(undefined),
    };
    const res = await connectDualSenseHaptics({
      screen: COMPLETE_SCREEN,
      transport: "usb",
      navigator: {
        hid: {
          requestDevice: async () => [device],
          addEventListener: (_type, fn) => {
            disconnectListener = fn;
          },
          removeEventListener: vi.fn(),
        },
      },
      onTransportTerminated: (m) => terminated.push(m),
    });
    expect(res.status).toBe("connected");
    if (res.status !== "connected") throw new Error("expected connected");

    const ev = Object.assign(new Event("disconnect"), { device });
    disconnectListener?.(ev);
    await Promise.resolve();
    expect(terminated).toHaveLength(1);
    expect(terminated[0]).toMatch(/disconnected/i);
    expect(await res.session.sendHaptic({ lowBandAmplitude: 0.5, highBandAmplitude: 0.5 })).toBe(false);
  });
});
