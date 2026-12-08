// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Thermal BLE GATT Parsers and Thermal/Biochemical Sensor Profiles

/**
 * Honest integration status mirrored from the backend thermal and biochemical
 * device packages.
 */
export type ThermalBiochemicalQualificationStatus =
  | "ADAPTER_IMPLEMENTED_UNQUALIFIED"
  | "NOT_INTEGRATED";

/** Wire temperature unit declared in BLE GATT measurement flags. */
export type TemperatureWireUnit = "Cel" | "[degF]";

/** Human-readable greenTEG CORE signal quality label. */
export type CoreTempQualityLabel =
  | "invalid"
  | "poor"
  | "fair"
  | "good"
  | "excellent"
  | "not_available";

/** Bluetooth SIG Health Thermometer body site label (codes `1..9`). */
export type HtsTemperatureType =
  | "armpit"
  | "body"
  | "ear"
  | "finger"
  | "gastro_intestinal_tract"
  | "mouth"
  | "rectum"
  | "toe"
  | "tympanum";

/** greenTEG CORE BLE GATT Core Body Temperature service UUID. */
export const GREENTEG_CORE_SERVICE_UUID = "00002100-5b1e-4347-b07c-97b514dae121";

/** greenTEG CORE BLE GATT Core Body Temperature measurement characteristic UUID. */
export const GREENTEG_CORE_CHAR_UUID = "00002101-5b1e-4347-b07c-97b514dae121";

/** Signed 16-bit sentinel (`32767`) denoting 'Data not available' per CORE Spec V2.2 §3.1.1.2. */
export const CORE_DATA_NOT_AVAILABLE = 0x7fff;

/** Lower physiological core body temperature bound in degrees Celsius. */
export const MIN_CORE_TEMP_C = 30.0;

/** Upper physiological core body temperature bound in degrees Celsius. */
export const MAX_CORE_TEMP_C = 44.0;

/** Lower physiological skin temperature bound in degrees Celsius. */
export const MIN_SKIN_TEMP_C = 15.0;

/** Upper physiological skin temperature bound in degrees Celsius. */
export const MAX_SKIN_TEMP_C = 45.0;

/** Core body temperature alert limit in degrees Celsius (ISO 9886:2004). */
export const HYPERTHERMIA_ALERT_C = 38.5;

/** Core body temperature hypothermia limit in degrees Celsius (Brown et al., NEJM 2012). */
export const HYPOTHERMIA_ALERT_C = 35.0;

/** Bluetooth SIG Health Thermometer Service UUID (`0x1809`). */
export const COSINUSS_HTS_SERVICE_UUID = 0x1809;

/** Bluetooth SIG Temperature Measurement characteristic UUID (`0x2A1C`). */
export const COSINUSS_TEMPERATURE_CHAR_UUID = 0x2a1c;

/** Bluetooth SIG Heart Rate Service UUID (`0x180D`). */
export const COSINUSS_HRS_SERVICE_UUID = 0x180d;

/** Bluetooth SIG Heart Rate Measurement characteristic UUID (`0x2A37`). */
export const COSINUSS_HEART_RATE_CHAR_UUID = 0x2a37;

/** Reference descriptor for one open local thermal sensor family. */
export interface ThermalDeviceProfile {
  /** Stable lowercase identifier. */
  readonly profileId: string;
  /** Human-readable thermal sensor name. */
  readonly displayName: string;
  /** Nominal measurement rate in hertz. */
  readonly nominalRateHz: number;
  /** Required local acquisition transport. */
  readonly transport: string;
  /** Honest bench qualification status (`"ADAPTER_IMPLEMENTED_UNQUALIFIED"`). */
  readonly qualificationStatus: ThermalBiochemicalQualificationStatus;
}

/** Reference descriptor for epigastric surface Electrogastrography (EGG). */
export interface EggDeviceProfile {
  /** Stable lowercase identifier. */
  readonly profileId: string;
  /** Human-readable EGG acquisition descriptor. */
  readonly displayName: string;
  /** Nominal waveform sampling rate in hertz. */
  readonly nominalRateHz: number;
  /** Acquisition contract (`"caller_supplied_waveform_only"`). */
  readonly transport: string;
  /** Honest bench qualification status (`"NOT_INTEGRATED"`). */
  readonly qualificationStatus: ThermalBiochemicalQualificationStatus;
}

