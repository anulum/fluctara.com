// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Backend Golden Parity Tests for Myography Profiles, Movella DOT & MyoWare Serial

import { describe, expect, it } from "vitest";
import golden from "../fixtures/sensorics-t8-golden.json";
import {
  MAX_MOVELLA_PAYLOAD_BYTES,
  MAX_MYOWARE_SERIAL_LINE_BYTES,
  MIN_MOVELLA_PAYLOAD_BYTES,
  MOVELLA_DOT_PROFILE,
  MOVELLA_MEASUREMENT_SERVICE_UUID,
  MOVELLA_MEDIUM_PAYLOAD_CHAR_UUID,
  SEMG_DEVICE_PROFILES,
  parseMovellaDotPayload,
  parseMyowareSerialLine,
} from "./myoware-serial";

function hexToBytes(hex: string): Uint8Array {
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < bytes.length; i += 1) {
    bytes[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

describe("myography profiles parity with FLUCTARA backend", () => {
  it("matches every landed BE sEMG and Movella DOT profile and UUID constant", () => {
    expect(SEMG_DEVICE_PROFILES).toEqual(golden.profiles.semg);
    for (const profile of SEMG_DEVICE_PROFILES) {
      expect(profile.qualificationStatus).toBe("NOT_INTEGRATED");
    }
    expect(MOVELLA_MEASUREMENT_SERVICE_UUID).toBe(golden.profiles.movellaDot.serviceUuid);
    expect(MOVELLA_MEDIUM_PAYLOAD_CHAR_UUID).toBe(
      golden.profiles.movellaDot.characteristicUuid,
    );
    expect(MIN_MOVELLA_PAYLOAD_BYTES).toBe(golden.profiles.movellaDot.minPayloadBytes);
    expect(MAX_MOVELLA_PAYLOAD_BYTES).toBe(golden.profiles.movellaDot.maxPayloadBytes);
    expect(MOVELLA_DOT_PROFILE).toEqual(golden.profiles.movellaDot.profile);
  });
});

describe("parseMovellaDotPayload golden parity", () => {
  it("matches every valid BE Movella DOT payload vector including non-zero buffer offsets", () => {
    for (const vector of golden.movellaDotCases.valid) {
      const raw = hexToBytes(vector.hex);
      // Wrap inside a larger ArrayBuffer to verify byteOffset slicing correctness.
      const padded = new Uint8Array(raw.byteLength + 4);
      padded.set(raw, 2);
      const slice = padded.subarray(2, 2 + raw.byteLength);

      const sample = parseMovellaDotPayload(slice);
      expect(sample.timestampUs).toBe(vector.expected.timestampUs);
      expect(sample.quatW).toBeCloseTo(vector.expected.quatW, 11);
      expect(sample.quatX).toBeCloseTo(vector.expected.quatX, 11);
      expect(sample.quatY).toBeCloseTo(vector.expected.quatY, 11);
      expect(sample.quatZ).toBeCloseTo(vector.expected.quatZ, 11);
      expect(sample.freeAccelMS2[0]).toBeCloseTo(vector.expected.freeAccelMS2[0], 11);
      expect(sample.freeAccelMS2[1]).toBeCloseTo(vector.expected.freeAccelMS2[1], 11);
      expect(sample.freeAccelMS2[2]).toBeCloseTo(vector.expected.freeAccelMS2[2], 11);
      expect(sample.rollDeg).toBeCloseTo(vector.expected.rollDeg, 11);
      expect(sample.pitchDeg).toBeCloseTo(vector.expected.pitchDeg, 11);
      expect(sample.yawDeg).toBeCloseTo(vector.expected.yawDeg, 11);
    }
  });

  it("refuses every invalid BE Movella DOT payload vector", () => {
    for (const vector of golden.movellaDotCases.invalidHex) {
      expect(() => parseMovellaDotPayload(hexToBytes(vector.hex))).toThrow();
    }
  });
});

describe("parseMyowareSerialLine local WebSerial framing", () => {
  it("parses valid delimited numeric lines for 1 to 4 channels", () => {
    expect(parseMyowareSerialLine("42.5", 1)).toEqual([42.5]);
    expect(parseMyowareSerialLine("  -12.5, 34.0; 0.75\t88.25  ", 4)).toEqual([
      -12.5, 34.0, 0.75, 88.25,
    ]);
  });

  it("refuses invalid channel counts, overlong/empty lines, mismatches, and non-finite tokens", () => {
    expect(() => parseMyowareSerialLine("1,2", 0)).toThrow(/expectedChannels/);
    expect(() => parseMyowareSerialLine("1,2", 33)).toThrow(/expectedChannels/);
    expect(() => parseMyowareSerialLine("1,2", 1.5)).toThrow(/expectedChannels/);
    expect(() =>
      parseMyowareSerialLine("1".repeat(MAX_MYOWARE_SERIAL_LINE_BYTES + 1), 1),
    ).toThrow(/maximum permitted length/);
    expect(() => parseMyowareSerialLine("   ", 1)).toThrow(/non-empty/);
    expect(() => parseMyowareSerialLine("1, 2", 3)).toThrow(/Expected 3/);
    expect(() => parseMyowareSerialLine("1, NaN", 2)).toThrow(/finite number/);
    expect(() => parseMyowareSerialLine("1, Infinity", 2)).toThrow(/finite number/);
    expect(() => parseMyowareSerialLine("1, bad", 2)).toThrow(/finite number/);
  });
});
