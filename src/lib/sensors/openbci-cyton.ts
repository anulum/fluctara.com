// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Browser OpenBCI Cyton (8-ch 250 Hz) & Cyton+Daisy (16-ch 125 Hz) binary decoder

import {
  buildSignalFrame,
  type BrowserSensorSession,
  type NavigatorSerialLike,
  type SignalChannelDescriptor,
  type SignalFrameV1,
  type SignalMissingSpan,
  type SignalQualityAnnotation,
} from "../sensor-bus";
import {
  openWebUsbSerialTransport,
  wrapWebSerialTransport,
  type ByteStreamTransportLike,
  type NavigatorUsbLike,
  type WebUsbDeviceFilter,
} from "./webusb-serial";

/** Exact byte length of one OpenBCI Cyton/Daisy binary packet (0xA0..0xC0..0xC6). */
export const OPENBCI_PACKET_BYTES = 33;

/** Leading header byte of every OpenBCI Cyton/Daisy binary frame. */
export const OPENBCI_START_BYTE = 0xa0;

/** Stop byte for standard 3-axis accelerometer aux mode. */
export const OPENBCI_STOP_STANDARD_ACCEL = 0xc0;

/** Stop byte for standard raw 6-byte aux mode. */
export const OPENBCI_STOP_STANDARD_RAW_AUX = 0xc1;

/** Stop byte for user-defined 6-byte aux mode. */
export const OPENBCI_STOP_USER_DEFINED = 0xc2;

/** Stop byte for time-synced set-with-accel mode (4-byte BE board ms timestamp). */
export const OPENBCI_STOP_TIME_SYNCED_SET_ACCEL = 0xc3;

/** Stop byte for time-synced accel mode (4-byte BE board ms timestamp). */
export const OPENBCI_STOP_TIME_SYNCED_ACCEL = 0xc4;

/** Stop byte for time-synced set-with-raw-aux mode (4-byte BE board ms timestamp). */
export const OPENBCI_STOP_TIME_SYNCED_SET_RAW_AUX = 0xc5;

/** Stop byte for time-synced raw-aux mode (4-byte BE board ms timestamp). */
export const OPENBCI_STOP_TIME_SYNCED_RAW_AUX = 0xc6;

/** ADS1299 internal reference voltage (4.5 V). */
export const ADS1299_VREF_VOLTS = 4.5;

/** Default OpenBCI Cyton ADS1299 PGA gain (24x). */
export const ADS1299_DEFAULT_GAIN = 24;

/** Full-scale positive 24-bit signed integer magnitude (2^23 - 1). */
export const ADS1299_FULL_SCALE_COUNTS = 8_388_607;

/** OpenBCI Cyton scale factor in microvolts per ADC count at 24x gain (0.022351744455 µV/LSB). */
export const OPENBCI_CYTON_UV_PER_COUNT =
  (ADS1299_VREF_VOLTS / ADS1299_DEFAULT_GAIN / ADS1299_FULL_SCALE_COUNTS) * 1e6;

/** OpenBCI LIS3DH accelerometer scale factor in g per signed 16-bit count (0.002 / 16 g/LSB). */
export const OPENBCI_ACCEL_G_PER_COUNT = 0.002 / 16;

/** Standard OpenBCI Cyton serial baud rate. */
export const OPENBCI_CYTON_BAUD_RATE = 115_200;

/** ASCII command byte (`'b'`) starting binary streaming on OpenBCI Cyton/Daisy firmware. */
export const OPENBCI_CMD_START_STREAM = new Uint8Array([0x62]);

/** ASCII command byte (`'s'`) stopping binary streaming on OpenBCI Cyton/Daisy firmware. */
export const OPENBCI_CMD_STOP_STREAM = new Uint8Array([0x73]);

/** ASCII command byte (`'C'`) attaching 16-channel Daisy mode on OpenBCI Cyton firmware. */
export const OPENBCI_CMD_DAISY_16CH = new Uint8Array([0x43]);

/** ASCII command byte (`'v'`) requesting a soft reset and `$$$` startup-ready banner. */
export const OPENBCI_CMD_SOFT_RESET = new Uint8Array([0x76]);

