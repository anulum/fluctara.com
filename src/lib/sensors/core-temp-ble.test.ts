// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Backend Golden Parity Tests for Thermal BLE Parsers and Biochemical Profiles

import { describe, expect, it } from "vitest";
import golden from "../fixtures/sensorics-t810-thermal-golden.json";
import {
  CORE_DATA_NOT_AVAILABLE,
  COSINUSS_DEVICE_PROFILE,
  COSINUSS_HEART_RATE_CHAR_UUID,
  COSINUSS_HRS_SERVICE_UUID,
  COSINUSS_HTS_SERVICE_UUID,
  COSINUSS_TEMPERATURE_CHAR_UUID,
  EGG_DEVICE_PROFILE,
  GREENTEG_CORE_CHAR_UUID,
  GREENTEG_CORE_SERVICE_UUID,
  HYPERTHERMIA_ALERT_C,
  HYPOTHERMIA_ALERT_C,
  MAX_CORE_TEMP_C,
  MAX_SKIN_TEMP_C,
  MIN_CORE_TEMP_C,
  MIN_SKIN_TEMP_C,
  SWEAT_DEVICE_PROFILES,
  THERMAL_DEVICE_PROFILES,
  decodeIeee11073Float32,
  decodeIeee11073Sfloat16,
  parseCosinussHeartRate2a37,
  parseCosinussPerfusionSfloat,
  parseCosinussSpo2Sfloat,
  parseCosinussTemperature2a1c,
  parseGreentegCoreGatt,
} from "./core-temp-ble";

