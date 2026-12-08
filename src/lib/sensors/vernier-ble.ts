// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Cardiorespiratory Device Profiles and Local-LAN JSON BCG Wire Parser

import { validateLocalGazepointHost } from "./ocular-lsl";

/** Honest integration status mirrored from the backend cardiorespiratory package. */
export type CardioRespQualificationStatus =
  | "ADAPTER_IMPLEMENTED_UNQUALIFIED"
  | "NOT_INTEGRATED";

/** Descriptor for one dual-band or respiratory-effort sensor family. */
export interface RipDeviceProfile {
  /** Stable lowercase profile identifier. */
  readonly profileId: string;
  /** Vendor and sensor family name. */
  readonly displayName: string;
  /** Expected respiratory effort channel identifiers. */
  readonly channels: readonly string[];
  /** Nominal sampling frequency in hertz. */
  readonly nominalRateHz: number;
  /** Required acquisition transport. */
  readonly transport: string;
  /** Honest integration status (`"NOT_INTEGRATED"` while no hardware reader exists). */
  readonly qualificationStatus: CardioRespQualificationStatus;
}

/**
 * Dual-band RIP hardware reference profiles mirrored from `fluctara.devices.cardiorespiratory.dual_rip`.
 *
 * Konno–Mead dual-band RIP phase analysis, advisory hypocapnia breath pacing, and
 * SCG/PTT timing extraction execute exclusively on the backend.
 */
export const RIP_DEVICE_PROFILES: readonly RipDeviceProfile[] = [
  {
    profileId: "hexoskin_astroskin",
    displayName: "Hexoskin / Astroskin Dual-Band RIP",
    channels: ["thoracic_rip", "abdominal_rip"],
    nominalRateHz: 128.0,
    transport: "ble_local_or_lsl",
    qualificationStatus: "NOT_INTEGRATED",
  },
  {
    profileId: "biosignalsplux_rip",
    displayName: "biosignalsplux Dual RIP (OpenSignals LSL)",
    channels: ["thoracic_rip", "abdominal_rip"],
    nominalRateHz: 100.0,
    transport: "lsl_local",
    qualificationStatus: "NOT_INTEGRATED",
  },
  {
    profileId: "vernier_go_direct_rip",
    displayName: "Vernier Go Direct Respiration Belt",
    channels: ["thoracic_force", "abdominal_force"],
    nominalRateHz: 20.0,
    transport: "ble_local",
    qualificationStatus: "NOT_INTEGRATED",
  },
  {
    profileId: "airofit_pro",
    displayName: "Airofit PRO Respiratory Trainer",
    channels: ["inspiratory_pressure", "expiratory_pressure"],
    nominalRateHz: 50.0,
    transport: "ble_local",
    qualificationStatus: "NOT_INTEGRATED",
  },
];

/** Descriptor for one nasal capnography (`EtCO2`) sensor family. */
export interface CapnographyDeviceProfile {
  /** Stable lowercase profile identifier. */
  readonly profileId: string;
  /** Human-readable capnograph family name. */
  readonly displayName: string;
  /** Nominal capnogram sampling frequency in hertz. */
  readonly nominalRateHz: number;
  /** Target local serial or LSL transport. */
  readonly transport: string;
  /** Honest integration status (`"NOT_INTEGRATED"`). */
  readonly qualificationStatus: CardioRespQualificationStatus;
}

/** Nasal capnography reference profiles mirrored from `fluctara.devices.cardiorespiratory.capnography`. */
export const CAPNOGRAPHY_DEVICE_PROFILES: readonly CapnographyDeviceProfile[] = [
  {
    profileId: "nonin_lifesense",
    displayName: "Nonin LifeSense II / RespSense Capnograph",
    nominalRateHz: 20.0,
    transport: "serial_or_lsl_local",
    qualificationStatus: "NOT_INTEGRATED",
  },
  {
    profileId: "masimo_nomoline",
    displayName: "Masimo NomoLine ISA Capnograph",
    nominalRateHz: 20.0,
    transport: "serial_or_lsl_local",
    qualificationStatus: "NOT_INTEGRATED",
  },
  {
    profileId: "medtronic_microstream",
    displayName: "Medtronic Microstream Capnostream",
    nominalRateHz: 20.0,
    transport: "serial_or_lsl_local",
    qualificationStatus: "NOT_INTEGRATED",
  },
];

