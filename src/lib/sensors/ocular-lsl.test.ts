// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Backend Golden Parity Tests for Ocular Profiles and Open Gaze v2.0 Parser

import { describe, expect, it } from "vitest";
import golden from "../fixtures/sensorics-t8-golden.json";
import {
  DEFAULT_GAZEPOINT_PORT,
  GAZEPOINT_ENABLE_COMMANDS,
  MAX_GAZEPOINT_LINE_BYTES,
  OCULAR_DEVICE_PROFILES,
  parseGazepointEye3dPupilMm,
  parseGazepointRecLine,
  validateLocalGazepointHost,
} from "./ocular-lsl";

describe("ocular device profiles parity with FLUCTARA backend", () => {
  it("matches every landed BE OCULAR_DEVICE_PROFILES entry and video-persistence guarantee", () => {
    expect(OCULAR_DEVICE_PROFILES).toEqual(golden.profiles.ocular);
    for (const profile of OCULAR_DEVICE_PROFILES) {
      expect(profile.videoPersistence).toBe("NONE_EPHEMERAL_NUMERICAL_ONLY");
    }
    expect(DEFAULT_GAZEPOINT_PORT).toBe(golden.gazepoint.defaultPort);
    expect(MAX_GAZEPOINT_LINE_BYTES).toBe(golden.gazepoint.maxLineBytes);
    expect(GAZEPOINT_ENABLE_COMMANDS).toBe(golden.gazepoint.enableCommandsUtf8);
  });
});

describe("parseGazepointEye3dPupilMm golden parity", () => {
  it("matches every valid BE 3D pupil vector", () => {
    for (const vector of golden.gazepoint.eye3dCases) {
      const [left, right] = parseGazepointEye3dPupilMm(vector.line);
      const [expLeft, expRight] = vector.expected;
      if (expLeft === null) {
        expect(left).toBeNull();
      } else {
        expect(left).toBeCloseTo(expLeft, 11);
      }
      if (expRight === null) {
        expect(right).toBeNull();
      } else {
        expect(right).toBeCloseTo(expRight, 11);
      }
    }
  });

  it("refuses every invalid BE 3D pupil line plus empty and overflow attributes", () => {
    for (const line of golden.gazepoint.eye3dInvalidLines) {
      expect(() => parseGazepointEye3dPupilMm(line)).toThrow();
    }
    expect(() =>
      parseGazepointEye3dPupilMm('<REC LPUPILD="   " LPUPILV="1" />'),
    ).toThrow(/numeric/);
    expect(() =>
      parseGazepointEye3dPupilMm('<REC LPUPILD="1e309" LPUPILV="1" />'),
    ).toThrow(/finite/);
  });
});

describe("parseGazepointRecLine golden parity", () => {
  it("refuses a pupil that is finite in metres and not in millimetres, and averages two huge ones", () => {
    const record = (left: string, right: string) =>
      `<REC TIME="1" FPOGX="0.5" FPOGY="0.5" FPOGV="1" LPUPILD="${left}" LPUPILV="1" RPUPILD="${right}" RPUPILV="1" />`;
    for (const [left, right, side] of [["1e306", "0.003", "LPUPILD"], ["0.003", "1e306", "RPUPILD"]]) {
      expect(() => parseGazepointEye3dPupilMm(record(left, right))).toThrow(`'${side}' must be finite`);
      expect(() => parseGazepointRecLine(record(left, right))).toThrow(`'${side}' must be finite`);
    }
    expect(parseGazepointRecLine(record("1.7e305", "1.7e305")).pupilDiameterMm).toBe(1.7e305 * 1000);
  });

  it("matches every valid BE Open Gaze v2.0 record vector (approx FOV and exact atan2)", () => {
    for (const vector of golden.gazepoint.recCases) {
      const sample = parseGazepointRecLine(vector.line, vector.options);
      expect(sample.timestampS).toBeCloseTo(vector.expected.timestampS, 11);
      expect(sample.gazeAzimuthDeg).toBeCloseTo(vector.expected.gazeAzimuthDeg, 11);
      expect(sample.gazeElevationDeg).toBeCloseTo(vector.expected.gazeElevationDeg, 11);
      expect(sample.pupilDiameterMm).toBeCloseTo(vector.expected.pupilDiameterMm, 11);
      expect(sample.confidence).toBeCloseTo(vector.expected.confidence, 11);
    }
  });

  it("refuses every invalid BE Open Gaze v2.0 record and option combination", () => {
    for (const vector of golden.gazepoint.recInvalidCases) {
      expect(() => parseGazepointRecLine(vector.line, vector.options)).toThrow();
    }
    const validLine = golden.gazepoint.recCases[0].line;
    expect(() =>
      parseGazepointRecLine(validLine, { approxFovVerticalDeg: 0 }),
    ).toThrow(/Field-of-view/);
    expect(() =>
      parseGazepointRecLine(validLine, {
        screenWidthM: 0.5,
        screenHeightM: 0.3,
        viewingDistanceM: Number.NaN,
      }),
    ).toThrow(/positive and finite/);
    expect(() =>
      parseGazepointRecLine(validLine, { screenHeightM: 0.3 }),
    ).toThrow(/provided together/);
    expect(() =>
      parseGazepointRecLine(validLine, { viewingDistanceM: 0.6 }),
    ).toThrow(/provided together/);
  });
});

describe("validateLocalGazepointHost golden parity", () => {
  it("accepts every valid BE loopback/private host and full-form IPv6 ULA", () => {
    for (const vector of golden.gazepoint.hostValidCases) {
      expect(validateLocalGazepointHost(vector.host)).toBe(vector.expected);
    }
    expect(validateLocalGazepointHost("fc00:0:0:0:0:0:0:1")).toBe("fc00:0:0:0:0:0:0:1");
    expect(validateLocalGazepointHost("fd00::")).toBe("fd00::");
  });

  it("refuses every invalid BE host plus malformed IPv6 syntax", () => {
    for (const host of golden.gazepoint.hostInvalidCases) {
      expect(() => validateLocalGazepointHost(host)).toThrow();
    }
    for (const malformed of [
      "192.169.1.1",
      "fc00:0:0:0:0:0:1",
      "fc00::1::1",
      "1:2:3:4::5:6:7:8",
      "zzzz::1",
      "::zzzz",
    ]) {
      expect(() => validateLocalGazepointHost(malformed)).toThrow();
    }
  });
});
