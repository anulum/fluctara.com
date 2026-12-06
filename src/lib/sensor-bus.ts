// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Browser-native universal sensor bus (fluctara.frame.v1 + WebBluetooth / WebSerial)

import { API_BASE } from "./config";
import {
  SIGNAL_FRAME_SCHEMA_V1,
  buildSignalFrame,
  type SignalChannelDescriptor,
  type SignalFrameV1,
  type SignalQualityAnnotation,
} from "./sensor-frame";

export {
  SCIENTIFIC_TIME_SCHEMA_V1,
  SIGNAL_FRAME_SCHEMA_V1,
  buildSignalFrame,
  type BuildSignalFrameInput,
  type FrameProjectionSummary,
  type ProjectedChannelSummary,
  type QualitySeverity,
  type SensorRoutingTier,
  type SignalChannelDescriptor,
  type SignalFrameV1,
  type SignalMissingSpan,
  type SignalQualityAnnotation,
  type SignalSamplePayload,
  type SignalSamplingRate,
  type SignalSourceIdentity,
  type SignalTimeOrigin,
  type SignalTimePoint,
  type SignalTimeRole,
} from "./sensor-frame";

/** Bluetooth SIG Heart Rate GATT service UUID (0x180D). */
export const BLE_HEART_RATE_SERVICE_UUID = 0x180d;

/** Bluetooth SIG Heart Rate Measurement GATT characteristic UUID (0x2A37). */
export const BLE_HEART_RATE_MEASUREMENT_UUID = 0x2a37;

/** Parsed Bluetooth SIG 0x2A37 Heart Rate Measurement notification. */
export interface ParsedBleHeartRate {
  /** Instantaneous heart rate in beats per minute. */
  heartRateBpm: number;
  /** Beat-to-beat RR intervals decoded from 1/1024 s units into milliseconds. */
  rrIntervalsMs: number[];
  /** Whether skin-contact detection is supported by the sensor. */
  contactSupported: boolean;
  /** Whether skin contact is currently detected. */
  contactDetected: boolean;
  /** Optional cumulative energy expended in kilojoules. */
  energyExpendedKj: number | null;
}

/** Minimal Web Bluetooth GATT characteristic contract required for notifications. */
export interface BleCharacteristicLike {
  /** Enable GATT characteristic notifications. */
  startNotifications(): Promise<BleCharacteristicLike>;
  /** Disable GATT characteristic notifications. */
  stopNotifications(): Promise<BleCharacteristicLike>;
  /** Subscribe to characteristic value notifications. */
  addEventListener(type: "characteristicvaluechanged", listener: (ev: Event) => void): void;
  /** Unsubscribe from characteristic value notifications. */
  removeEventListener(type: "characteristicvaluechanged", listener: (ev: Event) => void): void;
  /** Optional GATT write with response (used by Polar PMD control point). */
  writeValue?: (value: BufferSource) => Promise<void>;
  /** Optional GATT write without response (used by Muse 0xFE8D control commands). */
  writeValueWithoutResponse?: (value: BufferSource) => Promise<void>;
  /** Latest characteristic DataView payload. */
  value?: DataView | null;
}

/** Minimal GATT primary service contract. */
export interface BlePrimaryServiceLike {
  /** Resolve a GATT characteristic by UUID. */
  getCharacteristic(characteristic: number | string): Promise<BleCharacteristicLike>;
}

/** Minimal connected GATT server contract. */
export interface BleGattServerConnectionLike {
  /** Resolve a primary GATT service by UUID. */
  getPrimaryService(service: number | string): Promise<BlePrimaryServiceLike>;
}

/** Minimal GATT server handle on a Web Bluetooth device. */
export interface BleGattHandleLike {
  /** Whether the GATT radio link is currently connected. */
  connected?: boolean;
  /** Open the GATT connection to the peripheral. */
  connect(): Promise<BleGattServerConnectionLike>;
  /** Close the GATT connection. */
  disconnect(): void;
}

