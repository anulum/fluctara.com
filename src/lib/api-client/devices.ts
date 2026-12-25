// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Backend client: biosignal device catalogue, connections and live frames

/**
 * Types and client methods for `/api/v1/devices`: the catalogue with each device's
 * transport paths and integration status (no device is hardware-qualified), opening and
 * closing the caller's connections, their status, and the latest sample frame.
 *
 * @module
 */
import { request } from "./transport";

/** What exists for one way a device's data could reach FLUCTARA. */
export interface DevicePathEntry {
  /** Route the data would take, such as a local serial link or a provider cloud. */
  transport: string;
  /** What is implemented for this route; none is hardware-qualified. */
  status: "simulated_unqualified" | "adapter_implemented_unqualified" | "operator_access_required" | "not_integrated";
  /** What this route still needs before data can flow. */
  requirement: string;
}

/** A biosignal device the backend can talk to (real hardware or a synthetic source). */
export interface DeviceCatalogEntry {
  /** Catalogue identifier of the device type, for example `muse_2` or `synthetic_eeg`. */
  device_type: string;
  /**
   * Kind of signal: `eeg`, `fnirs`, `hr`, `wearable`, `biofeedback`, `haptic` or
   * `metabolic`.
   */
  category: string;
  /** Human-readable device name. */
  display_name: string;
  /** Nominal sampling rate in hertz. */
  sample_rate: number;
  /**
   * Data-row indices of the EEG channels; the length is the EEG channel count, and the list is
   * empty for devices without EEG.
   */
  eeg_channels: number[];
  /** Strongest path status; no catalogue device is hardware-qualified. */
  integration?: DevicePathEntry["status"];
  /** Whether the API server has an adapter that can reach the device. */
  server_connectable?: boolean;
  /** Every route the catalogue knows for the device, with its status and requirement. */
  paths?: DevicePathEntry[];
}

/** A live connection as reported by the device manager. */
export interface DeviceConnection {
  /** Catalogue identifier of the connected device type. */
  device_type: string;
  /** Kind of signal the device provides. */
  category: string;
  /** Human-readable device name. */
  display_name: string;
  /** Samples received since the connection opened (per channel for EEG). */
  samples_received: number;
  /** True for a simulated connection even before its next frame arrives. */
  simulated?: boolean;
  /** Counts only. Missing on older servers, empty when the connection has no fresh readings. */
  recent_signals?: Partial<Record<
    "eeg" | "ecg" | "emg" | "eog" | "accel" | "gyro" | "eda" | "rr",
    {
      /** Channels of this signal that delivered fresh readings. */
      channels: number;
      /** True when the readings come from a simulation. */
      simulated: boolean;
      /** Milliseconds until the readings no longer count as fresh. */
      remaining_ms: number;
    }
  >>;
  /** When the last frame arrived, in seconds since the Unix epoch, or `null` before the first. */
  last_sample_time: number | null;
  /** When the connection opened, in seconds since the Unix epoch. */
  connected_at: number;
}

/** The most recent sample frame from the caller's devices. */
export interface DeviceData {
  /** Time of the frame in seconds since the Unix epoch, or `null` before the first sample. */
  timestamp: number | null;
  /**
   * The frame's EEG samples in microvolts, one array per channel, or `null` before the first
   * sample; absent from frames of a device that sends no EEG.
   */
  eeg_channels?: number[][] | null;
  /** Provenance of the canonical signal, when supplied by the adapter. */
  frame?: {
    /** Where the readings of the frame come from. */
    source: {
      /** True when the readings come from a simulation. */
      simulated: boolean;
    };
  };
  /** Skin conductance samples in microsiemens, one row per EDA channel. */
  eda_channels?: number[][];
  /** Muscle voltage channels present in this frame. */
  emg_channels?: number[][];
  /** Electrooculography voltages in microvolts, one row per assigned input. */
  eog_channels?: number[][];
  /** ECG voltage channels, separate from derived R–R intervals. */
  ecg_channels?: number[][];
  /** Motion channels are independent of the EEG preset. */
  accel_channels?: number[][];
  /** Angular velocity channels present in this frame. */
  gyro_channels?: number[][];
  /** Magnetic flux density in milligauss for Mentalab orientation frames. */
  magnetometer_channels?: number[][];
  /** Instrument temperature in degrees Celsius, separate from skin measurements. */
  device_temperature_channels?: number[][];
  /** Ambient illuminance in lux. */
  light_channels?: number[][];
  /** Estimated charge as a percentage. */
  battery_channels?: number[][];
  /** Heart rate supplied by the device, independent of beat interval availability. */
  hr_bpm?: number | null;
  /** The latest inter-beat (RR) interval in milliseconds, when the frame carries heartbeats. */
  hr_rr_ms?: number | null;
  /** Every inter-beat interval in the frame, in milliseconds, when it carries several. */
  rr_intervals_ms?: number[];
  /** Sampling rate of the EEG channels in hertz. */
  sample_rate?: number;
  /** The connection that produced the frame. */
  device_id?: string;
}

