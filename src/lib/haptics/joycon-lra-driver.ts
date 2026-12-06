// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Chromium WebHID Nintendo Joy-Con HD Rumble LRA driver (0x10 / 0x01)

import { isTactileOutputAllowed } from "@/lib/sensory-axes";
import { scaleHapticAmplitude } from "@/lib/safety-actuator";
import {
  TACTILE_CEILING_GAIN,
  isTactileScreenComplete,
  type TactileScreenConfirmation,
} from "@/lib/tactile-stem";
import {
  isWebHidSupported,
  type EncodedHidReport,
  type WebHidNavigatorLike,
} from "./dualsense-driver";

/** Nintendo Co., Ltd. USB/Bluetooth vendor identifier. */
export const NINTENDO_VENDOR_ID = 0x057e;

/** Supported Joy-Con and Switch Pro Controller product identifiers. */
export const JOYCON_PRODUCT_IDS = [0x2006, 0x2007, 0x2009] as const;

/** Output report ID 0x10: standalone HD rumble update (no subcommand). */
export const JOYCON_REPORT_RUMBLE_ONLY = 0x10;

/** Output report ID 0x01: subcommand + rumble (used strictly for vibration enable 0x48). */
export const JOYCON_REPORT_SUBCOMMAND = 0x01;

/** Subcommand 0x48: enable (0x01) or disable (0x00) Joy-Con HD Rumble LRA actuator. */
export const JOYCON_SUBCOMMAND_ENABLE_VIBRATION = 0x48;

/** Minimum supported Joy-Con LRA low-band frequency in hertz. */
export const JOYCON_MIN_FREQ_HZ = 40.875;

/** Maximum supported Joy-Con LRA tactile frequency ceiling in hertz. */
export const JOYCON_MAX_FREQ_HZ = 320.0;

/** Canonical Nintendo Switch 4-byte neutral silent LRA rumble payload. */
export const JOYCON_NEUTRAL_RUMBLE_BYTES = Object.freeze([0x00, 0x01, 0x40, 0x40] as const);

/** Desired LRA frequency (40.875-320 Hz) and normalised amplitude [0, 1] before -12 dBFS clamp. */
export interface JoyConLraCommand {
  /** Low-band frequency in hertz (clamped to [40.875, 320] Hz). */
  lowFreqHz: number;
  /** High-band frequency in hertz (clamped to [81.75, 320] Hz). */
  highFreqHz: number;
  /** Normalised amplitude in [0, 1] (clamped strictly to <= -12 dBFS ceiling). */
  amplitude: number;
}

/** Reason a live Joy-Con session automatically transmitted a neutral safe-zero command. */
export type JoyConSafetyStopReason =
  | "tactile_axis_disabled"
  | "visibility_hidden"
  | "focus_lost"
  | "pagehide";

/** Live Joy-Con WebHID HD Rumble session enforcing safety bounds and neutral safe-zero. */
export interface JoyConHapticSession {
  /** Connected controller name. */
  readonly productName: string;
  /** Send a safety-clamped HD Rumble report; returns false when gated off, hidden, or terminated. */
  sendRumble(command: JoyConLraCommand): Promise<boolean>;
  /** Transmit a neutral safe-zero report immediately without closing the controller handle. */
  sendSafeZero(): Promise<void>;
  /** Transmit neutral safe-zero stop report and close the HID device idempotently. */
  stop(): Promise<void>;
}

/** Discriminated connection result for Joy-Con WebHID pairing. */
export type JoyConConnectResult =
  | {
      /** The controller is paired and its haptic session is ready. */
      status: "connected";
      /** The live haptic session. */
      session: JoyConHapticSession;
    }
  | {
      /** Why no session started: no WebHID, an unfinished safety screen, or a dismissed chooser. */
      status: "unsupported" | "screen_incomplete" | "cancelled";
      /** Caller-facing explanation of that outcome. */
      message: string;
    };

/**
 * Encode a Joy-Con LRA frequency in hertz into its exact 1/32-octave logarithmic hardware bin.
 *
 * Hardware formula: `encoded = round(log2(freqHz / 10) * 32)`.
 * Across the 40-80 Hz somatic tactile band, half-bin quantisation error stays strictly < 0.9 Hz.
 *
 * @param freqHz Target frequency in hertz.
 * @param minHz Lower band limit in hertz.
 * @param maxHz Upper band limit in hertz.
 * @returns Hardware logarithmic bin index.
 */
export function encodeJoyConFreqBin(
  freqHz: number,
  minHz: number,
  maxHz: number,
): number {
  const safeFreq = Number.isFinite(freqHz) ? Math.min(maxHz, Math.max(minHz, freqHz)) : minHz;
  return Math.round(Math.log2(safeFreq / 10.0) * 32.0);
}

/**
 * Decode a Joy-Con hardware logarithmic frequency bin back to hertz.
 *
 * @param bin Logarithmic bin index from encodeJoyConFreqBin.
 * @returns Exact hardware LRA frequency in hertz (`10 * 2^(bin / 32)`).
 */