/** Minimal Web Bluetooth GATT server/device contract for browser sensor connections. */
export interface BleDeviceLike {
  /** Browser-assigned Bluetooth device identifier. */
  id: string;
  /** Optional advertised peripheral name. */
  name?: string | null;
  /** Optional GATT server handle. */
  gatt?: BleGattHandleLike | null;
  /** Optional listener registration for unexpected radio disconnects. */
  addEventListener?: (type: "gattserverdisconnected", listener: () => void) => void;
  /** Optional listener removal for unexpected radio disconnects. */
  removeEventListener?: (type: "gattserverdisconnected", listener: () => void) => void;
}

/** Service filter entry passed to navigator.bluetooth.requestDevice. */
export interface BleServiceFilter {
  /** Required GATT service UUIDs. */
  services: Array<number | string>;
  /** Optional advertised device name prefix filter. */
  namePrefix?: string;
}

/** Options object passed to navigator.bluetooth.requestDevice. */
export interface BleRequestDeviceOptions {
  /** Discovery service filters. */
  filters: BleServiceFilter[];
  /** Optional additional GATT services accessed after connection. */
  optionalServices?: Array<number | string>;
}

/** Minimal Web Bluetooth navigator API surface. */
export interface NavigatorBluetoothLike {
  /** Prompt the user to select a matching BLE peripheral. */
  requestDevice(options: BleRequestDeviceOptions): Promise<BleDeviceLike>;
}

/** Chunk result returned by a Web Serial ReadableStreamDefaultReader. */
export interface SerialReadResult {
  /** Raw byte chunk when done is false. */
  value?: Uint8Array;
  /** Whether the serial stream has ended. */
  done: boolean;
}

/** Minimal reader contract for a Web Serial readable stream. */
export interface SerialStreamReaderLike {
  /** Read the next byte chunk from the serial port. */
  read(): Promise<SerialReadResult>;
  /** Release the reader lock on the stream. */
  releaseLock(): void;
  /** Cancel an in-flight read during hot-unplugging. */
  cancel(): Promise<void>;
}

/** Minimal readable stream wrapper exposed by a Web Serial port. */
export interface SerialReadableLike {
  /** Acquire a stream reader for incoming bytes. */
  getReader(): SerialStreamReaderLike;
}

/** Minimal Web Serial port contract for line-delimited sensor frames. */
export interface SerialPortLike {
  /** Open the serial port at the requested baud rate. */
  open(options: { /** Serial baud rate in bits per second. */ baudRate: number }): Promise<void>;
  /** Close the serial port. */
  close(): Promise<void>;
  /** Readable byte stream while the port is open. */
  readable?: SerialReadableLike | null;
  /** Optional writable byte stream for firmware start/stop commands. */
  writable?: {
    /** Acquire a stream writer for outgoing command bytes. */
    getWriter(): {
      /** Write a byte chunk to the serial port. */
      write(chunk: Uint8Array): Promise<void>;
      /** Release the writer lock. */
      releaseLock(): void;
    };
  } | null;
}

/** Minimal Web Serial navigator API surface. */
export interface NavigatorSerialLike {
  /** Prompt the user to grant access to a serial port. */
  requestPort(): Promise<SerialPortLike>;
}

/** Active browser sensor session supporting clean mid-session hot-unplugging. */
export interface BrowserSensorSession {
  /** Identifier of the sensor plugin driving this session. */
  pluginId: string;
  /** Logical SignalFrame stream identifier. */
  streamId: string;
  /** Concrete child SignalFrame stream identifiers published by multi-stream drivers. */
  childStreamIds?: readonly string[];
  /** Human-readable device label shown in the UI. */
  label: string;
  /** Stop notifications/streams and release hardware handles cleanly. */
  disconnect(): Promise<void>;
}

/** Descriptor for a hot-pluggable browser sensor transport plugin. */
export interface SensorPluginDescriptor {
  /** Unique plugin identifier. */
  pluginId: string;
  /** Human-readable plugin title. */
  displayName: string;
  /** Underlying browser hardware transport API. */
  transport: "web_bluetooth" | "web_serial" | "web_usb";
  /** Default SignalFrame stream_id assigned on connection. */
  defaultStreamId: string;
  /** Primary modality string emitted by the plugin. */
  modality: string;
}

