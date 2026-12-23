// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for the Learn library client.

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startRuntime, stopRuntime } from "../../tests/neuron-model-runtime";
import { entriesPath, learnApi, parseEntryId } from "./learn-api";

beforeAll(() => startRuntime(), 120_000);
afterAll(stopRuntime, 120_000);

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
  it("matches the catalogue counts, searches within a topic and opens a path step", async () => {
    const index = await learnApi.index();
    const all = await learnApi.entries(null, "");
    expect(all.entries.length).toBeGreaterThan(0);
    for (const { topic, count } of index.topics) {
      expect(all.entries.filter((entry) => entry.topic === topic)).toHaveLength(count);
    }
    expect(entriesPath("aspect", "trine")).toBe("/api/v1/learn/entries?topic=aspect&q=trine");
    const matches = await learnApi.entries("aspect", " trine ");
    expect(matches.entries.map(({ id }) => id)).toEqual(["aspect:trine"]);
    expect(index.paths.flatMap(({ steps }) => steps)).toContainEqual({
      topic: "sacred_geometry", key: "flower_of_life",
    });
    const flower = await learnApi.entry("sacred_geometry", "flower_of_life");
    expect(flower.id).toBe("sacred_geometry:flower_of_life");
    expect(flower.sources.length).toBeGreaterThan(0);
    expect(index.gaps).toContainEqual({ topic: "planet", key: "chiron", name: "Chiron" });
    await expect(learnApi.entry("planet", "chiron")).rejects.toMatchObject({ status: 404 });
  });
});