/** Default 10-20 electrode channel labels for 8-channel OpenBCI Cyton. */
export const OPENBCI_CYTON_CHANNEL_MAP = [
  "Fp1",
  "Fp2",
  "C3",
  "C4",
  "P7",
  "P8",
  "O1",
  "O2",
] as const;

/** Default 10-20 electrode channel labels for 16-channel OpenBCI Cyton+Daisy. */
export const OPENBCI_DAISY_CHANNEL_MAP = [
  ...OPENBCI_CYTON_CHANNEL_MAP,
  "F7",
  "F8",
  "F3",
  "F4",
  "T7",
  "T8",
  "P3",
  "P4",
] as const;

/** Decoded OpenBCI Cyton auxiliary payload (bytes 26..31) keyed by stop byte 0xC0..0xC6. */
export interface OpenBciAuxPayload {
  /** Stop byte identifying aux payload interpretation (0xC0..0xC6). */
  stopByte: number;
  /** Semantic aux mode label. */
  mode:
    | "standard_accel"
    | "standard_raw_aux"
    | "user_defined"
    | "time_synced_set_accel"
    | "time_synced_accel"
    | "time_synced_set_raw_aux"
    | "time_synced_raw_aux";
  /** Decoded 3-axis accelerometer sample in g when present (non-zero 0xC0 frame). */
  accelG: [number, number, number] | null;
  /** Decoded board millisecond timestamp for time-synced stop bytes (0xC3..0xC6). */
  boardTimestampMs: number | null;
  /** Raw 6 auxiliary bytes preserved for diagnostics. */
  rawBytes: Uint8Array;
}

/** One decoded OpenBCI Cyton (8-ch) or Cyton+Daisy (16-ch) EEG sample. */
export interface OpenBciDecodedSample {
  /** 8-bit wrapping packet sample number (0..255). */
  sampleNumber: number;
  /** Microvolt channel values (length 8 for Cyton, 16 for Cyton+Daisy). */
  eegMicrovolts: number[];
  /** Auxiliary payload decoded from stop byte and bytes 26..31. */
  aux: OpenBciAuxPayload;
  /** Number of dropped raw packets detected immediately prior to this sample. */
  droppedPackets: number;
  /** Number of framing resynchronisation bytes skipped prior to this packet. */
  resyncBytesSkipped: number;
}

/** Compute ADS1299 microvolts-per-count scale factor for a given PGA gain and Vref. */
export function computeAds1299UvPerCount(
  gain = ADS1299_DEFAULT_GAIN,
  vRefVolts = ADS1299_VREF_VOLTS,
): number {
  if (!Number.isFinite(gain) || gain <= 0 || !Number.isFinite(vRefVolts) || vRefVolts <= 0) {
    throw new Error("ADS1299 gain and vRefVolts must be positive finite numbers");
  }
  return (vRefVolts / gain / ADS1299_FULL_SCALE_COUNTS) * 1e6;
}

/**
 * Decode a signed 24-bit big-endian two's-complement integer from a byte slice.
 * Handles exact rails: 0x800000 -> -8388608, 0x7FFFFF -> +8388607, 0xFFFFFF -> -1.
 */
export function decodeSigned24BitBe(bytes: Uint8Array, offset: number): number {
  if (offset < 0 || offset + 3 > bytes.byteLength) {
    throw new Error("Insufficient bytes for 24-bit big-endian sample");
  }
  const raw = (bytes[offset] << 16) | (bytes[offset + 1] << 8) | bytes[offset + 2];
  return (raw & 0x800000) !== 0 ? raw | ~0xffffff : raw;
}

/** Check whether a byte is a valid OpenBCI Cyton/Daisy stop byte (0xC0..0xC6). */
export function isValidOpenBciStopByte(stopByte: number): boolean {
  return stopByte >= OPENBCI_STOP_STANDARD_ACCEL && stopByte <= OPENBCI_STOP_TIME_SYNCED_RAW_AUX;
}

function decodeSigned16BitBe(bytes: Uint8Array, offset: number): number {
  const raw = (bytes[offset] << 8) | bytes[offset + 1];
  return (raw & 0x8000) !== 0 ? raw | ~0xffff : raw;
}