/** Build the same-origin cookie-authenticated /ws/devices WebSocket URL. */
export function devicesSocketUrl(): string {
  const base =
    API_BASE || (typeof window !== "undefined" ? window.location.origin : "");
  const wsBase = base.replace(/^http/, "ws");
  return `${wsBase}/ws/devices`;
}

/** Browser hardware sensor API availability flags. */
export interface BrowserSensorSupport {
  /** Whether navigator.bluetooth is exposed. */
  webBluetooth: boolean;
  /** Whether navigator.serial is exposed. */
  webSerial: boolean;
  /** Whether navigator.usb is exposed. */
  webUsb: boolean;
}

/** Return which browser-native hardware sensor APIs are exposed by a navigator object. */
export function detectBrowserSensorSupport(
  nav:
    | {
        /** Optional Web Bluetooth entry. */
        bluetooth?: unknown;
        /** Optional Web Serial entry. */
        serial?: unknown;
        /** Optional WebUSB entry. */
        usb?: unknown;
      }
    | undefined = typeof navigator !== "undefined"
    ? (navigator as unknown as { bluetooth?: unknown; serial?: unknown; usb?: unknown })
    : undefined,
): BrowserSensorSupport {
  return {
    webBluetooth: Boolean(nav && typeof nav === "object" && nav.bluetooth),
    webSerial: Boolean(nav && typeof nav === "object" && nav.serial),
    webUsb: Boolean(nav && typeof nav === "object" && nav.usb),
  };
}

/**
 * Decode a Bluetooth SIG 0x2A37 Heart Rate Measurement DataView into BPM, 1/1024-s RR
 * intervals converted to milliseconds, and sensor skin-contact status.
 */
export function parseBleHeartRateMeasurement(view: DataView): ParsedBleHeartRate {
  if (view.byteLength < 2) {
    throw new Error("BLE 0x2A37 payload requires at least 2 bytes");
  }
  const flags = view.getUint8(0);
  const isUint16Hr = (flags & 0x01) !== 0;
  const contactBits = (flags >> 1) & 0x03;
  const contactSupported = contactBits === 0x02 || contactBits === 0x03;
  const contactDetected = contactBits === 0x03;
  const hasEnergyExpended = (flags & 0x08) !== 0;
  const hasRrIntervals = (flags & 0x10) !== 0;

  let offset = 1;
  let heartRateBpm: number;
  if (isUint16Hr) {
    if (offset + 2 > view.byteLength) {
      throw new Error("BLE 0x2A37 truncated 16-bit heart-rate field");
    }
    heartRateBpm = view.getUint16(offset, true);
    offset += 2;
  } else {
    heartRateBpm = view.getUint8(offset);
    offset += 1;
  }

  let energyExpendedKj: number | null = null;
  if (hasEnergyExpended) {
    if (offset + 2 > view.byteLength) {
      throw new Error("BLE 0x2A37 truncated energy-expended field");
    }
    energyExpendedKj = view.getUint16(offset, true);
    offset += 2;
  }

  const rrIntervalsMs: number[] = [];
  if (hasRrIntervals) {
    while (offset + 2 <= view.byteLength) {
      const raw1024 = view.getUint16(offset, true);
      rrIntervalsMs.push((raw1024 * 1000) / 1024);
      offset += 2;
    }
  }

  return {
    heartRateBpm,
    rrIntervalsMs,
    contactSupported,
    contactDetected,
    energyExpendedKj,
  };
}

