// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Backend Golden Parity Tests for Cardiorespiratory Profiles and Local-LAN BCG Parser

import { describe, expect, it } from "vitest";
import golden from "../fixtures/sensorics-t8-golden.json";
import {
  BCG_DEVICE_PROFILES,
  CAPNOGRAPHY_DEVICE_PROFILES,
  MAX_LOCAL_BCG_RESPONSE_BYTES,
  RIP_DEVICE_PROFILES,
  parseLocalBcgPayload,
  validateLocalBcgUrl,
} from "./vernier-ble";

describe("cardiorespiratory device profiles parity with FLUCTARA backend", () => {
  it("matches every landed BE RIP, capnography, and BCG profile and response ceiling", () => {
    expect(RIP_DEVICE_PROFILES).toEqual(golden.profiles.rip);
    expect(CAPNOGRAPHY_DEVICE_PROFILES).toEqual(golden.profiles.capnography);
    expect(BCG_DEVICE_PROFILES).toEqual(golden.profiles.bcg);
    expect(MAX_LOCAL_BCG_RESPONSE_BYTES).toBe(golden.profiles.maxLocalBcgResponseBytes);
  });
});

describe("parseLocalBcgPayload golden parity", () => {
  it("matches every valid BE local-LAN BCG frame (object and UTF-8 JSON string inputs)", () => {
    for (const vector of golden.localBcgCases.valid) {
      expect(parseLocalBcgPayload(vector.payload)).toEqual(vector.expected);
      expect(parseLocalBcgPayload(JSON.stringify(vector.payload))).toEqual(vector.expected);
    }
  });

  it("refuses every invalid BE local-LAN BCG payload plus string size/syntax and non-finite guards", () => {
    for (const vector of golden.localBcgCases.invalid) {
      expect(() =>
        parseLocalBcgPayload(vector.payload as Readonly<Record<string, unknown>>),
      ).toThrow();
    }
    expect(() => parseLocalBcgPayload("x".repeat(MAX_LOCAL_BCG_RESPONSE_BYTES + 1))).toThrow(
      /maximum permitted byte length/,
    );
    expect(() => parseLocalBcgPayload("{not-valid-json")).toThrow(/valid JSON/);
    expect(() => parseLocalBcgPayload("[1, 2, 3]")).toThrow(/must be an object/);
    expect(() => parseLocalBcgPayload("null")).toThrow(/must be an object/);
    expect(() =>
      parseLocalBcgPayload({
        timestamp_s: 10,
        heart_rate_bpm: Number.NaN,
        respiratory_rate_bpm: 12,
        actigraphy_au: 0.5,
        signal_quality: 0.9,
      }),
    ).toThrow(/finite/);
    expect(() =>
      parseLocalBcgPayload({
        timestamp_s: 10,
        heart_rate_bpm: 60,
        respiratory_rate_bpm: 12,
        actigraphy_au: 0.5,
        signal_quality: 0.9,
        bcg_samples: [0.1, Number.POSITIVE_INFINITY],
      }),
    ).toThrow(/finite/);
  });
});

describe("validateLocalBcgUrl golden parity", () => {
  it("accepts every valid BE loopback and private-LAN BCG bridge URL", () => {
    for (const vector of golden.localBcgCases.urlValidCases) {
      expect(validateLocalBcgUrl(vector.url)).toBe(vector.expected);
    }
  });

  it("refuses every invalid BE public, link-local, DNS, and non-HTTP BCG URL", () => {
    for (const url of golden.localBcgCases.urlInvalidCases) {
      expect(() => validateLocalBcgUrl(url)).toThrow();
    }
  });
});