function decodeUint32BitBe(bytes: Uint8Array, offset: number): number {
  return (
    ((bytes[offset] << 24) |
      (bytes[offset + 1] << 16) |
      (bytes[offset + 2] << 8) |
      bytes[offset + 3]) >>>
    0
  );
}

/** Decode the 6-byte auxiliary section (bytes 26..31) according to stop byte 0xC0..0xC6. */
export function parseOpenBciAux(stopByte: number, auxBytes: Uint8Array): OpenBciAuxPayload {
  if (auxBytes.byteLength !== 6) {
    throw new Error("OpenBCI aux payload must be exactly 6 bytes");
  }
  const rawBytes = new Uint8Array(auxBytes);
  switch (stopByte) {
    case OPENBCI_STOP_STANDARD_ACCEL: {
      const ax = decodeSigned16BitBe(auxBytes, 0);
      const ay = decodeSigned16BitBe(auxBytes, 2);
      const az = decodeSigned16BitBe(auxBytes, 4);
      const hasAccel = ax !== 0 || ay !== 0 || az !== 0;
      return {
        stopByte,
        mode: "standard_accel",
        accelG: hasAccel
          ? [
              ax * OPENBCI_ACCEL_G_PER_COUNT,
              ay * OPENBCI_ACCEL_G_PER_COUNT,
              az * OPENBCI_ACCEL_G_PER_COUNT,
            ]
          : null,
        boardTimestampMs: null,
        rawBytes,
      };
    }
    case OPENBCI_STOP_STANDARD_RAW_AUX:
      return { stopByte, mode: "standard_raw_aux", accelG: null, boardTimestampMs: null, rawBytes };
    case OPENBCI_STOP_USER_DEFINED:
      return { stopByte, mode: "user_defined", accelG: null, boardTimestampMs: null, rawBytes };
    case OPENBCI_STOP_TIME_SYNCED_SET_ACCEL:
      return {
        stopByte,
        mode: "time_synced_set_accel",
        accelG: null,
        boardTimestampMs: decodeUint32BitBe(auxBytes, 2),
        rawBytes,
      };
    case OPENBCI_STOP_TIME_SYNCED_ACCEL:
      return {
        stopByte,
        mode: "time_synced_accel",
        accelG: null,
        boardTimestampMs: decodeUint32BitBe(auxBytes, 2),
        rawBytes,
      };
    case OPENBCI_STOP_TIME_SYNCED_SET_RAW_AUX:
      return {
        stopByte,
        mode: "time_synced_set_raw_aux",
        accelG: null,
        boardTimestampMs: decodeUint32BitBe(auxBytes, 2),
        rawBytes,
      };
    case OPENBCI_STOP_TIME_SYNCED_RAW_AUX:
      return {
        stopByte,
        mode: "time_synced_raw_aux",
        accelG: null,
        boardTimestampMs: decodeUint32BitBe(auxBytes, 2),
        rawBytes,
      };
    default:
      throw new Error(`Unsupported OpenBCI stop byte 0x${stopByte.toString(16)}`);
  }
}

/**
 * Streaming framed binary parser for OpenBCI Cyton (8-ch 250 Hz) and Cyton+Daisy (16-ch 125 Hz).
 * Handles arbitrary byte fragmentation, mid-stream framing resynchronisation, modulo-256 packet
 * drop tracking, and official Cyton+Daisy odd/even sample averaging.
 */
export class OpenBciCytonParser {
  /** Whether packets interleave the Daisy board's eight channels (16 channels at 125 Hz). */
  readonly daisyMode: boolean;
  /** Microvolts per ADS1299 count for the configured gain and reference voltage. */
  readonly uvPerCount: number;

  private buffer: number[] = [];
  private lastSampleNumber: number | null = null;
  private totalDropped = 0;
  private totalResyncBytes = 0;
  private pendingResyncBytes = 0;

  // Cyton+Daisy 16-channel odd/even pairing state
  private pendingOddCyton: number[] | null = null;
  private prevOddCyton: number[] | null = null;
  private prevEvenDaisy: number[] | null = null;
  private pendingOddDrops = 0;

