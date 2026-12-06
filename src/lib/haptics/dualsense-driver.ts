// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Chromium WebHID Sony DualSense USB/Bluetooth HD voice-coil haptics driver

import { isTactileOutputAllowed } from "@/lib/sensory-axes";
import { scaleHapticAmplitude } from "@/lib/safety-actuator";
import {
  TACTILE_CEILING_GAIN,
  isTactileScreenComplete,
  type TactileScreenConfirmation,
} from "@/lib/tactile-stem";

/** Sony Interactive Entertainment USB vendor identifier. */
export const SONY_VENDOR_ID = 0x054c;

/** Supported DualSense controller USB/Bluetooth product identifiers. */
export const DUALSENSE_PRODUCT_IDS = [0x0ce6, 0x0df2] as const;

/** DualSense USB output report ID (total wire length 63 bytes: 1-byte ID + 62-byte payload). */
export const DUALSENSE_USB_REPORT_ID = 0x02;

/** DualSense Bluetooth extended output report ID (total wire length 78 bytes: 1-byte ID + 77-byte payload). */
export const DUALSENSE_BT_REPORT_ID = 0x31;

/** Bluetooth HID output report transaction header byte included in DualSense CRC-32 seed. */
export const DUALSENSE_BT_CRC_SEED_BYTE = 0xa2;

/** Linux hid-playstation DS_OUTPUT_TAG value placed in Bluetooth output report byte 1. */
export const DUALSENSE_BT_OUTPUT_TAG = 0x10;

/** Size in bytes of Linux hid-playstation struct dualsense_output_report_common. */
export const DUALSENSE_COMMON_PAYLOAD_LENGTH = 47;

/** Linux hid-playstation DS_OUTPUT_REPORT_USB_SIZE (report ID + 47-byte common + 15 reserved bytes). */
export const DUALSENSE_USB_REPORT_SIZE = 63;

/** WebHID payload byte length for DualSense USB output report 0x02 (excluding report ID). */
export const DUALSENSE_USB_PAYLOAD_LENGTH = DUALSENSE_USB_REPORT_SIZE - 1;

/** Linux hid-playstation DS_OUTPUT_REPORT_BT_SIZE (report ID + seq_tag + tag + 47 common + 24 reserved + 4 CRC-32). */
export const DUALSENSE_BT_REPORT_SIZE = 78;

/** WebHID payload byte length for DualSense Bluetooth output report 0x31 (excluding report ID). */
export const DUALSENSE_BT_PAYLOAD_LENGTH = DUALSENSE_BT_REPORT_SIZE - 1;

/** Byte offset of struct dualsense_output_report_common inside the USB WebHID payload. */
export const DUALSENSE_USB_COMMON_OFFSET = 0;

/** Byte offset of struct dualsense_output_report_common inside the Bluetooth WebHID payload (after seq_tag and tag). */
export const DUALSENSE_BT_COMMON_OFFSET = 2;

/** valid_flag0 bit enabling DualShock 4 compatible vibration motors (DS_OUTPUT_VALID_FLAG0_COMPATIBLE_VIBRATION). */
export const DUALSENSE_VALID_FLAG0_COMPATIBLE_VIBRATION = 0x01;

/** valid_flag0 bit selecting DualSense haptic actuators (DS_OUTPUT_VALID_FLAG0_HAPTICS_SELECT). */
export const DUALSENSE_VALID_FLAG0_HAPTICS_SELECT = 0x02;

/** Maximum byte value (0..255) corresponding to the hard -12 dBFS tactile amplitude ceiling. */
export const DUALSENSE_MAX_CEILING_BYTE = Math.floor(TACTILE_CEILING_GAIN * 255);

/** Physical transport over which the DualSense controller is paired. */
export type DualSenseTransport = "usb" | "bluetooth";

/** Reason a live DualSense session automatically transmitted a neutral safe-zero command. */
export type DualSenseSafetyStopReason =
  | "tactile_axis_disabled"
  | "visibility_hidden"
  | "focus_lost"
  | "pagehide";