/** Convert a parsed BLE Heart Rate notification into a canonical fluctara.frame.v1 SignalFrame. */
export function bleHeartRateToSignalFrame(
  parsed: ParsedBleHeartRate,
  options: {
    streamId: string;
    sourceId: string;
    epochId: string;
    sequence: number;
    ticksNs?: number;
  },
): SignalFrameV1 {
  const quality: SignalQualityAnnotation[] = [];
  if (parsed.contactSupported) {
    quality.push({
      code: parsed.contactDetected ? "ble.sensor_contact_ok" : "ble.sensor_contact_lost",
      severity: parsed.contactDetected ? "information" : "invalid",
      channel_index: 0,
    });
  }
  const hasRr = parsed.rrIntervalsMs.length > 0;
  return buildSignalFrame({
    streamId: options.streamId,
    sourceId: options.sourceId,
    sourceKind: "wearable.ble.hr_0x180d",
    epochId: options.epochId,
    sequence: options.sequence,
    numeratorHz: 1,
    denominator: 1,
    uncertaintyNs: 8_000_000,
    channels: [
      hasRr
        ? { index: 0, channel_id: "rr0", measure_id: "cardiac.rr", unit_ucum: "ms" }
        : { index: 0, channel_id: "hr0", measure_id: "cardiac.hr", unit_ucum: "{beats}/min" },
    ],
    channelValues: [hasRr ? parsed.rrIntervalsMs : [parsed.heartRateBpm]],
    quality,
    ticksNs: options.ticksNs,
  });
}

let customPlugins: Map<string, SensorPluginDescriptor> | null = null;

/** Register or replace a custom browser sensor transport plugin descriptor. */
export function registerSensorPlugin(descriptor: SensorPluginDescriptor): void {
  if (!descriptor.pluginId.trim()) {
    throw new Error("pluginId must be non-empty");
  }
  if (!customPlugins) {
    customPlugins = new Map<string, SensorPluginDescriptor>();
  }
  customPlugins.set(descriptor.pluginId, descriptor);
}

/** Return all built-in and custom registered browser sensor plugin descriptors. */
export function listSensorPlugins(): SensorPluginDescriptor[] {
  const builtin: SensorPluginDescriptor[] = [
    {
      pluginId: "ble.heart_rate_0x180d",
      displayName: "BLE Heart Rate & RR (0x180D)",
      transport: "web_bluetooth",
      defaultStreamId: "ble.hr",
      modality: "cardiac.rr",
    },
    {
      pluginId: "ble.plx_spo2_0x1822",
      displayName: "BLE Pulse Oximeter SpO2 (0x1822)",
      transport: "web_bluetooth",
      defaultStreamId: "ble.plx",
      modality: "oximetry.spo2",
    },
    {
      pluginId: "ble.health_thermometer_0x1809",
      displayName: "BLE Health Thermometer (0x1809)",
      transport: "web_bluetooth",
      defaultStreamId: "ble.thermometer",
      modality: "thermal.body_temp",
    },
    {
      pluginId: "ble.polar_pmd_ecg_acc",
      displayName: "Polar H10 PMD (130 Hz ECG + ACC)",
      transport: "web_bluetooth",
      defaultStreamId: "ble.polar_pmd",
      modality: "cardiac.ecg",
    },
    {
      pluginId: "ble.muse_2_s_eeg_ppg",
      displayName: "Muse 2 / S (256 Hz EEG + 64 Hz PPG + IMU)",
      transport: "web_bluetooth",
      defaultStreamId: "ble.muse",
      modality: "neuro.eeg",
    },
    {
      pluginId: "serial.ndjson_frame_v1",
      displayName: "USB / Serial Biosignal Stream (NDJSON)",
      transport: "web_serial",
      defaultStreamId: "serial.biosignal",
      modality: "sensor.generic",
    },
    {
      pluginId: "serial.openbci_cyton",
      displayName: "OpenBCI Cyton 8-ch (WebSerial)",
      transport: "web_serial",
      defaultStreamId: "openbci.cyton",
      modality: "eeg.cortical",
    },
    {
      pluginId: "serial.openbci_cyton_daisy",
      displayName: "OpenBCI Cyton+Daisy 16-ch (WebSerial)",
      transport: "web_serial",
      defaultStreamId: "openbci.cyton_daisy",
      modality: "eeg.cortical",
    },
    {
      pluginId: "usb.openbci_cyton_webusb",
      displayName: "OpenBCI Cyton 8-ch (WebUSB FTDI/CP2102)",
      transport: "web_usb",
      defaultStreamId: "openbci.cyton.usb",
      modality: "eeg.cortical",
    },
    {
      pluginId: "usb.openbci_cyton_daisy_webusb",
      displayName: "OpenBCI Cyton+Daisy 16-ch (WebUSB FTDI/CP2102)",
      transport: "web_usb",
      defaultStreamId: "openbci.cyton_daisy.usb",
      modality: "eeg.cortical",
    },
    {
      pluginId: "ble.openbci_ganglion",
      displayName: "OpenBCI Ganglion 4-ch (WebBLE)",
      transport: "web_bluetooth",
      defaultStreamId: "openbci.ganglion",
      modality: "eeg.cortical",
    },
  ];
  const merged = new Map<string, SensorPluginDescriptor>();
  for (const item of builtin) {
    merged.set(item.pluginId, item);
  }
  if (customPlugins) {
    for (const [id, item] of customPlugins.entries()) {
      merged.set(id, item);
    }
  }
  return Array.from(merged.values());
}