/** Reference descriptor for one microfluidic sweat biosensor patch family. */
export interface SweatDeviceProfile {
  /** Stable lowercase identifier. */
  readonly profileId: string;
  /** Human-readable sweat biosensor patch family name. */
  readonly displayName: string;
  /** Nominal scalar telemetry rate in hertz. */
  readonly nominalRateHz: number;
  /** Acquisition contract (`"caller_supplied_metrics_only"`). */
  readonly transport: string;
  /** Honest bench qualification status (`"NOT_INTEGRATED"`). */
  readonly qualificationStatus: ThermalBiochemicalQualificationStatus;
}

/**
 * Open local BLE GATT thermal sensor reference profiles mirrored from
 * `fluctara.devices.thermal.core_temp`.
 */
export const THERMAL_DEVICE_PROFILES: readonly ThermalDeviceProfile[] = [
  {
    profileId: "greenteg_core",
    displayName: "greenTEG CORE Heat-Flux Core Body Temperature Sensor",
    nominalRateHz: 1.0,
    transport: "ble_gatt_local",
    qualificationStatus: "ADAPTER_IMPLEMENTED_UNQUALIFIED",
  },
  {
    profileId: "cosinuss_cmed_alpha",
    displayName: "Cosinuss c-med alpha In-Ear Core Temp + HR + SpO2 (BLE SIG)",
    nominalRateHz: 1.0,
    transport: "ble_gatt_local",
    qualificationStatus: "ADAPTER_IMPLEMENTED_UNQUALIFIED",
  },
];

/** Hardware reference descriptor for Cosinuss c-med alpha in-ear thermal/optical sensor. */
export const COSINUSS_DEVICE_PROFILE: ThermalDeviceProfile = THERMAL_DEVICE_PROFILES[1];

/**
 * Hardware reference descriptor for epigastric surface EGG mirrored from
 * `fluctara.devices.biochemical.egg`.
 *
 * Gastric slow-wave spectral extraction (`analyse_egg`) runs exclusively on the backend.
 */
export const EGG_DEVICE_PROFILE: EggDeviceProfile = {
  profileId: "epigastric_egg_3cpm",
  displayName: "Epigastric Surface EGG Slow-Wave Acquisition (3 cpm)",
  nominalRateHz: 4.0,
  transport: "caller_supplied_waveform_only",
  qualificationStatus: "NOT_INTEGRATED",
};

/**
 * Reference profiles for microfluidic sweat patches mirrored from
 * `fluctara.devices.biochemical.sweat`.
 *
 * Hydration and sodium/potassium electrolyte analyses (`evaluate_sweat_microfluidics`)
 * execute exclusively on the backend.
 */
export const SWEAT_DEVICE_PROFILES: readonly SweatDeviceProfile[] = [
  {
    profileId: "epicore_connected_hydration",
    displayName: "Epicore Connected Hydration Microfluidic Patch",
    nominalRateHz: 0.1,
    transport: "caller_supplied_metrics_only",
    qualificationStatus: "NOT_INTEGRATED",
  },
  {
    profileId: "nix_hydration_biosensor",
    displayName: "Nix Hydration Biosensor Patch",
    nominalRateHz: 0.1,
    transport: "caller_supplied_metrics_only",
    qualificationStatus: "NOT_INTEGRATED",
  },
];