/** Target motor/voice-coil drive levels in [0, 1] before hard -12 dBFS ceiling clamping. */
export interface DualSenseHapticCommand {
  /** Low-frequency left voice-coil/rumble amplitude in [0, 1] (clamped to <= -12 dBFS ceiling). */
  lowBandAmplitude: number;
  /** High-frequency right voice-coil/rumble amplitude in [0, 1] (clamped to <= -12 dBFS ceiling). */
  highBandAmplitude: number;
}

/** Encoded HID report ready for HIDDevice.sendReport(reportId, payload). */
export interface EncodedHidReport {
  /** HID output report identifier (0x02 for USB, 0x31 for Bluetooth). */
  reportId: number;
  /** Exact wire payload bytes excluding reportId. */
  payload: Uint8Array<ArrayBuffer>;
}

/** Minimal WebHID HIDDevice surface required by DualSense driver. */
export interface WebHidDeviceLike {
  /** USB/Bluetooth vendor identifier. */
  vendorId: number;
  /** USB/Bluetooth product identifier. */
  productId: number;
  /** Human-readable controller name. */
  productName?: string;
  /** Whether the HID handle is currently open. */
  opened: boolean;
  /** Open the HID device for report transmission. */
  open(): Promise<void>;
  /** Close the HID device cleanly. */
  close(): Promise<void>;
  /** Send an output report with reportId and payload bytes. */
  sendReport(reportId: number, data: BufferSource): Promise<void>;
}

/** Minimal WebHID connection/disconnection event shape. */
export interface WebHidConnectionEventLike extends Event {
  /** Device associated with the HID connect/disconnect event. */
  readonly device?: WebHidDeviceLike;
}

/** Minimal WebHID navigator surface (Chromium desktop only). */
export interface WebHidNavigatorLike {
  /** WebHID API entry point (absent in Safari, iOS WebKit, and Firefox). */
  hid?: {
    /** Open the browser's device chooser for HID devices matching `filters`. */
    requestDevice(options: {
      filters: Array<{ vendorId: number; productId?: number }>;
    }): Promise<WebHidDeviceLike[]>;
    /** Hear a granted device disconnect. */
    addEventListener?(type: "disconnect", listener: (ev: WebHidConnectionEventLike) => void): void;
    /** Stop hearing device disconnects. */
    removeEventListener?(type: "disconnect", listener: (ev: WebHidConnectionEventLike) => void): void;
  };
}

/** Live DualSense WebHID haptic session enforcing contraindications and safe-zero stop. */
export interface DualSenseHapticSession {
  /** Connected device metadata. */
  readonly productName: string;
  /** Active controller transport ("usb" or "bluetooth"). */
  readonly transport: DualSenseTransport;
  /** Send a safety-clamped haptic frame; returns false when gated off, hidden, or terminated. */
  sendHaptic(command: DualSenseHapticCommand): Promise<boolean>;
  /** Transmit a neutral safe-zero command immediately without closing the controller handle. */
  sendSafeZero(): Promise<void>;
  /** Transmit an explicit safe-zero stop report and close the HID device idempotently. */
  stop(): Promise<void>;
}

/** Explicit result of attempting to pair a DualSense controller over WebHID. */
export type DualSenseConnectResult =
  | {
      /** The controller is paired and its haptic session is ready. */
      status: "connected";
      /** The live haptic session. */
      session: DualSenseHapticSession;
    }
  | {
      /** Why no session started: no WebHID, an unfinished safety screen, or a dismissed chooser. */
      status: "unsupported" | "screen_incomplete" | "cancelled";
      /** Caller-facing explanation of that outcome. */
      message: string;
    };

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let c = i;
    for (let k = 0; k < 8; k += 1) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

/**
 * Compute standard IEEE 802.3 CRC-32 over arbitrary bytes.
 *
 * @param bytes Input byte sequence.
 * @returns Unsigned 32-bit CRC-32 value.
 */
