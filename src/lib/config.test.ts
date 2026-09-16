// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for API configuration
import { afterEach, describe, expect, it, vi } from "vitest";

import { API_BASE } from "./config";

async function loadConfig(base: string | undefined) {
  vi.resetModules();
  if (base === undefined) {
    vi.stubEnv("NEXT_PUBLIC_API_BASE", "");
  } else {
    vi.stubEnv("NEXT_PUBLIC_API_BASE", base);
  }
  return import("./config");
}

describe("API_BASE", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it("is a string with no trailing slash", () => {
    expect(typeof API_BASE).toBe("string");
    expect(API_BASE.endsWith("/")).toBe(false);
  });

  it("defaults to the same origin, so requests go out relative", async () => {
    const config = await loadConfig(undefined);
    expect(config.API_BASE).toBe("");
    expect(`${config.API_BASE}/api/v1/auth/me`).toBe("/api/v1/auth/me");
  });

  it("uses a configured origin and drops its trailing slash", async () => {
    const config = await loadConfig("http://127.0.0.1:8000/");
    expect(config.API_BASE).toBe("http://127.0.0.1:8000");
  });
});