/** Decoded greenTEG CORE BLE GATT measurement and advisory thermal flags. */
export interface CoreTempReading {
  /** Core body temperature in degrees Celsius within `[30.0, 44.0]`, or `null` for `0x7FFF`. */
  readonly coreTempC: number | null;
  /** Optional surface skin temperature in degrees Celsius within `[15.0, 45.0]`, or `null`. */
  readonly skinTempC: number | null;
  /** Optional signed 16-bit vendor-reserved field when flag bit 1 is set. */
  readonly coreReserved: number | null;
  /** Data quality grade in `[0, 4]`, or `null` when absent or code `7` (`not_available`). */
  readonly qualityIndex: number | null;
  /** Human-readable quality label when flag bit 2 is set, otherwise `null`. */
  readonly qualityLabel: CoreTempQualityLabel | null;
  /** Two-bit heart-rate pairing state from Quality & State bits 4–5 when bit 2 is set. */
  readonly heartRateState: number | null;
  /** Optional 8-bit heart rate in beats per minute when flag bit 4 is set. */
  readonly heartRateBpm: number | null;
  /** Optional Heat Strain Index in `0.1 a.u.` resolution when flag bit 5 is set. */
  readonly heatStrainIndex: number | null;
  /** Original wire temperature unit declared by flags bit 3. */
  readonly sourceUnit: TemperatureWireUnit;
  /** `true` when `coreTempC` is available and `>= 38.5 °C`. */
  readonly hyperthermiaAlert: boolean;
  /** `true` when `coreTempC` is available and `<= 35.0 °C`. */
  readonly hypothermiaAlert: boolean;
}

/** Decoded Bluetooth SIG `0x2A1C` in-ear temperature measurement. */
export interface CosinussTemperatureReading {
  /** Temperature normalised to degrees Celsius within `[30.0, 44.0]`. */
  readonly temperatureC: number;
  /** Original wire temperature unit from flags bit 0. */
  readonly sourceUnit: TemperatureWireUnit;
  /** Optional body site name (codes `1..9`) when flags bit 2 is set. */
  readonly temperatureType: HtsTemperatureType | null;
  /** Whether the 7-byte GATT Date Time field was present (flags bit 1). */
  readonly hasTimestamp: boolean;
  /** `true` when `temperatureC >= 38.5 °C`. */
  readonly hyperthermiaAlert: boolean;
  /** `true` when `temperatureC <= 35.0 °C`. */
  readonly hypothermiaAlert: boolean;
}

/** Decoded Bluetooth SIG `0x2A37` optical in-ear heart rate measurement. */
export interface CosinussHeartRateReading {
  /** Heart rate in beats per minute within `[25, 250]`. */
  readonly heartRateBpm: number;
  /** `true` / `false` when sensor contact reporting is supported, otherwise `null`. */
  readonly sensorContactDetected: boolean | null;
  /** Optional cumulative energy expended in kilojoules. */
  readonly energyExpendedKj: number | null;
  /** Zero or more RR intervals converted from `1/1024 s` ticks to milliseconds. */
  readonly rrIntervalsMs: readonly number[];
}

const CORE_QUALITY_LABELS: Readonly<Record<number, CoreTempQualityLabel>> = {
  0: "invalid",
  1: "poor",
  2: "fair",
  3: "good",
  4: "excellent",
  7: "not_available",
};

const FLAG_SKIN_TEMP = 0x01;
const FLAG_CORE_RESERVED = 0x02;
const FLAG_QUALITY_AND_STATE = 0x04;
const FLAG_UNIT_FAHRENHEIT = 0x08;
const FLAG_HEART_RATE = 0x10;
const FLAG_HEAT_STRAIN_INDEX = 0x20;
const FLAG_RESERVED_MASK = 0xc0;

const QS_QUALITY_MASK = 0x07;
const QS_RESERVED_BIT3 = 0x08;
const QS_STATE_SHIFT = 4;
const QS_STATE_MASK = 0x03;
const QS_RESERVED_HIGH_MASK = 0xc0;

const FLOAT32_RESERVED_MANTISSAS = new Set<number>([
  0x007ffffe, 0x007fffff, 0x00800000, 0x00800001, 0x00800002,
]);

const SFLOAT16_RESERVED_VALUES = new Set<number>([
  0x07fe, 0x07ff, 0x0800, 0x0801, 0x0802,
]);

const HTS_TEMPERATURE_TYPES: Readonly<Record<number, HtsTemperatureType>> = {
  1: "armpit",
  2: "body",
  3: "ear",
  4: "finger",
  5: "gastro_intestinal_tract",
  6: "mouth",
  7: "rectum",
  8: "toe",
  9: "tympanum",
};

function rawTempToCelsius(raw: number, isFahrenheit: boolean): number {
  const scaled = raw * 0.01;
  if (isFahrenheit) {
    return ((scaled - 32.0) * 5.0) / 9.0;
  }
  return scaled;
}