  constructor(options: { daisyMode?: boolean; gain?: number; vRefVolts?: number } = {}) {
    this.daisyMode = options.daisyMode ?? false;
    this.uvPerCount = computeAds1299UvPerCount(
      options.gain ?? ADS1299_DEFAULT_GAIN,
      options.vRefVolts ?? ADS1299_VREF_VOLTS,
    );
  }

  /** Total cumulative raw packets dropped since parser creation or reset. */
  get droppedPacketsTotal(): number {
    return this.totalDropped;
  }

  /** Total cumulative malformed bytes skipped while searching for 0xA0..0xC0..0xC6 frames. */
  get resyncBytesTotal(): number {
    return this.totalResyncBytes;
  }

  /** Reset framing buffer, sequence tracker, and Daisy odd/even pairing state. */
  reset(): void {
    this.buffer = [];
    this.lastSampleNumber = null;
    this.totalDropped = 0;
    this.totalResyncBytes = 0;
    this.pendingResyncBytes = 0;
    this.pendingOddCyton = null;
    this.prevOddCyton = null;
    this.prevEvenDaisy = null;
    this.pendingOddDrops = 0;
  }

  /** Feed an arbitrary chunk of raw serial bytes and return all decoded samples. */
  push(chunk: Uint8Array): OpenBciDecodedSample[] {
    for (let i = 0; i < chunk.byteLength; i += 1) {
      this.buffer.push(chunk[i]);
    }
    const decoded: OpenBciDecodedSample[] = [];
    let offset = 0;

    while (this.buffer.length - offset >= OPENBCI_PACKET_BYTES) {
      if (this.buffer[offset] !== OPENBCI_START_BYTE) {
        offset += 1;
        this.totalResyncBytes += 1;
        this.pendingResyncBytes += 1;
        continue;
      }
      const stopByte = this.buffer[offset + OPENBCI_PACKET_BYTES - 1];
      if (!isValidOpenBciStopByte(stopByte)) {
        offset += 1;
        this.totalResyncBytes += 1;
        this.pendingResyncBytes += 1;
        continue;
      }

      const packet = Uint8Array.from(this.buffer.slice(offset, offset + OPENBCI_PACKET_BYTES));
      offset += OPENBCI_PACKET_BYTES;

      const sampleNumber = packet[1];
      let dropped = 0;
      if (this.lastSampleNumber !== null) {
        const expected = (this.lastSampleNumber + 1) & 0xff;
        if (sampleNumber !== expected) {
          dropped = (sampleNumber - expected) & 0xff;
          this.totalDropped += dropped;
        }
      }
      this.lastSampleNumber = sampleNumber;

      const channels8: number[] = new Array(8);
      for (let ch = 0; ch < 8; ch += 1) {
        const signed = decodeSigned24BitBe(packet, 2 + ch * 3);
        channels8[ch] = signed * this.uvPerCount;
      }
      const aux = parseOpenBciAux(stopByte, packet.subarray(26, 32));
      const resyncSkipped = this.pendingResyncBytes;
      this.pendingResyncBytes = 0;

      if (!this.daisyMode) {
        decoded.push({
          sampleNumber,
          eegMicrovolts: channels8,
          aux,
          droppedPackets: dropped,
          resyncBytesSkipped: resyncSkipped,
        });
        continue;
      }

      // Cyton+Daisy 16-ch mode (125 Hz): odd packet = Cyton ch 1..8, even packet = Daisy ch 9..16
      if (dropped > 0) {
        // Drop broke contiguous odd/even averaging continuity; clear previous averages and
        // accumulate raw 250 Hz dropped packets until the next complete 16-ch pair emits.
        this.prevOddCyton = null;
        this.prevEvenDaisy = null;
        this.pendingOddDrops += dropped;
        if (sampleNumber % 2 === 1) {
          this.pendingOddCyton = channels8;
          continue;
        }
        // Even packet arrived right after drop with no fresh odd half; wait for next odd
        // while preserving pendingOddDrops so the recovered pair records the discontinuity.
        this.pendingOddCyton = null;
        continue;
      }

      if (sampleNumber % 2 === 1) {
        this.pendingOddCyton = channels8;
        // Preserve any prior pendingOddDrops across an unmatched even packet after a gap.
      } else if (this.pendingOddCyton !== null) {
        const cytonHalf =
          this.prevOddCyton !== null
            ? this.pendingOddCyton.map((v, idx) => (v + this.prevOddCyton![idx]) * 0.5)
            : this.pendingOddCyton;
        const daisyHalf =
          this.prevEvenDaisy !== null
            ? channels8.map((v, idx) => (v + this.prevEvenDaisy![idx]) * 0.5)
            : channels8;
        this.prevOddCyton = this.pendingOddCyton;
        this.prevEvenDaisy = channels8;
        this.pendingOddCyton = null;
        const combinedDrops = this.pendingOddDrops;
        this.pendingOddDrops = 0;
        decoded.push({
          sampleNumber,
          eegMicrovolts: [...cytonHalf, ...daisyHalf],
          aux,
          droppedPackets: combinedDrops,
          resyncBytesSkipped: resyncSkipped,
        });
      }
    }

    if (offset > 0) {
      this.buffer = this.buffer.slice(offset);
    }
    return decoded;
  }
}

