// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Myography Profiles, Movella DOT BLE Decoder and MyoWare Serial Framing

/** Honest integration status mirrored from the backend myography package. */
export type MyographyQualificationStatus =
  | "ADAPTER_IMPLEMENTED_UNQUALIFIED"
  | "NOT_INTEGRATED";

/** Reference hardware descriptor for an open surface sEMG sensor family. */
export interface SemgDeviceProfile {
  /** Stable lowercase profile identifier. */
  readonly profileId: string;
  /** Human-readable sEMG sensor family name. */
  readonly displayName: string;
  /** Nominal sEMG sampling frequency in hertz. */
  readonly nominalRateHz: number;
  /** Target local acquisition transport (caller-supplied analysis only until integrated). */
  readonly transport: string;
  /** Honest integration status (`"NOT_INTEGRATED"` for analysis-only contracts). */
  readonly qualificationStatus: MyographyQualificationStatus;
}

/**
 * Surface sEMG hardware reference profiles mirrored from `fluctara.devices.myography.semg_processor`.
 *
 * Surface sEMG RMS, MDF/MNF fatigue metrics, advisory jaw-clench classification,
 * and plantar baropodometry CoP analysis execute exclusively on the backend.
 */
export const SEMG_DEVICE_PROFILES: readonly SemgDeviceProfile[] = [
  {
    profileId: "delsys_trigno",
    displayName: "Delsys Trigno Wireless Biofeedback sEMG",
    nominalRateHz: 2000.0,
    transport: "caller_supplied_samples_only",
    qualificationStatus: "NOT_INTEGRATED",
  },
  {
    profileId: "cometa_waveplus",
    displayName: "Cometa Wave Plus Wireless sEMG",
    nominalRateHz: 2000.0,
    transport: "caller_supplied_samples_only",
    qualificationStatus: "NOT_INTEGRATED",
  },
  {
    profileId: "noraxon_ultium",
    displayName: "Noraxon Ultium Wireless sEMG",
    nominalRateHz: 2000.0,
    transport: "caller_supplied_samples_only",
    qualificationStatus: "NOT_INTEGRATED",
  },
  {
    profileId: "myoware_2_ble_serial",
    displayName: "MyoWare 2.0 Surface EMG (WebSerial / BLE)",
    nominalRateHz: 1000.0,
    transport: "caller_supplied_samples_only",
    qualificationStatus: "NOT_INTEGRATED",
  },
  {
    profileId: "plux_shimmer_emg",
    displayName: "PLUX biosignalsplux / Shimmer3 EMG",
    nominalRateHz: 1000.0,
    transport: "caller_supplied_samples_only",
    qualificationStatus: "NOT_INTEGRATED",
  },
];

/** Movella DOT BLE Measurement Service UUID. */
export const MOVELLA_MEASUREMENT_SERVICE_UUID =
  "15172000-4947-11e9-8646-d663bd873d93";

/** Movella DOT BLE Medium-Payload Characteristic UUID (Complete Quaternion mode). */
export const MOVELLA_MEDIUM_PAYLOAD_CHAR_UUID =
  "15172003-4947-11e9-8646-d663bd873d93";

/** Minimum byte length of a Complete Quaternion + Free Acceleration notification. */
export const MIN_MOVELLA_PAYLOAD_BYTES = 32;

/** Maximum permitted byte length of a Movella DOT medium-payload notification. */
export const MAX_MOVELLA_PAYLOAD_BYTES = 40;

/** Maximum permitted length in characters of a single MyoWare ASCII serial line. */
export const MAX_MYOWARE_SERIAL_LINE_BYTES = 4096;

/** Reference descriptor for the Movella DOT 9-DoF wearable IMU. */
export interface MovellaDotProfile {
  /** Stable lowercase profile identifier. */
  readonly profileId: string;
  /** Human-readable sensor name. */
  readonly displayName: string;
  /** Nominal output frequency in hertz. */
  readonly nominalRateHz: number;
  /** Local BLE GATT transport identifier. */
  readonly transport: string;
  /** BLE Measurement Service UUID. */
  readonly serviceUuid: string;
  /** BLE Medium-Payload Characteristic UUID. */
  readonly characteristicUuid: string;
  /** Honest integration status (`"ADAPTER_IMPLEMENTED_UNQUALIFIED"`). */
  readonly qualificationStatus: MyographyQualificationStatus;
}

/** Hardware reference descriptor for Movella DOT BLE IMU streaming. */
export const MOVELLA_DOT_PROFILE: MovellaDotProfile = {
  profileId: "movella_dot_9dof",
  displayName: "Movella DOT 9-DoF Wearable IMU",
  nominalRateHz: 60.0,
  transport: "ble_gatt_local",
  serviceUuid: MOVELLA_MEASUREMENT_SERVICE_UUID,
  characteristicUuid: MOVELLA_MEDIUM_PAYLOAD_CHAR_UUID,
  qualificationStatus: "ADAPTER_IMPLEMENTED_UNQUALIFIED",
};