/**
 * Decode one greenTEG CORE BLE GATT Core Body Temperature packet (Spec V2.2).
 *
 * Mirrors `parse_greenteg_core_gatt` in `fluctara.devices.thermal.core_temp`.
 *
 * @param payload - Raw BLE GATT notification bytes matching the exact length implied by `Flags`.
 * @returns Validated core/skin temperatures in degrees Celsius, quality/state fields,
 *   optional heart rate and heat strain index, and advisory thermal alerts.
 * @throws Error When `payload` is truncated, carries trailing bytes, sets reserved flag or
 *   quality bits, uses an unassigned quality code (`5` or `6`), or breaches physiological
 *   temperature bounds.
 */
export function parseGreentegCoreGatt(payload: Uint8Array): CoreTempReading {
  if (payload.byteLength < 3) {
    throw new Error("greenTEG CORE GATT payload requires at least 3 bytes.");
  }

  const view = new DataView(payload.buffer, payload.byteOffset, payload.byteLength);
  const flags = view.getUint8(0);
  if ((flags & FLAG_RESERVED_MASK) !== 0) {
    throw new Error("greenTEG CORE GATT reserved flags bits 6–7 must be 0.");
  }

  const hasSkin = (flags & FLAG_SKIN_TEMP) !== 0;
  const hasReserved = (flags & FLAG_CORE_RESERVED) !== 0;
  const hasQs = (flags & FLAG_QUALITY_AND_STATE) !== 0;
  const isFahrenheit = (flags & FLAG_UNIT_FAHRENHEIT) !== 0;
  const hasHr = (flags & FLAG_HEART_RATE) !== 0;
  const hasHsi = (flags & FLAG_HEAT_STRAIN_INDEX) !== 0;

  const expectedLen =
    3 +
    (hasSkin ? 2 : 0) +
    (hasReserved ? 2 : 0) +
    (hasQs ? 1 : 0) +
    (hasHr ? 1 : 0) +
    (hasHsi ? 1 : 0);

  if (payload.byteLength !== expectedLen) {
    throw new Error(
      `greenTEG CORE GATT payload length ${payload.byteLength} does not match expected ${expectedLen} bytes for flags 0x${flags.toString(16).padStart(2, "0")}.`,
    );
  }

  const coreRaw = view.getInt16(1, true);
  let coreTempC: number | null;
  if (coreRaw === CORE_DATA_NOT_AVAILABLE) {
    coreTempC = null;
  } else {
    coreTempC = rawTempToCelsius(coreRaw, isFahrenheit);
    if (coreTempC < MIN_CORE_TEMP_C || coreTempC > MAX_CORE_TEMP_C) {
      throw new Error("Core body temperature lies outside [30.0, 44.0] °C.");
    }
  }

  let offset = 3;
  let skinTempC: number | null = null;
  if (hasSkin) {
    const skinRaw = view.getInt16(offset, true);
    offset += 2;
    if (skinRaw !== CORE_DATA_NOT_AVAILABLE) {
      skinTempC = rawTempToCelsius(skinRaw, isFahrenheit);
      if (skinTempC < MIN_SKIN_TEMP_C || skinTempC > MAX_SKIN_TEMP_C) {
        throw new Error("Skin temperature lies outside [15.0, 45.0] °C.");
      }
    }
  }

  let coreReserved: number | null = null;
  if (hasReserved) {
    coreReserved = view.getInt16(offset, true);
    offset += 2;
  }

  let qualityIndex: number | null = null;
  let qualityLabel: CoreTempQualityLabel | null = null;
  let heartRateState: number | null = null;
  if (hasQs) {
    const qsByte = view.getUint8(offset);
    offset += 1;
    if ((qsByte & (QS_RESERVED_BIT3 | QS_RESERVED_HIGH_MASK)) !== 0) {
      throw new Error(
        "greenTEG CORE Quality & State reserved bits (3, 6–7) must be 0.",
      );
    }
    const qCode = qsByte & QS_QUALITY_MASK;
    const mappedLabel = CORE_QUALITY_LABELS[qCode];
    if (mappedLabel === undefined) {
      throw new Error(
        `Unassigned greenTEG CORE quality code ${qCode} (expected 0–4 or 7).`,
      );
    }
    qualityLabel = mappedLabel;
    qualityIndex = qCode === 7 ? null : qCode;
    heartRateState = (qsByte >> QS_STATE_SHIFT) & QS_STATE_MASK;
  }

  let heartRateBpm: number | null = null;
  if (hasHr) {
    heartRateBpm = view.getUint8(offset);
    offset += 1;
  }

  let heatStrainIndex: number | null = null;
  if (hasHsi) {
    heatStrainIndex = Number((view.getUint8(offset) * 0.1).toFixed(1));
  }

  return {
    coreTempC,
    skinTempC,
    coreReserved,
    qualityIndex,
    qualityLabel,
    heartRateState,
    heartRateBpm,
    heatStrainIndex,
    sourceUnit: isFahrenheit ? "[degF]" : "Cel",
    hyperthermiaAlert: coreTempC !== null && coreTempC >= HYPERTHERMIA_ALERT_C,
    hypothermiaAlert: coreTempC !== null && coreTempC <= HYPOTHERMIA_ALERT_C,
  };
}