/** Build a canonical fluctara.frame.v1 SignalFrame from a batch of decoded OpenBCI Cyton/Daisy samples. */
export function openBciSamplesToSignalFrame(
  samples: readonly OpenBciDecodedSample[],
  options: {
    daisyMode: boolean;
    streamId: string;
    sourceId: string;
    epochId: string;
    sequence: number;
    transportKind: "web_serial" | "web_usb";
    ticksNs?: number;
  },
): SignalFrameV1 {
  if (samples.length === 0) {
    throw new Error("Cannot build OpenBCI SignalFrame from empty sample batch");
  }
  const channelMap = options.daisyMode ? OPENBCI_DAISY_CHANNEL_MAP : OPENBCI_CYTON_CHANNEL_MAP;
  const channelCount = channelMap.length;
  const channels: SignalChannelDescriptor[] = channelMap.map((site, index) => ({
    index,
    channel_id: `eeg.${site.toLowerCase()}`,
    measure_id: "eeg.cortical",
    unit_ucum: "uV",
  }));

  const channelValues: number[][] = Array.from({ length: channelCount }, () =>
    new Array<number>(samples.length),
  );
  const quality: SignalQualityAnnotation[] = [];
  const missing: SignalMissingSpan[] = [];

  let batchDrops = 0;
  let batchResync = 0;
  for (let sIdx = 0; sIdx < samples.length; sIdx += 1) {
    const sample = samples[sIdx];
    for (let ch = 0; ch < channelCount; ch += 1) {
      channelValues[ch][sIdx] = sample.eegMicrovolts[ch];
    }
    if (sample.droppedPackets > 0) {
      batchDrops += sample.droppedPackets;
    }
    batchResync += sample.resyncBytesSkipped;
  }

  if (batchDrops > 0) {
    const unitNote = options.daisyMode
      ? `${batchDrops} raw 250 Hz packet(s) (~${Math.ceil(batchDrops / 2)} 125 Hz pair(s))`
      : `${batchDrops} 250 Hz packet(s)`;
    quality.push({
      code: "openbci.packet_drop",
      severity: batchDrops >= 3 ? "invalid" : "warning",
      channel_index: null,
      detail: `Dropped ${unitNote} before frame ${options.sequence}`,
    });
  }
  if (batchResync > 0) {
    quality.push({
      code: "openbci.framing_resync",
      severity: "warning",
      channel_index: null,
      detail: `Skipped ${batchResync} framing resynchronisation byte(s)`,
    });
  }

  return buildSignalFrame({
    streamId: options.streamId,
    sourceId: options.sourceId,
    sourceKind: options.daisyMode
      ? `neuro.${options.transportKind}.openbci_cyton_daisy`
      : `neuro.${options.transportKind}.openbci_cyton`,
    manufacturer: "OpenBCI",
    model: options.daisyMode ? "Cyton+Daisy 16-ch" : "Cyton 8-ch",
    epochId: options.epochId,
    sequence: options.sequence,
    numeratorHz: options.daisyMode ? 125 : 250,
    denominator: 1,
    uncertaintyNs: 4_000_000,
    channels,
    channelValues,
    quality,
    missing,
    ticksNs: options.ticksNs,
  });
}

