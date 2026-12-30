// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Browser sensor transport plugin registry and /ws/devices URL helper

import { API_BASE } from "./config";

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
  /** Device types with this specific pairing control. Generic serial input has no fixed model. */
  catalogueTypes?: readonly string[];
}

/** The pairing group can take keyboard focus even if its browser API is unavailable. */
export function sensorControlId(plugin: SensorPluginDescriptor): string {
  return `browser-sensor-${plugin.pluginId}`;
}

/** Build the same-origin cookie-authenticated /ws/devices WebSocket URL. */
export function devicesSocketUrl(): string {
  const base =
    API_BASE || (typeof window !== "undefined" ? window.location.origin : "");
  const wsBase = base.replace(/^http/, "ws");
  return `${wsBase}/ws/devices`;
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

const WB = "web_bluetooth" as const;
const WS = "web_serial" as const;
const WU = "web_usb" as const;
const EEG = "eeg.cortical";

const BUILTIN_ROWS: ReadonlyArray<
  readonly [string, string, SensorPluginDescriptor["transport"], string, string, readonly string[]]
> = [
  ["ble.heart_rate_0x180d", "BLE Heart Rate & RR (0x180D)", WB, "ble.hr", "cardiac.rr", ["generic_ble_hr"]],
  ["ble.plx_spo2_0x1822", "BLE Pulse Oximeter SpO2 (0x1822)", WB, "ble.plx", "oximetry.spo2", ["generic_ble_plx"]],
  [
    "ble.health_thermometer_0x1809",
    "BLE Health Thermometer (0x1809)",
    WB,
    "ble.thermometer",
    "thermal.body_temp",
    ["generic_ble_thermometer"],
  ],
  [
    "ble.polar_pmd_ecg_acc",
    "Polar H10 PMD (130 Hz ECG + EDR + 200 Hz ACC)",
    WB,
    "ble.polar_pmd",
    "cardiac.ecg",
    ["polar_h10"],
  ],
  [
    "ble.polar_verity_pmd_ppg_ppi",
    "Polar Verity Sense PMD (55 Hz PPG + PPI + 52 Hz ACC)",
    WB,
    "ble.polar_verity",
    "cardiac.ppg_ppg0",
    ["polar_verity"],
  ],
  ["ble.muse_2_s_eeg_ppg", "Muse 2 / S (256 Hz EEG + 64 Hz PPG + IMU)", WB, "ble.muse", "neuro.eeg", ["muse_2", "muse_s"]],
  [
    "serial.ndjson_frame_v1",
    "USB / Serial Biosignal Stream (NDJSON)",
    WS,
    "serial.biosignal",
    "sensor.generic",
    [],
  ],
  ["serial.openbci_cyton", "OpenBCI Cyton 8-ch (WebSerial)", WS, "openbci.cyton", EEG, ["openbci_cyton"]],
  [
    "serial.openbci_cyton_daisy",
    "OpenBCI Cyton+Daisy 16-ch (WebSerial)",
    WS,
    "openbci.cyton_daisy",
    EEG,
    ["openbci_cyton_daisy"],
  ],
  [
    "usb.openbci_cyton_webusb",
    "OpenBCI Cyton 8-ch (WebUSB FTDI/CP2102)",
    WU,
    "openbci.cyton.usb",
    EEG,
    ["openbci_cyton"],
  ],
  [
    "usb.openbci_cyton_daisy_webusb",
    "OpenBCI Cyton+Daisy 16-ch (WebUSB FTDI/CP2102)",
    WU,
    "openbci.cyton_daisy.usb",
    EEG,
    ["openbci_cyton_daisy"],
  ],
  ["ble.openbci_ganglion", "OpenBCI Ganglion 4-ch (WebBLE)", WB, "openbci.ganglion", EEG, ["openbci_ganglion"]],
];

/** Return all built-in and custom registered browser sensor plugin descriptors. */
export function listSensorPlugins(): SensorPluginDescriptor[] {
  const merged = new Map<string, SensorPluginDescriptor>();
  for (const [pluginId, displayName, transport, defaultStreamId, modality, catalogueTypes] of BUILTIN_ROWS) {
    merged.set(pluginId, { pluginId, displayName, transport, defaultStreamId, modality, catalogueTypes });
  }
  if (customPlugins) {
    for (const [id, item] of customPlugins.entries()) {
      merged.set(id, item);
    }
  }
  return Array.from(merged.values());
}

/** Clear custom registered plugins (preserving built-in BLE and Serial plugins). */
export function resetCustomSensorPlugins(): void {
  if (customPlugins) {
    customPlugins.clear();
    customPlugins = null;
  }
}