/** Reference descriptor for one ballistocardiography (BCG) acquisition path. */
export interface BcgDeviceProfile {
  /** Stable lowercase profile identifier. */
  readonly profileId: string;
  /** Human-readable BCG sensor or bridge name. */
  readonly displayName: string;
  /** Nominal sampling frequency in hertz. */
  readonly nominalRateHz: number;
  /** Acquisition transport identifier. */
  readonly transport: string;
  /** Honest backend integration status. */
  readonly qualificationStatus: CardioRespQualificationStatus;
}

/**
 * BCG profiles mirrored from `fluctara.devices.cardiorespiratory.local_bcg`.
 *
 * Generic local-LAN JSON BCG bridge is implemented (`ADAPTER_IMPLEMENTED_UNQUALIFIED`);
 * Emfit QS cloud API is explicitly `NOT_INTEGRATED`.
 */
export const BCG_DEVICE_PROFILES: readonly BcgDeviceProfile[] = [
  {
    profileId: "local_lan_json_bcg",
    displayName: "Local-LAN JSON Ballistocardiography Bridge",
    nominalRateHz: 100.0,
    transport: "local_lan_http_json",
    qualificationStatus: "ADAPTER_IMPLEMENTED_UNQUALIFIED",
  },
  {
    profileId: "emfit_qs_bcg",
    displayName: "Emfit QS Under-Mattress BCG",
    nominalRateHz: 100.0,
    transport: "cloud_oauth",
    qualificationStatus: "NOT_INTEGRATED",
  },
];

/** Hard 1 MiB response ceiling when decoding a local-LAN JSON BCG bridge payload. */
export const MAX_LOCAL_BCG_RESPONSE_BYTES = 1_048_576;