function hexToPaddedSubarray(hex: string): Uint8Array {
  const raw = new Uint8Array(hex.length / 2);
  for (let i = 0; i < raw.length; i += 1) {
    raw[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  // Wrap inside a larger ArrayBuffer to verify non-zero byteOffset slicing.
  const padded = new Uint8Array(raw.byteLength + 4);
  padded.set(raw, 2);
  return padded.subarray(2, 2 + raw.byteLength);
}

describe("thermal and biochemical constants and profiles parity with FLUCTARA backend", () => {
  it("matches every landed BE UUID, physiological limit, and device profile", () => {
    expect(GREENTEG_CORE_SERVICE_UUID).toBe(golden.constants.greentegCoreServiceUuid);
    expect(GREENTEG_CORE_CHAR_UUID).toBe(golden.constants.greentegCoreCharUuid);
    expect(CORE_DATA_NOT_AVAILABLE).toBe(golden.constants.coreDataNotAvailable);
    expect(MIN_CORE_TEMP_C).toBe(golden.constants.minCoreTempC);
    expect(MAX_CORE_TEMP_C).toBe(golden.constants.maxCoreTempC);
    expect(MIN_SKIN_TEMP_C).toBe(golden.constants.minSkinTempC);
    expect(MAX_SKIN_TEMP_C).toBe(golden.constants.maxSkinTempC);
    expect(HYPERTHERMIA_ALERT_C).toBe(golden.constants.hyperthermiaAlertC);
    expect(HYPOTHERMIA_ALERT_C).toBe(golden.constants.hypothermiaAlertC);
    expect(COSINUSS_HTS_SERVICE_UUID).toBe(golden.constants.cosinussHtsServiceUuid);
    expect(COSINUSS_TEMPERATURE_CHAR_UUID).toBe(
      golden.constants.cosinussTemperatureCharUuid,
    );
    expect(COSINUSS_HRS_SERVICE_UUID).toBe(golden.constants.cosinussHrsServiceUuid);
    expect(COSINUSS_HEART_RATE_CHAR_UUID).toBe(
      golden.constants.cosinussHeartRateCharUuid,
    );

    expect(THERMAL_DEVICE_PROFILES).toEqual(golden.profiles.thermal);
    expect(COSINUSS_DEVICE_PROFILE).toEqual(golden.profiles.cosinuss);
    expect(EGG_DEVICE_PROFILE).toEqual(golden.profiles.egg);
    expect(EGG_DEVICE_PROFILE.qualificationStatus).toBe("NOT_INTEGRATED");
    expect(SWEAT_DEVICE_PROFILES).toEqual(golden.profiles.sweat);
    for (const profile of SWEAT_DEVICE_PROFILES) {
      expect(profile.qualificationStatus).toBe("NOT_INTEGRATED");
    }
  });
});

describe("parseGreentegCoreGatt golden parity", () => {
  it("matches every valid BE greenTEG CORE V2.2 payload vector", () => {
    for (const vector of golden.greentegCoreCases.valid) {
      const reading = parseGreentegCoreGatt(hexToPaddedSubarray(vector.hex));
      if (vector.expected.coreTempC === null) {
        expect(reading.coreTempC).toBeNull();
      } else {
        expect(reading.coreTempC).not.toBeNull();
        expect(reading.coreTempC as number).toBeCloseTo(vector.expected.coreTempC, 12);
      }
      if (vector.expected.skinTempC === null) {
        expect(reading.skinTempC).toBeNull();
      } else {
        expect(reading.skinTempC).not.toBeNull();
        expect(reading.skinTempC as number).toBeCloseTo(vector.expected.skinTempC, 12);
      }
      expect(reading.coreReserved).toBe(vector.expected.coreReserved);
      expect(reading.qualityIndex).toBe(vector.expected.qualityIndex);
      expect(reading.qualityLabel).toBe(vector.expected.qualityLabel);
      expect(reading.heartRateState).toBe(vector.expected.heartRateState);
      expect(reading.heartRateBpm).toBe(vector.expected.heartRateBpm);
      expect(reading.heatStrainIndex).toBe(vector.expected.heatStrainIndex);
      expect(reading.sourceUnit).toBe(vector.expected.sourceUnit);
      expect(reading.hyperthermiaAlert).toBe(vector.expected.hyperthermiaAlert);
      expect(reading.hypothermiaAlert).toBe(vector.expected.hypothermiaAlert);
    }
  });

  it("refuses every invalid BE greenTEG CORE V2.2 payload vector", () => {
    for (const vector of golden.greentegCoreCases.invalidHex) {
      expect(() => parseGreentegCoreGatt(hexToPaddedSubarray(vector.hex))).toThrow();
    }
  });
});

describe("IEEE-11073 FLOAT32 and SFLOAT16 golden parity", () => {
  it("matches every valid BE FLOAT32 and SFLOAT16 vector", () => {
    for (const vector of golden.ieee11073Cases.float32Valid) {
      expect(decodeIeee11073Float32(vector.rawU32)).toBeCloseTo(vector.expected, 12);
    }
    for (const vector of golden.ieee11073Cases.sfloat16Valid) {
      expect(decodeIeee11073Sfloat16(vector.rawU16)).toBeCloseTo(vector.expected, 12);
    }
  });

  it("refuses every invalid BE FLOAT32/SFLOAT16 sentinel, out-of-range, and non-integer value", () => {
    for (const vector of golden.ieee11073Cases.float32Invalid) {
      expect(() => decodeIeee11073Float32(vector.rawU32)).toThrow();
    }
    expect(() => decodeIeee11073Float32(1.5)).toThrow(/unsigned 32-bit/);
    expect(() => decodeIeee11073Float32(Number.NaN)).toThrow(/unsigned 32-bit/);

    for (const vector of golden.ieee11073Cases.sfloat16Invalid) {
      expect(() => decodeIeee11073Sfloat16(vector.rawU16)).toThrow();
    }
    expect(() => decodeIeee11073Sfloat16(1.5)).toThrow(/unsigned 16-bit/);
    expect(() => decodeIeee11073Sfloat16(Number.NaN)).toThrow(/unsigned 16-bit/);
  });
});

describe("Cosinuss BLE SIG 0x2A1C, 0x2A37, SpO2, and perfusion golden parity", () => {
  it("matches every valid BE 0x2A1C temperature vector", () => {
    for (const vector of golden.cosinuss2a1cCases.valid) {
      const reading = parseCosinussTemperature2a1c(hexToPaddedSubarray(vector.hex));
      expect(reading.temperatureC).toBeCloseTo(vector.expected.temperatureC, 12);
      expect(reading.sourceUnit).toBe(vector.expected.sourceUnit);
      expect(reading.temperatureType).toBe(vector.expected.temperatureType);
      expect(reading.hasTimestamp).toBe(vector.expected.hasTimestamp);
      expect(reading.hyperthermiaAlert).toBe(vector.expected.hyperthermiaAlert);
      expect(reading.hypothermiaAlert).toBe(vector.expected.hypothermiaAlert);
    }
  });

  it("refuses every invalid BE 0x2A1C temperature vector", () => {
    for (const vector of golden.cosinuss2a1cCases.invalidHex) {
      expect(() =>
        parseCosinussTemperature2a1c(hexToPaddedSubarray(vector.hex)),
      ).toThrow();
    }
  });

  it("matches every valid BE 0x2A37 heart rate vector", () => {
    for (const vector of golden.cosinuss2a37Cases.valid) {
      const reading = parseCosinussHeartRate2a37(hexToPaddedSubarray(vector.hex));
      expect(reading.heartRateBpm).toBe(vector.expected.heartRateBpm);
      expect(reading.sensorContactDetected).toBe(
        vector.expected.sensorContactDetected,
      );
      expect(reading.energyExpendedKj).toBe(vector.expected.energyExpendedKj);
      expect(reading.rrIntervalsMs).toHaveLength(
        vector.expected.rrIntervalsMs.length,
      );
      for (let i = 0; i < reading.rrIntervalsMs.length; i += 1) {
        expect(reading.rrIntervalsMs[i]).toBeCloseTo(
          vector.expected.rrIntervalsMs[i],
          12,
        );
      }
    }
  });

  it("refuses every invalid BE 0x2A37 heart rate vector", () => {
    for (const vector of golden.cosinuss2a37Cases.invalidHex) {
      expect(() =>
        parseCosinussHeartRate2a37(hexToPaddedSubarray(vector.hex)),
      ).toThrow();
    }
  });

  it("matches every valid and invalid BE SFLOAT SpO2 and perfusion vector", () => {
    for (const vector of golden.cosinussSfloatMetricCases.spo2Valid) {
      expect(parseCosinussSpo2Sfloat(hexToPaddedSubarray(vector.hex))).toBeCloseTo(
        vector.expected,
        12,
      );
    }
    for (const vector of golden.cosinussSfloatMetricCases.spo2InvalidHex) {
      expect(() =>
        parseCosinussSpo2Sfloat(hexToPaddedSubarray(vector.hex)),
      ).toThrow();
    }
    for (const vector of golden.cosinussSfloatMetricCases.perfusionValid) {
      expect(
        parseCosinussPerfusionSfloat(hexToPaddedSubarray(vector.hex)),
      ).toBeCloseTo(vector.expected, 12);
    }
    for (const vector of golden.cosinussSfloatMetricCases.perfusionInvalidHex) {
      expect(() =>
        parseCosinussPerfusionSfloat(hexToPaddedSubarray(vector.hex)),
      ).toThrow();
    }
  });
});