/** A modality assignment for a shared physical data row in a BrainFlow preset. */
export interface BrainFlowExgChannel {
  /** BrainFlow data preset: default, auxiliary, or ancillary. */
  preset: 0 | 1 | 2;
  /** Physical data row in the selected preset, before channel filtering. */
  row: number;
  /** Signal type advertised for this shared electrode row by the board descriptor. */
  modality: "eeg" | "emg" | "ecg" | "eog";
}

/** Parameters for opening a device connection (synthetic sources accept a frequency/BPM). */
export interface ConnectDeviceBody {
  /** Catalogue identifier of the device type to connect. */
  device_type: string;
  /** Serial port of a locally attached device, when its adapter needs one. */
  serial_port?: string | null;
  /** Exact EEG outlet name on the server's local Lab Streaming Layer network. */
  lsl_stream_name?: string | null;
  /** Bluetooth MAC address of the device, when its adapter needs one. */
  mac_address?: string | null;
  /** Frequency in hertz of the sine a synthetic EEG source generates. */
  eeg_frequency_hz?: number | null;
  /** Heart rate in beats per minute a synthetic heart-rate source simulates. */
  hr_bpm?: number | null;
  /** Discovered capability descriptor; required for every physical device. */
  discovery_device_id?: string | null;
  /** Explicit consent to connect a device that has no hardware qualification record. */
  allow_unqualified_device?: boolean;
  /** Optional assignments that apply only to this consented BrainFlow connection. */
  brainflow_exg_montage?: BrainFlowExgChannel[];
}

/** The device catalogue. */
export interface DeviceCatalog {
  /** Every catalogued device with its paths and integration status. */
  devices: DeviceCatalogEntry[];
}

/** The caller's open device connections. */
export interface DeviceStatus {
  /** Connections keyed by connection identifier. */
  connections: Record<string, DeviceConnection>;
}

/** The outcome of opening a device connection. */
export interface DeviceConnectResult {
  /** Identifier of the new connection, used to disconnect it. */
  device_id: string;
  /** Catalogue identifier of the connected device type. */
  device_type: string;
  /** `connected`. */
  status: string;
}

/** The outcome of closing a device connection. */
export interface DeviceDisconnectResult {
  /** `disconnected`; an unknown or foreign connection answers 404 instead. */
  status: string;
}

/** Client methods for the device routes, merged into the shared `api` object. */
export const devicesApi = {
  /** The catalogue of supported biosignal devices (real and synthetic). */
  deviceCatalog: () =>
    request<DeviceCatalog>(
      "/api/v1/devices/catalog",
      {},
      true,
    ),

  /** Open a connection to a device; synthetic sources accept a frequency/BPM. */
  connectDevice: (body: ConnectDeviceBody) =>
    request<DeviceConnectResult>(
      "/api/v1/devices/connect",
      { method: "POST", body: JSON.stringify(body) },
      true,
    ),

  /** The currently connected devices keyed by device id. */
  deviceStatus: () =>
    request<DeviceStatus>(
      "/api/v1/devices/status",
      {},
      true,
    ),

  /** The most recent sample frame from the active device. */
  deviceData: () => request<DeviceData>("/api/v1/devices/data", {}, true),

  /** Close a device connection. */
  disconnectDevice: (deviceId: string) =>
    request<DeviceDisconnectResult>(
      "/api/v1/devices/disconnect",
      { method: "POST", body: JSON.stringify({ device_id: deviceId }) },
      true,
    ),
};