/**
 * Decode one IEEE-11073-20601 32-bit `FLOAT`, failing closed on reserved sentinels.
 *
 * Mirrors `decode_ieee11073_float32` in `fluctara.devices.thermal.cosinuss`.
 *
 * @param rawU32 - Unsigned 32-bit wire integer (low 24 bits signed mantissa, top 8 bits signed exponent).
 * @returns Finite decimal floating-point value `mantissa * 10 ** exponent`.
 * @throws Error When `rawU32` is not an integer in `[0, 0xFFFFFFFF]` or encodes a reserved sentinel.
 */
export function decodeIeee11073Float32(rawU32: number): number {
  if (!Number.isInteger(rawU32) || rawU32 < 0 || rawU32 > 0xffffffff) {
    throw new Error("IEEE-11073 FLOAT requires an unsigned 32-bit integer.");
  }
  const rawMantissa = rawU32 & 0x00ffffff;
  const rawExponent = (rawU32 >>> 24) & 0xff;
  if (rawExponent === 0 && FLOAT32_RESERVED_MANTISSAS.has(rawMantissa)) {
    throw new Error(
      `IEEE-11073 FLOAT reserved sentinel 0x${rawU32.toString(16).padStart(8, "0")}.`,
    );
  }
  const mantissa =
    rawMantissa >= 0x00800000 ? rawMantissa - 0x01000000 : rawMantissa;
  const exponent = rawExponent >= 0x80 ? rawExponent - 0x100 : rawExponent;
  return mantissa * 10.0 ** exponent;
}

/**
 * Decode one IEEE-11073-20601 16-bit `SFLOAT`, failing closed on reserved sentinels.
 *
 * Mirrors `decode_ieee11073_sfloat16` in `fluctara.devices.thermal.cosinuss`.
 *
 * @param rawU16 - Unsigned 16-bit wire integer (low 12 bits signed mantissa, top 4 bits signed exponent).
 * @returns Finite decimal floating-point value `mantissa * 10 ** exponent`.
 * @throws Error When `rawU16` is not an integer in `[0, 0xFFFF]` or encodes a reserved sentinel.
 */
export function decodeIeee11073Sfloat16(rawU16: number): number {
  if (!Number.isInteger(rawU16) || rawU16 < 0 || rawU16 > 0xffff) {
    throw new Error("IEEE-11073 SFLOAT requires an unsigned 16-bit integer.");
  }
  if (SFLOAT16_RESERVED_VALUES.has(rawU16)) {
    throw new Error(
      `IEEE-11073 SFLOAT reserved sentinel 0x${rawU16.toString(16).padStart(4, "0")}.`,
    );
  }
  const rawMantissa = rawU16 & 0x0fff;
  const rawExponent = (rawU16 >>> 12) & 0x0f;
  const mantissa = rawMantissa >= 0x0800 ? rawMantissa - 0x1000 : rawMantissa;
  const exponent = rawExponent >= 0x08 ? rawExponent - 0x10 : rawExponent;
  return mantissa * 10.0 ** exponent;
}