export function decodeJoyConFreqBin(bin: number): number {
  return 10.0 * Math.pow(2.0, bin / 32.0);
}

/**
 * Encode a safety-clamped amplitude into the Joy-Con logarithmic 7-bit amplitude byte.
 *
 * Enforces the hard -12 dBFS tactile excursion ceiling before logarithmic mapping.
 *
 * @param amplitude Normalised requested amplitude in [0, 1].
 * @returns Bounded encoded amplitude integer (`0` for silence, else even code in `2..100`).
 */
export function encodeJoyConAmplitude(amplitude: number): number {
  if (!Number.isFinite(amplitude) || amplitude <= 0) return 0;
  const bounded = Math.min(TACTILE_CEILING_GAIN, Math.min(1, amplitude) * TACTILE_CEILING_GAIN);
  if (bounded < 0.01) return 0;
  // Standard hid-nintendo logarithmic curve mapped into [0x02..0x64] (even values for hfAmp).
  const raw = Math.round(Math.log2(bounded * 8.7) * 32.0);
  const clamped = Math.max(0x02, Math.min(0x64, raw));
  return clamped & 0xfe;
}

/**
 * Pack low/high band frequencies and bounded amplitude into the 4-byte Joy-Con LRA payload.
 *
 * @param command Desired low/high band LRA frequencies and amplitude.
 * @returns 4-byte Joy-Con LRA rumble block (or neutral silent bytes when amplitude <= 0).
 */
export function encodeJoyConLraQuad(command: JoyConLraCommand): Uint8Array {
  const hfAmp = encodeJoyConAmplitude(scaleHapticAmplitude(command.amplitude));
  if (hfAmp === 0) {
    return new Uint8Array(JOYCON_NEUTRAL_RUMBLE_BYTES);
  }
  const lfBin = encodeJoyConFreqBin(command.lowFreqHz, JOYCON_MIN_FREQ_HZ, JOYCON_MAX_FREQ_HZ);
  const hfBin = encodeJoyConFreqBin(command.highFreqHz, 81.75, JOYCON_MAX_FREQ_HZ);

  // Exact Nintendo Switch bit-packing (hid-nintendo):
  // hf = (hfBin - 0x60) * 4  (9-bit value split across byte0 and byte1 bit 0)
  // lf = lfBin - 0x40        (7-bit value in byte2 bits 0..6)
  const hf = Math.max(0, Math.min(0x01fc, (hfBin - 0x60) * 4));
  const lf = Math.max(0x01, Math.min(0x7f, lfBin - 0x40));
  const lfAmp = Math.max(0x40, Math.min(0x72, 0x40 + (hfAmp >> 2)));

  const out = new Uint8Array(4);
  out[0] = hf & 0xff;
  out[1] = (hfAmp & 0xfe) | ((hf >>> 8) & 0x01);
  out[2] = (lf & 0x7f) | ((lfAmp & 0x01) << 7);
  out[3] = lfAmp & 0xff;
  return out;
}

/**
 * Decode low-band and high-band frequencies in hertz back out of a 4-byte Joy-Con LRA quad.
 *
 * @param quad 4-byte LRA block from encodeJoyConLraQuad.
 * @returns Decoded `{ lowFreqHz, highFreqHz, silent }` metadata.
 */
export function decodeJoyConLraQuad(quad: Uint8Array): {
  /** Decoded low-band LRA frequency in hertz. */
  lowFreqHz: number;
  /** Decoded high-band LRA frequency in hertz. */
  highFreqHz: number;
  /** True for the neutral rumble pattern, which drives no motion. */
  silent: boolean;
} {
  if (quad.length !== 4) {
    throw new RangeError(`Joy-Con LRA quad must be 4 bytes (got ${quad.length}).`);
  }
  const isNeutral =
    quad[0] === JOYCON_NEUTRAL_RUMBLE_BYTES[0] &&
    quad[1] === JOYCON_NEUTRAL_RUMBLE_BYTES[1] &&
    quad[2] === JOYCON_NEUTRAL_RUMBLE_BYTES[2] &&
    quad[3] === JOYCON_NEUTRAL_RUMBLE_BYTES[3];
  if (isNeutral) {
    return { lowFreqHz: 0, highFreqHz: 0, silent: true };
  }
  const hf = quad[0] | ((quad[1] & 0x01) << 8);
  const hfBin = Math.round(hf / 4) + 0x60;
  const lfBin = (quad[2] & 0x7f) + 0x40;
  return {
    lowFreqHz: decodeJoyConFreqBin(lfBin),
    highFreqHz: decodeJoyConFreqBin(hfBin),
    silent: false,
  };
}

/**
 * Build a standalone Joy-Con HD Rumble output report using report ID 0x10.
 *
 * @param command Desired LRA frequency and amplitude.
 * @param packetCounter 4-bit rolling global packet counter (0..15).
 * @returns Encoded HID output report with reportId = 0x10 and 9-byte payload.
 */
