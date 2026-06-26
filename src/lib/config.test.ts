// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for API configuration
import { describe, expect, it } from "vitest";
import { API_BASE } from "./config";

describe("API_BASE", () => {
  it("is a string with no trailing slash", () => {
    expect(typeof API_BASE).toBe("string");
    expect(API_BASE.endsWith("/")).toBe(false);
  });

  it("is an http(s) origin", () => {
    expect(API_BASE).toMatch(/^https?:\/\//);
  });

  it("defaults production builds to the public API origin", () => {
    expect(API_BASE).toBe("https://api.fluctara.com");
  });
});