async function awaitOpenBciStartupReady(
  transport: ByteStreamTransportLike,
  timeoutMs: number,
): Promise<Uint8Array> {
  const decoder = new TextDecoder("ascii", { fatal: false });
  const collected: number[] = [];
  const deadline = Date.now() + timeoutMs;

  while (true) {
    const remaining = deadline - Date.now();
    if (remaining <= 0) {
      throw new Error(`OpenBCI Cyton startup-ready marker ($$$) timed out after ${timeoutMs} ms`);
    }
    let timer: ReturnType<typeof setTimeout> | null = null;
    const chunk = await Promise.race([
      transport.read(),
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () =>
            reject(
              new Error(`OpenBCI Cyton startup-ready marker ($$$) timed out after ${timeoutMs} ms`),
            ),
          remaining,
        );
      }),
    ]).finally(() => {
      if (timer !== null) clearTimeout(timer);
    });
    if (chunk === null) {
      throw new Error("OpenBCI Cyton transport closed before emitting startup-ready marker ($$$)");
    }
    for (let i = 0; i < chunk.byteLength; i += 1) {
      collected.push(chunk[i]);
    }
    if (collected.length > 8192) {
      throw new Error("OpenBCI Cyton startup banner exceeded 8192 bytes without $$$ marker");
    }
    const text = decoder.decode(Uint8Array.from(collected));
    const markerIdx = text.indexOf("$$$");
    if (markerIdx !== -1) {
      const banner = text.slice(0, markerIdx);
      if (/\b(?:failure|error)\b/i.test(banner)) {
        throw new Error(`OpenBCI Cyton reported startup error: ${banner.trim()}`);
      }
      const trailingStart = markerIdx + 3;
      return Uint8Array.from(collected.slice(trailingStart));
    }
  }
}

/**
 * Connect to an OpenBCI Cyton (8-ch) or Cyton+Daisy (16-ch) headset over WebSerial or
 * WebUSB (FTDI/CP2102) and emit canonical fluctara.frame.v1 SignalFrames.
 *
 * Waits for the Cyton firmware ready banner (`$$$`) after soft reset (`v`) before enabling
 * Daisy (`C`) and streaming (`b`), closes the transport on startup or terminal read failure,
 * and invokes `onUnexpectedDisconnect` idempotently when the stream terminates unexpectedly.
 */