export function buildJoyConRumbleReport(
  command: JoyConLraCommand,
  packetCounter: number,
): EncodedHidReport {
  const quad = encodeJoyConLraQuad(command);
  const payload = new Uint8Array(new ArrayBuffer(9));
  payload[0] = packetCounter & 0x0f;
  payload.set(quad, 1); // Left LRA
  payload.set(quad, 5); // Right LRA
  return { reportId: JOYCON_REPORT_RUMBLE_ONLY, payload };
}

/**
 * Build a safe-zero neutral stop frame on report ID 0x10.
 *
 * @param packetCounter 4-bit rolling global packet counter (0..15).
 * @returns Encoded neutral silent rumble report on reportId = 0x10.
 */
export function buildJoyConStopReport(packetCounter: number): EncodedHidReport {
  const payload = new Uint8Array(new ArrayBuffer(9));
  payload[0] = packetCounter & 0x0f;
  payload.set(JOYCON_NEUTRAL_RUMBLE_BYTES, 1);
  payload.set(JOYCON_NEUTRAL_RUMBLE_BYTES, 5);
  return { reportId: JOYCON_REPORT_RUMBLE_ONLY, payload };
}

/**
 * Build the initialisation subcommand report (ID 0x01, subcommand 0x48) enabling/disabling LRA.
 *
 * Report ID 0x01 is strictly reserved for initialisation subcommands alongside neutral rumble bytes.
 *
 * @param enable True to enable LRA vibration, false to disable.
 * @param packetCounter 4-bit rolling global packet counter (0..15).
 * @returns Encoded HID subcommand output report with reportId = 0x01.
 */
export function buildJoyConEnableVibrationReport(
  enable: boolean,
  packetCounter: number,
): EncodedHidReport {
  const payload = new Uint8Array(new ArrayBuffer(11));
  payload[0] = packetCounter & 0x0f;
  payload.set(JOYCON_NEUTRAL_RUMBLE_BYTES, 1);
  payload.set(JOYCON_NEUTRAL_RUMBLE_BYTES, 5);
  payload[9] = JOYCON_SUBCOMMAND_ENABLE_VIBRATION;
  payload[10] = enable ? 0x01 : 0x00;
  return { reportId: JOYCON_REPORT_SUBCOMMAND, payload };
}

/**
 * Pair a Nintendo Joy-Con / Pro Controller over Chromium WebHID behind the 4-item somatic screen.
 *
 * Uses report 0x01 (subcommand 0x48) once during initialisation, report 0x10 for all live rumble
 * updates, and transmits neutral safe-zero stop frames on tactile-axis withdrawal, visibility hide,
 * window focus loss (blur), pagehide, stop, or transport send errors.
 *
 * @param options Screening confirmation, lifecycle callbacks, document/window hooks, and optional navigator.
 * @returns Connected session handle or explicit unsupported / screen_incomplete / cancelled refusal.
 */
export async function connectJoyConHaptics(options: {
  screen: TactileScreenConfirmation;
  navigator?: WebHidNavigatorLike;
  doc?: Document;
  win?: Pick<Window, "addEventListener" | "removeEventListener">;
  onSafetyStop?: (reason: JoyConSafetyStopReason) => void;
  onTransportTerminated?: (reason: string) => void;
}): Promise<JoyConConnectResult> {
  if (!isWebHidSupported(options.navigator)) {
    return {
      status: "unsupported",
      message:
        "WebHID Joy-Con LRA haptics require Chromium desktop. On Safari, iOS, or Firefox, use audio-routed tactile output instead.",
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
    filters: JOYCON_PRODUCT_IDS.map((productId) => ({
      vendorId: NINTENDO_VENDOR_ID,
      productId,
    })),
  });
  const device = devices[0];
  if (!device) {
    return {
      status: "cancelled",
      message: "No Joy-Con controller was selected.",
    };
  }
  if (!device.opened) {
    await device.open();
  }

  let counter = 0;
  let closed = false;
  let terminatedNotified = false;
  let axisObserver: MutationObserver | null = null;
  const initReport = buildJoyConEnableVibrationReport(true, counter);
  await device.sendReport(initReport.reportId, initReport.payload);

  const doc = options.doc ?? (typeof document !== "undefined" ? document : undefined);
  const win = options.win ?? (typeof window !== "undefined" ? window : undefined);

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
    counter = (counter + 1) & 0x0f;
    const stopReport = buildJoyConStopReport(counter);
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
  const onHidDisconnect = (ev: { readonly device?: unknown }) => {
    if (!ev.device || ev.device === device) {
      void terminateTransport("Joy-Con controller disconnected.");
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

  const session: JoyConHapticSession = {
    productName: device.productName ?? "Joy-Con Controller",
    async sendRumble(command) {
      if (closed) return false;
      if (doc && (doc.visibilityState !== "visible" || !isTactileOutputAllowed(doc))) {
        await sendSafeZero();
        return false;
      }
      counter = (counter + 1) & 0x0f;
      const report = buildJoyConRumbleReport(command, counter);
      try {
        await device.sendReport(report.reportId, report.payload);
        return true;
      } catch {
        await sendSafeZero();
        await terminateTransport("Joy-Con transport write failed — session closed.");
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