export function computeCrc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) {
    crc = CRC32_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

/**
 * Compute the Sony DualSense Bluetooth output report 0x31 CRC-32 checksum.
 *
 * Matches Linux drivers/hid/hid-playstation.c: seeds CRC-32 with [0xA2, 0x31]
 * followed by the first 73 payload bytes (seq_tag, tag, 47-byte common block,
 * and 24 reserved bytes).
 *
 * @param payload73 First 73 bytes of the 77-byte report 0x31 payload.
 * @returns Unsigned 32-bit CRC-32 written little-endian into bytes [73..76].
 */
export function computeDualSenseBluetoothCrc32(payload73: Uint8Array): number {
  const framed = new Uint8Array(2 + payload73.length);
  framed[0] = DUALSENSE_BT_CRC_SEED_BYTE;
  framed[1] = DUALSENSE_BT_REPORT_ID;
  framed.set(payload73, 2);
  return computeCrc32(framed);
}

/**
 * Verify the trailing little-endian CRC-32 inside a 77-byte DualSense Bluetooth report payload.
 *
 * @param payload 77-byte payload for output report 0x31.
 * @returns True iff payload length is 77 and its CRC-32 matches bytes [0..72].
 */
export function verifyDualSenseBluetoothPayload(payload: Uint8Array): boolean {
  if (payload.length !== DUALSENSE_BT_PAYLOAD_LENGTH) return false;
  const expected = computeDualSenseBluetoothCrc32(payload.subarray(0, 73));
  const view = new DataView(payload.buffer, payload.byteOffset, payload.byteLength);
  const actual = view.getUint32(73, true);
  return actual === expected;
}

/**
 * Clamp a requested normalised amplitude [0, 1] strictly below the -12 dBFS tactile ceiling.
 *
 * @param amplitude Normalised requested amplitude in [0, 1].
 * @returns Bounded byte in [0, DUALSENSE_MAX_CEILING_BYTE].
 */
export function clampDualSenseAmplitudeByte(amplitude: number): number {
  if (!Number.isFinite(amplitude) || amplitude <= 0) return 0;
  const clampedLinear = Math.min(TACTILE_CEILING_GAIN, Math.min(1, amplitude) * TACTILE_CEILING_GAIN);
  return Math.min(DUALSENSE_MAX_CEILING_BYTE, Math.max(0, Math.round(clampedLinear * 255)));
}

function writeDualSenseCommonBlock(
  target: Uint8Array,
  offset: number,
  highByte: number,
  lowByte: number,
): void {
  // Layout mirrors Linux drivers/hid/hid-playstation.c struct dualsense_output_report_common (47 B):
  //   +0: valid_flag0 (COMPATIBLE_VIBRATION | HAPTICS_SELECT; trigger & LED flags stay 0x00)
  //   +1: valid_flag1 (0x00 — audio routing / LED controls untouched by HID-only motor framing)
  //   +2: motor_right (high-frequency voice-coil / right actuator, <= -12 dBFS ceiling)
  //   +3: motor_left  (low-frequency voice-coil / left actuator, <= -12 dBFS ceiling)
  //   +4..+46: zeroed (headphone/speaker/mic/trigger/lightbar fields untouched; trigger modes 0x00)
  target[offset + 0] =
    DUALSENSE_VALID_FLAG0_COMPATIBLE_VIBRATION | DUALSENSE_VALID_FLAG0_HAPTICS_SELECT;
  target[offset + 1] = 0x00;
  target[offset + 2] = highByte;
  target[offset + 3] = lowByte;
}

/**
 * Encode a DualSense USB (0x02, 63-byte total) or Bluetooth (0x31, 78-byte total + CRC-32)
 * haptic output report matching Linux drivers/hid/hid-playstation.c struct layouts.
 *
 * Keeps adaptive trigger resistance explicitly disabled (mode 0x00) and enforces the
 * -12 dBFS excursion ceiling on both motor/voice-coil channels.
 *
 * @param transport Physical transport ("usb" or "bluetooth").
 * @param command Desired voice-coil drive levels.
 * @param btSeq 4-bit Bluetooth sequence counter (0..15, ignored on USB).
 * @returns Encoded HID output report ready for sendReport.
 */
export function buildDualSenseHapticReport(
  transport: DualSenseTransport,
  command: DualSenseHapticCommand,
  btSeq = 0,
): EncodedHidReport {
  const highByte = clampDualSenseAmplitudeByte(scaleHapticAmplitude(command.highBandAmplitude));
  const lowByte = clampDualSenseAmplitudeByte(scaleHapticAmplitude(command.lowBandAmplitude));

  if (transport === "usb") {
    // struct dualsense_output_report_usb { u8 report_id(0x02); common[47]; reserved[15]; } (63 B)
    const payload = new Uint8Array(new ArrayBuffer(DUALSENSE_USB_PAYLOAD_LENGTH));
    writeDualSenseCommonBlock(payload, DUALSENSE_USB_COMMON_OFFSET, highByte, lowByte);
    return { reportId: DUALSENSE_USB_REPORT_ID, payload };
  }

  // struct dualsense_output_report_bt {
  //   u8 report_id(0x31); u8 seq_tag; u8 tag(0x10); common[47]; u8 reserved[24]; __le32 crc32;
  // } (78 B)
  const payload = new Uint8Array(new ArrayBuffer(DUALSENSE_BT_PAYLOAD_LENGTH));
  payload[0] = (btSeq & 0x0f) << 4;
  payload[1] = DUALSENSE_BT_OUTPUT_TAG;
  writeDualSenseCommonBlock(payload, DUALSENSE_BT_COMMON_OFFSET, highByte, lowByte);
  const crc = computeDualSenseBluetoothCrc32(payload.subarray(0, 73));
  const view = new DataView(payload.buffer, payload.byteOffset, payload.byteLength);
  view.setUint32(73, crc, true);
  return { reportId: DUALSENSE_BT_REPORT_ID, payload };
}

/**
 * Build an explicit safe-zero stop report silencing DualSense actuators immediately.
 *
 * @param transport Physical controller transport ("usb" or "bluetooth").
 * @param btSeq 4-bit Bluetooth sequence counter.
 * @returns Encoded safe-zero HID output report.
 */
export function buildDualSenseStopReport(
  transport: DualSenseTransport,
  btSeq = 0,
): EncodedHidReport {
  return buildDualSenseHapticReport(
    transport,
    { lowBandAmplitude: 0, highBandAmplitude: 0 },
    btSeq,
  );
}

/**
 * Check whether Chromium WebHID is available in the current browser runtime.
 *
 * @param nav Optional navigator for deterministic testing.
 * @returns True iff navigator.hid.requestDevice is available.
 */
export function isWebHidSupported(nav?: WebHidNavigatorLike): boolean {
  const target =
    nav ?? (typeof navigator !== "undefined" ? (navigator as unknown as WebHidNavigatorLike) : undefined);
  return typeof target?.hid?.requestDevice === "function";
}

/**
 * Pair a DualSense controller over Chromium WebHID behind the 4-item somatic screen.
 *
 * Automatically transmits neutral safe-zero stop frames on tactile-axis withdrawal,
 * visibility hide, window focus loss (blur), pagehide, stop, or transport send errors,
 * and notifies the caller when transport termination closes the session.
 *
 * @param options Screening confirmation, transport, lifecycle callbacks, document/window hooks, and optional navigator.
 * @returns Connected session handle or explicit unsupported / screen_incomplete / cancelled refusal.
 */
export async function connectDualSenseHaptics(options: {
  screen: TactileScreenConfirmation;
  transport: DualSenseTransport;
  navigator?: WebHidNavigatorLike;
  doc?: Document;
  win?: Pick<Window, "addEventListener" | "removeEventListener">;
  onSafetyStop?: (reason: DualSenseSafetyStopReason) => void;
  onTransportTerminated?: (reason: string) => void;
}): Promise<DualSenseConnectResult> {
  if (!isWebHidSupported(options.navigator)) {
    return {
      status: "unsupported",
      message:
        "WebHID controller haptics require Chromium desktop. On Safari, iOS, or Firefox, use audio-routed tactile output instead.",
    };
  }
  if (!isTactileScreenComplete(options.screen)) {
    return {
      status: "screen_incomplete",
      message: "Confirm all four somatic safety checks before enabling controller haptics.",
    };
  }
  const nav = options.navigator ?? (navigator as unknown as WebHidNavigatorLike);
  const devices = await nav.hid!.requestDevice({
    filters: DUALSENSE_PRODUCT_IDS.map((productId) => ({
      vendorId: SONY_VENDOR_ID,
      productId,
    })),
  });
  const device = devices[0];
  if (!device) {
    return {
      status: "cancelled",
      message: "No DualSense controller was selected.",
    };
  }
  if (!device.opened) {
    await device.open();
  }

  const doc = options.doc ?? (typeof document !== "undefined" ? document : undefined);
  const win = options.win ?? (typeof window !== "undefined" ? window : undefined);
  let seq = 0;
  let closed = false;
  let terminatedNotified = false;
  let axisObserver: MutationObserver | null = null;

  const detachGuards = () => {
    doc?.removeEventListener("visibilitychange", onVisibilityChange);
    win?.removeEventListener("pagehide", onPageHide);
    win?.removeEventListener("blur", onWindowBlur);
    nav.hid?.removeEventListener?.("disconnect", onHidDisconnect);
    axisObserver?.disconnect();
    axisObserver = null;
  };

  const terminateTransport = async (reason: string): Promise<void> => {
    if (closed) return;
    closed = true;
    detachGuards();
    try {
      if (device.opened) {
        await device.close();
      }
    } catch {
      // Ignore close error on already-detached transport.
    }
    if (!terminatedNotified) {
      terminatedNotified = true;
      options.onTransportTerminated?.(reason);
    }
  };

  const sendSafeZero = async (): Promise<void> => {
    if (closed) return;
    seq = (seq + 1) & 0x0f;
    const stopReport = buildDualSenseStopReport(options.transport, seq);
    try {
      await device.sendReport(stopReport.reportId, stopReport.payload);
    } catch {
      // Best-effort zero on disconnect/error path.
    }
  };

  const onVisibilityChange = () => {
    if (doc && doc.visibilityState !== "visible") {
      void sendSafeZero();
      options.onSafetyStop?.("visibility_hidden");
    }
  };
  const onPageHide = () => {
    void sendSafeZero();
    options.onSafetyStop?.("pagehide");
  };
  const onWindowBlur = () => {
    void sendSafeZero();
    options.onSafetyStop?.("focus_lost");
  };
  const onHidDisconnect = (ev: WebHidConnectionEventLike) => {
    if (!ev.device || ev.device === device) {
      void terminateTransport("DualSense controller disconnected.");
    }
  };

  doc?.addEventListener("visibilitychange", onVisibilityChange);
  win?.addEventListener("pagehide", onPageHide);
  win?.addEventListener("blur", onWindowBlur);
  nav.hid?.addEventListener?.("disconnect", onHidDisconnect);

  if (
    doc &&
    typeof MutationObserver === "function" &&
    doc.documentElement &&
    typeof Node !== "undefined" &&
    doc.documentElement instanceof Node
  ) {
    axisObserver = new MutationObserver(() => {
      if (!closed && !isTactileOutputAllowed(doc)) {
        void sendSafeZero();
        options.onSafetyStop?.("tactile_axis_disabled");
      }
    });
    axisObserver.observe(doc.documentElement, {
      attributes: true,
      attributeFilter: ["data-tactile-output", "data-haptic-cues"],
    });
  }

  const session: DualSenseHapticSession = {
    productName: device.productName ?? "DualSense Controller",
    transport: options.transport,
    async sendHaptic(command) {
      if (closed) return false;
      if (doc && (doc.visibilityState !== "visible" || !isTactileOutputAllowed(doc))) {
        await sendSafeZero();
        return false;
      }
      seq = (seq + 1) & 0x0f;
      const report = buildDualSenseHapticReport(options.transport, command, seq);
      try {
        await device.sendReport(report.reportId, report.payload);
        return true;
      } catch {
        await sendSafeZero();
        await terminateTransport("DualSense transport write failed — session closed.");
        return false;
      }
    },
    sendSafeZero,
    async stop() {
      if (closed) return;
      detachGuards();
      await sendSafeZero();
      closed = true;
      if (device.opened) {
        try {
          await device.close();
        } catch {
          // Ignore close error during shutdown.
        }
      }
    },
  };

  return { status: "connected", session };
}
