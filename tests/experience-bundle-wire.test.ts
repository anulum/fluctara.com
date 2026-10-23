// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Dedicated portable experience source qualification
import { describe, expect, it } from "vitest";
import vectorText from "./fixtures/experience-bundles.json?raw";
const vectors: { floats: { value: number; expected: string }[] } = JSON.parse(vectorText);
import { experienceRecord, experienceIdentifier, experienceDigest, experienceCount, experienceText, experienceTime, experienceUtcTime, experienceBase64, experienceSha256, experienceFloat } from "../src/lib/experience-bundle-wire";

describe("portable primitive public readers", () => {
  it("requires exact own fields and original identities", () => {
    expect(experienceRecord({ a: 1 }, ["a"])).toEqual({ a: 1 });
    for (const value of [null, 3, [], {}, { a: 1, b: 2 }, Object.create({ a: 1 })]) expect(() => experienceRecord(value, ["a"])).toThrow();
    expect(experienceIdentifier("original/a.b:c+1-2")).toBe("original/a.b:c+1-2");
    for (const value of [3, "", "-start", "x y", "x".repeat(129)]) expect(() => experienceIdentifier(value)).toThrow();
    expect(experienceDigest("a".repeat(64))).toBe("a".repeat(64));
    for (const value of [null, "A".repeat(64), "a".repeat(63)]) expect(() => experienceDigest(value)).toThrow();
    expect(experienceCount(3, 1, 3)).toBe(3);
    for (const value of ["3", 0, 4, 1.5, Infinity, Number.MAX_SAFE_INTEGER + 1]) expect(() => experienceCount(value, 1, 3)).toThrow();
  });
  it("counts Unicode scalar values and refuses corrupt text", () => {
    expect(experienceText("𝄞é", 2)).toBe("𝄞é");
    for (const value of [3, "", "abc", "\u0000", "\ud800"]) expect(() => experienceText(value, 2)).toThrow();
  });
  it("preserves explicit calendar precision and actual UTC rollover", () => {
    expect(experienceTime("2024-02-29t23:59:59.123456z")).toBe("2024-02-29t23:59:59.123456z");
    expect(experienceUtcTime("2024-03-01T00:30:00.123456+01:00")).toBe("2024-02-29T23:30:00.123456Z");
    expect(experienceUtcTime("2000-02-29T00:00:00.0Z")).toBe("2000-02-29T00:00:00Z");
    expect(experienceUtcTime("2026-01-01T00:00:00Z")).toBe("2026-01-01T00:00:00Z");
    expect(experienceUtcTime("2026-12-31T23:30:00.1-01:00")).toBe("2027-01-01T00:30:00.100000Z");
    for (const value of [0, "1770000000", "2026-01-01", "2026-01-01T00:00:00", "2026-01-01T00:00:00.1234567Z", "0000-01-01T00:00:00Z", "2026-00-01T00:00:00Z", "2026-13-01T00:00:00Z", "2026-01-00T00:00:00Z", "1900-02-29T00:00:00Z", "2026-01-01T24:00:00Z", "2026-01-01T00:60:00Z", "2026-01-01T00:00:60Z", "2026-01-01T00:00:00+24:00", "2026-01-01T00:00:00-00:60", "2026-02-30T00:00:00Z"]) expect(() => experienceUtcTime(value)).toThrow();
    for (const value of ["0001-01-01T00:00:00+01:00", "9999-12-31T23:59:59-01:00"]) expect(() => experienceUtcTime(value)).toThrow(/calendar/);
  });
  it("requires canonical exact Base64 and hashes real bytes", async () => {
    const zero = "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=";
    expect(experienceBase64(zero, 32)).toEqual(new Uint8Array(32));
    for (const value of [3, "", "!".repeat(44), btoa("x".repeat(31)), zero.slice(0, 42) + "B=", btoa("x".repeat(33))]) expect(() => experienceBase64(value, 32)).toThrow();
    expect(await experienceSha256(new TextEncoder().encode("abc").buffer)).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  });
  it("matches genuine Python float encoder vectors including signed zero", () => {
    for (const row of vectors.floats) expect(experienceFloat(row.value), row.expected).toBe(row.expected);
    for (const value of [NaN, Infinity, -Infinity]) expect(() => experienceFloat(value)).toThrow();
  });
});