/** Clear custom registered plugins (preserving built-in BLE 0x180D and Serial NDJSON plugins). */
export function resetCustomSensorPlugins(): void {
  if (customPlugins) {
    customPlugins.clear();
    customPlugins = null;
  }
}

/**
 * Connect to a Bluetooth SIG 0x180D Heart Rate peripheral via Web Bluetooth and stream
 * canonical fluctara.frame.v1 frames until disconnect() is invoked.
 */
export async function connectBleHeartRateSensor(options: {
  bluetooth: NavigatorBluetoothLike;
  onFrame: (frame: SignalFrameV1, parsed: ParsedBleHeartRate) => void;
  streamId?: string;
  epochId?: string;
}): Promise<BrowserSensorSession> {
  const streamId = options.streamId ?? "ble.hr";
  const epochId = options.epochId ?? `ble-ep-${Date.now()}`;
  const device = await options.bluetooth.requestDevice({
    filters: [{ services: [BLE_HEART_RATE_SERVICE_UUID] }],
  });
  if (!device.gatt) {
    throw new Error("Selected Bluetooth device does not expose a GATT server");
  }
  const server = await device.gatt.connect();
  const service = await server.getPrimaryService(BLE_HEART_RATE_SERVICE_UUID);
  const characteristic = await service.getCharacteristic(BLE_HEART_RATE_MEASUREMENT_UUID);

  let seq = 0;
  const sourceId = device.id || "ble-hr-device";
  const listener = (ev: Event) => {
    const target = ev.target as { value?: DataView | null } | null;
    const view = target?.value ?? characteristic.value;
    if (!view) return;
    seq += 1;
    const parsed = parseBleHeartRateMeasurement(view);
    const frame = bleHeartRateToSignalFrame(parsed, {
      streamId,
      sourceId,
      epochId,
      sequence: seq,
    });
    options.onFrame(frame, parsed);
  };

  characteristic.addEventListener("characteristicvaluechanged", listener);
  await characteristic.startNotifications();

  return {
    pluginId: "ble.heart_rate_0x180d",
    streamId,
    label: device.name || sourceId,
    async disconnect(): Promise<void> {
      characteristic.removeEventListener("characteristicvaluechanged", listener);
      try {
        await characteristic.stopNotifications();
      } catch {
        // Peripheral may already have disconnected at the radio layer.
      }
      if (device.gatt?.connected !== false) {
        device.gatt?.disconnect();
      }
    },
  };
}