/** Decoded 9-DoF orientation quaternion, free acceleration, and Tait–Bryan ZYX Euler angles. */
export interface MovellaDotSample {
  /** Device microsecond timestamp. */
  readonly timestampUs: number;
  /** Normalised quaternion scalar component `w`. */
  readonly quatW: number;
  /** Normalised quaternion `x` component. */
  readonly quatX: number;
  /** Normalised quaternion `y` component. */
  readonly quatY: number;
  /** Normalised quaternion `z` component. */
  readonly quatZ: number;
  /** Gravity-compensated linear acceleration `[ax, ay, az]` in `m/s²`. */
  readonly freeAccelMS2: readonly [number, number, number];
  /** Tait–Bryan ZYX roll angle in degrees. */
  readonly rollDeg: number;
  /** Tait–Bryan ZYX pitch angle in degrees within `[-90, 90]`. */
  readonly pitchDeg: number;
  /** Tait–Bryan ZYX yaw angle in degrees. */
  readonly yawDeg: number;
}

const RAD_TO_DEG = 180.0 / Math.PI;

/**
 * Decode one Movella DOT Complete Quaternion BLE GATT notification payload.
 *
 * Mirrors `parse_movella_dot_payload` in `fluctara.devices.myography.movella_dot`
 * for 32–40 byte little-endian `<Ifffffff` notifications.
 *
 * @param payload - Raw BLE notification bytes (`32–40` bytes).
 * @returns Normalised unit quaternion, free acceleration, and ZYX Euler angles.
 * @throws Error When length lies outside `[32, 40]` bytes, any float is non-finite,
 *   or the raw quaternion norm lies outside `[0.85, 1.15]`.
 */
export function parseMovellaDotPayload(payload: Uint8Array): MovellaDotSample {
  if (
    payload.byteLength < MIN_MOVELLA_PAYLOAD_BYTES ||
    payload.byteLength > MAX_MOVELLA_PAYLOAD_BYTES
  ) {
    throw new Error("Movella DOT Complete Quaternion payload must be 32 to 40 bytes.");
  }

  const view = new DataView(payload.buffer, payload.byteOffset, payload.byteLength);
  const timestampUs = view.getUint32(0, true);
  const qw = view.getFloat32(4, true);
  const qx = view.getFloat32(8, true);
  const qy = view.getFloat32(12, true);
  const qz = view.getFloat32(16, true);
  const ax = view.getFloat32(20, true);
  const ay = view.getFloat32(24, true);
  const az = view.getFloat32(28, true);

  if (
    !(
      Number.isFinite(qw) &&
      Number.isFinite(qx) &&
      Number.isFinite(qy) &&
      Number.isFinite(qz) &&
      Number.isFinite(ax) &&
      Number.isFinite(ay) &&
      Number.isFinite(az)
    )
  ) {
    throw new Error("Movella DOT payload contains non-finite float values.");
  }

  const norm = Math.sqrt(qw * qw + qx * qx + qy * qy + qz * qz);
  if (norm < 0.85 || norm > 1.15) {
    throw new Error(
      "Movella DOT quaternion norm lies outside valid unit tolerance [0.85, 1.15].",
    );
  }

  const w = qw / norm;
  const x = qx / norm;
  const y = qy / norm;
  const z = qz / norm;

  const rollDeg =
    Math.atan2(2.0 * (w * x + y * z), 1.0 - 2.0 * (x * x + y * y)) * RAD_TO_DEG;
  const sinp = Math.max(-1.0, Math.min(1.0, 2.0 * (w * y - z * x)));
  const pitchDeg = Math.asin(sinp) * RAD_TO_DEG;
  const yawDeg =
    Math.atan2(2.0 * (w * z + x * y), 1.0 - 2.0 * (y * y + z * z)) * RAD_TO_DEG;

  return {
    timestampUs,
    quatW: w,
    quatX: x,
    quatY: y,
    quatZ: z,
    freeAccelMS2: [ax, ay, az],
    rollDeg,
    pitchDeg,
    yawDeg,
  };
}

/**
 * Parse one bounded ASCII numeric line emitted by a MyoWare 2.0 WebSerial bridge.
 *
 * Performs local WebSerial wire framing only; all sEMG RMS, MDF/MNF, and advisory
 * jaw-clench analyses are executed on the backend.
 *
 * @param line - Single ASCII CSV, semicolon, or whitespace-delimited numeric sample line.
 * @param expectedChannels - Exact expected channel count (`1–32` integer).
 * @returns Finite numeric sample vector of length `expectedChannels`.
 * @throws Error When `expectedChannels` is invalid, `line` is empty or exceeds
 *   {@link MAX_MYOWARE_SERIAL_LINE_BYTES}, channel count mismatches, or any token is non-finite.
 */
export function parseMyowareSerialLine(line: string, expectedChannels: number): number[] {
  if (
    !Number.isInteger(expectedChannels) ||
    expectedChannels < 1 ||
    expectedChannels > 32
  ) {
    throw new Error("MyoWare expectedChannels must be an integer within [1, 32].");
  }
  if (line.length > MAX_MYOWARE_SERIAL_LINE_BYTES) {
    throw new Error("MyoWare serial line exceeds maximum permitted length.");
  }
  const trimmed = line.trim();
  if (trimmed.length === 0) {
    throw new Error("MyoWare serial line must be non-empty.");
  }
  const tokens = trimmed.split(/[\s,;]+/);
  if (tokens.length !== expectedChannels) {
    throw new Error(
      `Expected ${expectedChannels} MyoWare channel value(s), received ${tokens.length}.`,
    );
  }
  const values: number[] = [];
  for (const token of tokens) {
    const val = Number(token);
    if (!Number.isFinite(val)) {
      throw new Error(`MyoWare serial token '${token}' must be a finite number.`);
    }
    values.push(val);
  }
  return values;
}