/**
 * Decode a standard Bluetooth SIG `0x2A1C` Temperature Measurement payload.
 *
 * Mirrors `parse_cosinuss_temperature_2a1c` in `fluctara.devices.thermal.cosinuss`.
 *
 * @param payload - Raw BLE GATT indication bytes (5 bytes base + optional 7-byte Date Time +
 *   optional 1-byte Temperature Type).
 * @returns Validated Celsius temperature, unit provenance, optional site type, and alerts.
 * @throws Error When `payload` length disagrees with flags, uses an unknown temperature type
 *   code, contains a reserved IEEE-11073 sentinel, or lies outside `[30.0, 44.0] °C`.
 */
export function parseCosinussTemperature2a1c(
  payload: Uint8Array,
): CosinussTemperatureReading {
  if (payload.byteLength < 5) {
    throw new Error(
      "Bluetooth SIG 0x2A1C Temperature Measurement requires >= 5 bytes.",
    );
  }
  const view = new DataView(payload.buffer, payload.byteOffset, payload.byteLength);
  const flags = view.getUint8(0);
  const isFahrenheit = (flags & 0x01) !== 0;
  const hasTimestamp = (flags & 0x02) !== 0;
  const hasType = (flags & 0x04) !== 0;
  const expectedLen = 5 + (hasTimestamp ? 7 : 0) + (hasType ? 1 : 0);
  if (payload.byteLength !== expectedLen) {
    throw new Error(
      `Bluetooth SIG 0x2A1C payload length ${payload.byteLength} does not match expected ${expectedLen} bytes for flags 0x${flags.toString(16).padStart(2, "0")}.`,
    );
  }

  const rawU32 = view.getUint32(1, true);
  const rawTemp = decodeIeee11073Float32(rawU32);
  const temperatureC = isFahrenheit ? ((rawTemp - 32.0) * 5.0) / 9.0 : rawTemp;
  if (temperatureC < MIN_CORE_TEMP_C || temperatureC > MAX_CORE_TEMP_C) {
    throw new Error("Cosinuss temperature lies outside [30.0, 44.0] °C.");
  }

  const offset = 5 + (hasTimestamp ? 7 : 0);
  let temperatureType: HtsTemperatureType | null = null;
  if (hasType) {
    const typeCode = view.getUint8(offset);
    const mapped = HTS_TEMPERATURE_TYPES[typeCode];
    if (mapped === undefined) {
      throw new Error(
        `Unknown Bluetooth SIG Temperature Type code ${typeCode}.`,
      );
    }
    temperatureType = mapped;
  }

  return {
    temperatureC,
    sourceUnit: isFahrenheit ? "[degF]" : "Cel",
    temperatureType,
    hasTimestamp,
    hyperthermiaAlert: temperatureC >= HYPERTHERMIA_ALERT_C,
    hypothermiaAlert: temperatureC <= HYPOTHERMIA_ALERT_C,
  };
}

/**
 * Decode a standard Bluetooth SIG `0x2A37` Heart Rate Measurement payload.
 *
 * Mirrors `parse_cosinuss_heart_rate_2a37` in `fluctara.devices.thermal.cosinuss`.
 *
 * @param payload - Raw BLE GATT notification bytes from characteristic `0x2A37`.
 * @returns Validated heart rate (BPM), sensor contact status, energy expended, and RR intervals.
 * @throws Error When `payload` is truncated, has odd trailing RR bytes, carries unexpected
 *   trailing bytes, or heart rate lies outside `[25, 250]` BPM.
 */