/** Parse one newline-delimited JSON line from a Web Serial sensor into a SignalFrameV1. */
export function parseSerialSensorLine(
  line: string,
  defaults: { streamId: string; sourceId: string; epochId: string; sequence: number },
): SignalFrameV1 {
  const parsed = JSON.parse(line) as Record<string, unknown>;
  if (parsed.schema === SIGNAL_FRAME_SCHEMA_V1 && parsed.frame_type === "signal") {
    return parsed as unknown as SignalFrameV1;
  }
  const sampleRateHz = Number(parsed.sample_rate_hz ?? 250);
  const measureId = typeof parsed.measure_id === "string" ? parsed.measure_id : "eeg.generic";
  const unitUcum = typeof parsed.unit_ucum === "string" ? parsed.unit_ucum : "uV";
  const rawChannels = parsed.channels;
  if (!Array.isArray(rawChannels) || rawChannels.length === 0) {
    throw new Error("Serial compact frame requires a non-empty channels array");
  }
  const channelValues = rawChannels.map((ch) => {
    if (!Array.isArray(ch)) {
      throw new Error("Each channel in a compact serial frame must be a sample array");
    }
    return ch.map((v) => Number(v));
  });
  const descriptors: SignalChannelDescriptor[] = channelValues.map((_, idx) => ({
    index: idx,
    channel_id: `ch${idx}`,
    measure_id: measureId,
    unit_ucum: unitUcum,
  }));
  return buildSignalFrame({
    streamId: typeof parsed.stream_id === "string" ? parsed.stream_id : defaults.streamId,
    sourceId: defaults.sourceId,
    sourceKind: "serial.ndjson",
    epochId: defaults.epochId,
    sequence: defaults.sequence,
    numeratorHz: Math.round(sampleRateHz),
    denominator: 1,
    uncertaintyNs: 2_000_000,
    channels: descriptors,
    channelValues,
  });
}

/**
 * Connect to a USB/UART biosignal peripheral via Web Serial and stream newline-delimited
 * JSON frames as canonical fluctara.frame.v1 payloads until disconnect() is called.
 */
export async function connectSerialNdjsonSensor(options: {
  serial: NavigatorSerialLike;
  onFrame: (frame: SignalFrameV1) => void;
  onError?: (err: Error) => void;
  baudRate?: number;
  streamId?: string;
  epochId?: string;
}): Promise<BrowserSensorSession> {
  const streamId = options.streamId ?? "serial.biosignal";
  const epochId = options.epochId ?? `serial-ep-${Date.now()}`;
  const port = await options.serial.requestPort();
  await port.open({ baudRate: options.baudRate ?? 115_200 });
  if (!port.readable) {
    await port.close();
    throw new Error("Serial port did not expose a readable stream");
  }
  const reader = port.readable.getReader();
  const decoder = new TextDecoder();
  let active = true;
  let seq = 0;
  let buffer = "";

  const pump = async (): Promise<void> => {
    try {
      while (active) {
        const { value, done } = await reader.read();
        if (done || !active) break;
        if (!value) continue;
        buffer += decoder.decode(value, { stream: true });
        let nl = buffer.indexOf("\n");
        while (nl >= 0) {
          const line = buffer.slice(0, nl).trim();
          buffer = buffer.slice(nl + 1);
          if (line.length > 0) {
            seq += 1;
            try {
              const frame = parseSerialSensorLine(line, {
                streamId,
                sourceId: "web-serial-port",
                epochId,
                sequence: seq,
              });
              options.onFrame(frame);
            } catch (parseErr) {
              options.onError?.(
                parseErr instanceof Error ? parseErr : new Error("Invalid serial sensor line"),
              );
            }
          }
          nl = buffer.indexOf("\n");
        }
      }
    } catch (readErr) {
      if (active) {
        options.onError?.(
          readErr instanceof Error ? readErr : new Error("Serial sensor read failed"),
        );
      }
    } finally {
      reader.releaseLock();
    }
  };
  const loopPromise = pump();

  return {
    pluginId: "serial.ndjson_frame_v1",
    streamId,
    label: "USB Serial Sensor",
    async disconnect(): Promise<void> {
      active = false;
      try {
        await reader.cancel();
      } catch {
        // Stream may already have closed.
      }
      await loopPromise;
      try {
        await port.close();
      } catch {
        // Port may already be closed.
      }
    },
  };
}