export async function connectOpenBciCytonSensor(options: {
  serial?: NavigatorSerialLike;
  usb?: NavigatorUsbLike;
  usbFilters?: readonly WebUsbDeviceFilter[];
  daisyMode?: boolean;
  baudRate?: number;
  frameBatchSamples?: number;
  waitForReady?: boolean;
  startupTimeoutMs?: number;
  streamId?: string;
  epochId?: string;
  onFrame: (frame: SignalFrameV1, samples: OpenBciDecodedSample[]) => void;
  onError?: (err: Error) => void;
  onUnexpectedDisconnect?: () => void;
}): Promise<BrowserSensorSession> {
  const daisyMode = options.daisyMode ?? false;
  const baudRate = options.baudRate ?? OPENBCI_CYTON_BAUD_RATE;
  const batchTarget = options.frameBatchSamples ?? (daisyMode ? 8 : 16);
  const waitForReady = options.waitForReady ?? true;
  const startupTimeoutMs = options.startupTimeoutMs ?? 3_000;
  const defaultStreamId = daisyMode ? "openbci.cyton_daisy" : "openbci.cyton";
  const streamId = options.streamId ?? defaultStreamId;
  const epochId = options.epochId ?? `openbci-ep-${Date.now()}`;

  let transport: ByteStreamTransportLike;
  if (options.serial) {
    const port = await options.serial.requestPort();
    await port.open({ baudRate });
    transport = wrapWebSerialTransport(
      port,
      daisyMode ? "OpenBCI Cyton+Daisy (WebSerial)" : "OpenBCI Cyton (WebSerial)",
    );
  } else if (options.usb) {
    transport = await openWebUsbSerialTransport({
      usb: options.usb,
      baudRate,
      filters: options.usbFilters,
    });
  } else {
    throw new Error("Either WebSerial or WebUSB must be supplied to connect OpenBCI Cyton");
  }

  let trailingStartupBytes: Uint8Array = new Uint8Array(0);
  try {
    if (waitForReady) {
      await transport.write(OPENBCI_CMD_SOFT_RESET);
      trailingStartupBytes = await awaitOpenBciStartupReady(transport, startupTimeoutMs);
    }
    if (daisyMode) {
      await transport.write(OPENBCI_CMD_DAISY_16CH);
    }
    await transport.write(OPENBCI_CMD_START_STREAM);
  } catch (err) {
    try {
      await transport.close();
    } catch {
      // Preserve primary startup failure even if transport close also throws.
    }
    throw err;
  }

  const parser = new OpenBciCytonParser({ daisyMode });
  const pending: OpenBciDecodedSample[] = [];
  let active = true;
  let transportClosed = false;
  let disconnectNotified = false;
  let seq = 0;

  const closeTransportOnce = async (): Promise<void> => {
    if (transportClosed) return;
    transportClosed = true;
    try {
      await transport.close();
    } catch {
      // Ignore secondary transport close errors once shutting down.
    }
  };

  const notifyUnexpectedDisconnectOnce = (): void => {
    if (disconnectNotified) return;
    disconnectNotified = true;
    options.onUnexpectedDisconnect?.();
  };

  const flushBatch = (): void => {
    while (pending.length >= batchTarget) {
      const batch = pending.splice(0, batchTarget);
      seq += 1;
      const frame = openBciSamplesToSignalFrame(batch, {
        daisyMode,
        streamId,
        sourceId: `${transport.transportKind}-openbci`,
        epochId,
        sequence: seq,
        transportKind: transport.transportKind,
      });
      options.onFrame(frame, batch);
    }
  };

  if (trailingStartupBytes.byteLength > 0) {
    const initialDecoded = parser.push(trailingStartupBytes);
    if (initialDecoded.length > 0) {
      pending.push(...initialDecoded);
      flushBatch();
    }
  }

  const pump = async (): Promise<void> => {
    let terminatedUnexpectedly = false;
    try {
      while (active) {
        const chunk = await transport.read();
        if (!active) break;
        if (chunk === null) {
          if (active) {
            terminatedUnexpectedly = true;
            options.onError?.(
              new Error("OpenBCI Cyton device ended the stream unexpectedly"),
            );
          }
          break;
        }
        if (chunk.byteLength === 0) continue;
        const decoded = parser.push(chunk);
        if (decoded.length > 0) {
          pending.push(...decoded);
          flushBatch();
        }
      }
    } catch (err) {
      if (active) {
        terminatedUnexpectedly = true;
        const msg =
          err instanceof Error
            ? err.message
            : typeof err === "object" &&
                err !== null &&
                "message" in err &&
                typeof (err as { message?: unknown }).message === "string" &&
                (err as { message: string }).message.length > 0
              ? (err as { message: string }).message
              : "OpenBCI Cyton binary stream read failed";
        options.onError?.(err instanceof Error ? err : new Error(msg));
      }
    } finally {
      if (terminatedUnexpectedly && active) {
        active = false;
        await closeTransportOnce();
        notifyUnexpectedDisconnectOnce();
      }
    }
  };
  const loopPromise = pump();

  return {
    pluginId:
      transport.transportKind === "web_usb"
        ? daisyMode
          ? "usb.openbci_cyton_daisy_webusb"
          : "usb.openbci_cyton_webusb"
        : daisyMode
          ? "serial.openbci_cyton_daisy"
          : "serial.openbci_cyton",
    streamId,
    label: transport.label,
    async disconnect(): Promise<void> {
      const wasActive = active;
      active = false;
      if (wasActive && !transportClosed) {
        try {
          await transport.write(OPENBCI_CMD_STOP_STREAM);
        } catch {
          // Dongle may already be unplugged.
        }
      }
      await closeTransportOnce();
      await loopPromise;
    },
  };
}