export function parseCosinussHeartRate2a37(
  payload: Uint8Array,
): CosinussHeartRateReading {
  if (payload.byteLength < 2) {
    throw new Error(
      "Bluetooth SIG 0x2A37 Heart Rate Measurement requires >= 2 bytes.",
    );
  }
  const view = new DataView(payload.buffer, payload.byteOffset, payload.byteLength);
  const flags = view.getUint8(0);
  const isU16 = (flags & 0x01) !== 0;
  const contactSupported = (flags & 0x04) !== 0;
  const sensorContactDetected: boolean | null = contactSupported
    ? (flags & 0x02) !== 0
    : null;
  const hasEnergy = (flags & 0x08) !== 0;
  const hasRr = (flags & 0x10) !== 0;

  let offset = 1;
  const hrSize = isU16 ? 2 : 1;
  if (payload.byteLength < offset + hrSize) {
    throw new Error(
      "Bluetooth SIG 0x2A37 payload truncated in heart rate field.",
    );
  }
  const heartRateBpm = isU16 ? view.getUint16(offset, true) : view.getUint8(offset);
  offset += hrSize;
  if (heartRateBpm < 25 || heartRateBpm > 250) {
    throw new Error("Cosinuss heart_rate_bpm lies outside [25, 250] bpm.");
  }

  let energyExpendedKj: number | null = null;
  if (hasEnergy) {
    if (payload.byteLength < offset + 2) {
      throw new Error(
        "Bluetooth SIG 0x2A37 payload truncated in energy expended field.",
      );
    }
    energyExpendedKj = view.getUint16(offset, true);
    offset += 2;
  }

  const rrIntervalsMs: number[] = [];
  if (hasRr) {
    const rem = payload.byteLength - offset;
    if (rem < 2 || rem % 2 !== 0) {
      throw new Error(
        "Bluetooth SIG 0x2A37 RR-interval payload must be >= 2 even bytes.",
      );
    }
    for (let pos = offset; pos < payload.byteLength; pos += 2) {
      const ticks = view.getUint16(pos, true);
      rrIntervalsMs.push((ticks * 1000.0) / 1024.0);
    }
  } else if (offset !== payload.byteLength) {
    throw new Error(
      "Bluetooth SIG 0x2A37 payload contains unexpected trailing bytes.",
    );
  }

  return {
    heartRateBpm,
    sensorContactDetected,
    energyExpendedKj,
    rrIntervalsMs,
  };
}

/**
 * Decode one 2-byte IEEE-11073 `SFLOAT` SpO2 percentage reading in `[50.0, 100.0]`.
 *
 * Mirrors `parse_cosinuss_spo2_sfloat` in `fluctara.devices.thermal.cosinuss`.
 *
 * @param payload - Exact 2-byte little-endian IEEE-11073 16-bit `SFLOAT`.
 * @returns Validated SpO2 percentage within `[50.0, 100.0]`.
 * @throws Error When `payload` is not 2 bytes, encodes a sentinel, or lies outside `[50.0, 100.0]`.
 */
export function parseCosinussSpo2Sfloat(payload: Uint8Array): number {
  if (payload.byteLength !== 2) {
    throw new Error("Cosinuss SFLOAT SpO2 payload must be exactly 2 bytes.");
  }
  const view = new DataView(payload.buffer, payload.byteOffset, payload.byteLength);
  const spo2 = decodeIeee11073Sfloat16(view.getUint16(0, true));
  if (spo2 < 50.0 || spo2 > 100.0) {
    throw new Error("Cosinuss spo2_pct lies outside [50.0, 100.0] %.");
  }
  return spo2;
}

/**
 * Decode one 2-byte IEEE-11073 `SFLOAT` optical perfusion index in `[0.0, 100.0]`.
 *
 * Mirrors `parse_cosinuss_perfusion_sfloat` in `fluctara.devices.thermal.cosinuss`.
 *
 * @param payload - Exact 2-byte little-endian IEEE-11073 16-bit `SFLOAT`.
 * @returns Validated non-negative optical perfusion percentage within `[0.0, 100.0]`.
 * @throws Error When `payload` is not 2 bytes, encodes a sentinel, or lies outside `[0.0, 100.0]`.
 */
export function parseCosinussPerfusionSfloat(payload: Uint8Array): number {
  if (payload.byteLength !== 2) {
    throw new Error(
      "Cosinuss SFLOAT perfusion payload must be exactly 2 bytes.",
    );
  }
  const view = new DataView(payload.buffer, payload.byteOffset, payload.byteLength);
  const perfusion = decodeIeee11073Sfloat16(view.getUint16(0, true));
  if (perfusion < 0.0 || perfusion > 100.0) {
    throw new Error("Cosinuss perfusion index lies outside [0.0, 100.0].");
  }
  return perfusion;
}