/** Validated ballistocardiography snapshot from a local-LAN JSON BCG bridge. */
export interface LocalBcgFrame {
  /** Frame timestamp in Unix or monotonic seconds (non-negative). */
  readonly timestampS: number;
  /** Measured BCG heart rate in beats per minute (`[0, 260]`; `0` when unoccupied). */
  readonly heartRateBpm: number;
  /** Measured BCG breathing rate in breaths per minute (`[0, 90]`; `0` when unoccupied). */
  readonly respiratoryRateBpm: number;
  /** Non-negative movement/actigraphy index in arbitrary units. */
  readonly actigraphyAu: number;
  /** Normalised BCG signal quality in `[0, 1]`. */
  readonly signalQuality: number;
  /** Whether the sensor reports bed occupancy. */
  readonly bedOccupied: boolean;
  /** Optional raw finite BCG waveform chunk. */
  readonly bcgSamples: readonly number[];
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function requireFiniteNumber(payload: Readonly<Record<string, unknown>>, key: string): number {
  if (!Object.prototype.hasOwnProperty.call(payload, key)) {
    throw new Error(`Local BCG payload missing required field '${key}'.`);
  }
  const value = payload[key];
  if (typeof value !== "number") {
    throw new Error(`Local BCG field '${key}' must be a number.`);
  }
  if (!Number.isFinite(value)) {
    throw new Error(`Local BCG field '${key}' must be finite.`);
  }
  return value;
}

/**
 * Parse and strictly validate one generic local-LAN JSON BCG frame.
 *
 * Mirrors `parse_local_bcg_payload` in `fluctara.devices.cardiorespiratory.local_bcg`.
 *
 * @param raw - Raw UTF-8 JSON string (bounded by {@link MAX_LOCAL_BCG_RESPONSE_BYTES}) or
 *   already-decoded plain object from a local-LAN BCG bridge.
 * @returns Validated {@link LocalBcgFrame}.
 * @throws Error When the payload exceeds the size ceiling, is not a JSON object, or any
 *   field is missing, non-numeric, non-finite, or outside contract bounds.
 */
export function parseLocalBcgPayload(
  raw: string | Readonly<Record<string, unknown>>,
): LocalBcgFrame {
  let payload: Readonly<Record<string, unknown>>;
  if (typeof raw === "string") {
    if (new TextEncoder().encode(raw).byteLength > MAX_LOCAL_BCG_RESPONSE_BYTES) {
      throw new Error("Local BCG JSON payload exceeds maximum permitted byte length.");
    }
    let decoded: unknown;
    try {
      decoded = JSON.parse(raw);
    } catch {
      throw new Error("Local BCG payload must be valid JSON.");
    }
    if (!isPlainRecord(decoded)) {
      throw new Error("Local BCG JSON payload must be an object.");
    }
    payload = decoded;
  } else {
    payload = raw;
  }

  const timestampS = requireFiniteNumber(payload, "timestamp_s");
  const heartRateBpm = requireFiniteNumber(payload, "heart_rate_bpm");
  const respiratoryRateBpm = requireFiniteNumber(payload, "respiratory_rate_bpm");
  const actigraphyAu = requireFiniteNumber(payload, "actigraphy_au");
  const signalQuality = requireFiniteNumber(payload, "signal_quality");

  if (timestampS < 0.0) {
    throw new Error("Local BCG timestamp_s must be non-negative.");
  }
  if (heartRateBpm < 0.0 || heartRateBpm > 260.0) {
    throw new Error("Local BCG heart_rate_bpm must be within [0.0, 260.0].");
  }
  if (respiratoryRateBpm < 0.0 || respiratoryRateBpm > 90.0) {
    throw new Error("Local BCG respiratory_rate_bpm must be within [0.0, 90.0].");
  }
  if (actigraphyAu < 0.0) {
    throw new Error("Local BCG actigraphy_au must be non-negative.");
  }
  if (signalQuality < 0.0 || signalQuality > 1.0) {
    throw new Error("Local BCG signal_quality must be within [0.0, 1.0].");
  }

  const occupiedRaw = payload.bed_occupied === undefined ? true : payload.bed_occupied;
  if (typeof occupiedRaw !== "boolean") {
    throw new Error("Local BCG bed_occupied must be a boolean.");
  }

  const rawSamples = payload.bcg_samples === undefined ? [] : payload.bcg_samples;
  if (!Array.isArray(rawSamples)) {
    throw new Error("Local BCG bcg_samples must be a sequence of finite numbers.");
  }
  const bcgSamples: number[] = [];
  for (const item of rawSamples) {
    if (typeof item !== "number") {
      throw new Error("Local BCG bcg_samples must contain only numbers.");
    }
    if (!Number.isFinite(item)) {
      throw new Error("Local BCG bcg_samples values must be finite.");
    }
    bcgSamples.push(item);
  }

  return {
    timestampS,
    heartRateBpm,
    respiratoryRateBpm,
    actigraphyAu,
    signalQuality,
    bedOccupied: occupiedRaw,
    bcgSamples,
  };
}

/**
 * Validate that a local BCG bridge URL targets loopback or private RFC 1918 / RFC 4193 LAN only.
 *
 * Mirrors `validate_local_bcg_url` in `fluctara.devices.cardiorespiratory.local_bcg`.
 *
 * @param url - Candidate local `http://` or `https://` endpoint URL.
 * @returns Trimmed valid URL string.
 * @throws Error When the scheme is not `http`/`https`, the host is absent, or the host
 *   resolves outside `localhost`, loopback, or private LAN address space.
 */
export function validateLocalBcgUrl(url: string): string {
  const stripped = url.trim();
  let parsed: URL;
  try {
    parsed = new URL(stripped);
  } catch {
    throw new Error("Local BCG URL must use http:// or https:// with an explicit host.");
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error("Local BCG URL must use http:// or https:// with an explicit host.");
  }
  const rawHost =
    parsed.hostname.startsWith("[") && parsed.hostname.endsWith("]")
      ? parsed.hostname.slice(1, -1)
      : parsed.hostname;
  try {
    validateLocalGazepointHost(rawHost);
  } catch {
    throw new Error(
      "Local BCG URL must target 'localhost' or a loopback/private LAN IP address.",
    );
  }
  return stripped;
}
