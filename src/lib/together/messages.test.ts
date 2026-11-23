// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for /session/together bilingual message dictionary
import { describe, expect, it } from "vitest";
import { togetherMessages } from "./messages";

describe("togetherMessages", () => {
  it("returns Slovak strings for sk and English fallback for en or unsupported tags", () => {
    const en = togetherMessages("en");
    const sk = togetherMessages("sk");
    const fallback = togetherMessages("de");
    expect(en.title).toBe("Listen together");
    expect(sk.title).toBe("Spoločné sedenie");
    expect(fallback).toBe(en);
    for (const [key, value] of Object.entries(en)) {
      expect(value.length, `en.${key}`).toBeGreaterThan(0);
    }
    for (const [key, value] of Object.entries(sk)) {
      expect(value.length, `sk.${key}`).toBeGreaterThan(0);
    }
  });
});
