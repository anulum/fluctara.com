// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for the Learn library client.

import { beforeEach, describe, expect, it, vi } from "vitest";

const http = vi.hoisted(() => ({ authenticatedJson: vi.fn() }));
vi.mock("./api", () => http);

import { entriesPath, learnApi, parseEntryId } from "./learn-api";

beforeEach(() => {
  http.authenticatedJson.mockReset().mockResolvedValue({});
});

describe("entriesPath", () => {
  it("sends a topic and a trimmed query of at least two characters", () => {
    expect(entriesPath(null, "")).toBe("/api/v1/learn/entries");
    expect(entriesPath("sign", " a ")).toBe("/api/v1/learn/entries?topic=sign");
    expect(entriesPath(null, " saturn return ")).toBe("/api/v1/learn/entries?q=saturn+return");
    expect(entriesPath("rhythm", "x".repeat(120))).toBe(
      `/api/v1/learn/entries?topic=rhythm&q=${"x".repeat(100)}`,
    );
  });
});

describe("parseEntryId", () => {
  it("accepts well-formed ids of known topics only", () => {
    expect(parseEntryId("lunar_phase:full_moon")).toEqual({ topic: "lunar_phase", key: "full_moon" });
    expect(parseEntryId("house:12")).toEqual({ topic: "house", key: "12" });
    expect(parseEntryId("comet:halley")).toBeNull();
    expect(parseEntryId("sign:Leo")).toBeNull();
    expect(parseEntryId("leo")).toBeNull();
  });
});

describe("learnApi", () => {
  it("calls the Learn routes", async () => {
    await learnApi.index();
    await learnApi.entries("aspect", "trine");
    await learnApi.entry("sacred_geometry", "flower_of_life");
    expect(http.authenticatedJson.mock.calls).toEqual([
      ["/api/v1/learn"],
      ["/api/v1/learn/entries?topic=aspect&q=trine"],
      ["/api/v1/learn/entries/sacred_geometry/flower_of_life"],
    ]);
  });
});
