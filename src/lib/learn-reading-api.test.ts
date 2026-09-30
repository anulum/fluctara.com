// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Reading request vocabulary and network-boundary behaviour.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SkyAspect } from "./cosmic-sky-api";
import { canReadAspect, canReadPlacement, learnReadingApi } from "./learn-reading-api";
import { skyBody } from "../app/cosmos/sky-fixtures";

const contact: SkyAspect = { body1: "sun", body2: "moon", aspect: "conjunction", orb: 1, applying: true, strength: 0.8 };
const fetcher = vi.fn();
beforeEach(() => { vi.stubGlobal("fetch", fetcher); fetcher.mockReset().mockImplementation(() => Promise.resolve(new Response(JSON.stringify({ evidence: "cultural_tradition" })))); });
afterEach(() => vi.unstubAllGlobals());

describe("reading vocabulary", () => {
  it("accepts all ten planets, twelve signs and only integral houses 1–12 or no house", () => {
    for (const body of ["sun", "moon", "mercury", "venus", "mars", "jupiter", "saturn", "uranus", "neptune", "pluto"] as const) {
      expect(canReadPlacement(skyBody({ body, longitude: 0 }))).toBe(true);
    }
    for (const sign of ["aries", "taurus", "gemini", "cancer", "leo", "virgo", "libra", "scorpio", "sagittarius", "capricorn", "aquarius", "pisces"]) {
      for (const house of [null, 1, 12]) expect(canReadPlacement(skyBody({ body: "sun", longitude: 0, sign, house }))).toBe(true);
    }
    for (const house of [0, 13, 1.5, NaN, Infinity]) expect(canReadPlacement(skyBody({ body: "sun", longitude: 0, house }))).toBe(false);
    expect(canReadPlacement(skyBody({ body: "sun", longitude: 0, sign: "unknown" }))).toBe(false);
    for (const body of ["chiron", "north_node"] as const) expect(canReadPlacement(skyBody({ body, longitude: 0 }))).toBe(false);
  });

  it("accepts six aspect kinds and refuses unsupported or same-body contacts", () => {
    for (const aspect of ["conjunction", "opposition", "trine", "square", "sextile", "quincunx"]) expect(canReadAspect({ ...contact, aspect })).toBe(true);
    for (const change of [{ body1: "north_node" }, { body2: "chiron" }, { body2: "sun" }, { aspect: "semi_sextile" }] as const) expect(canReadAspect({ ...contact, ...change })).toBe(false);
  });
});

describe("real shared HTTP client", () => {
  it("omits the observer house, adds a known house, preserves pair order and forwards cancellation", async () => {
    const signal = new AbortController().signal;
    const body = skyBody({ body: "mars", longitude: 120, sign: "leo" });
    await learnReadingApi.placement(body, signal);
    await learnReadingApi.placement({ ...body, house: 12 });
    await learnReadingApi.aspect({ ...contact, body1: "moon", body2: "sun" });
    expect(fetcher.mock.calls.map((call) => call[0])).toEqual([
      "/api/v1/learn/readings/placement?body=mars&sign=leo",
      "/api/v1/learn/readings/placement?body=mars&sign=leo&house=12",
      "/api/v1/learn/readings/aspect?body1=moon&body2=sun&aspect=conjunction",
    ]);
    expect(fetcher.mock.calls[0][1].credentials).toBe("include");
    expect(fetcher.mock.calls[0][1].signal).toBeInstanceOf(AbortSignal);
  });

  it("refuses unsupported requests before they reach the network", async () => {
    await expect(learnReadingApi.placement(skyBody({ body: "chiron", longitude: 0 }))).rejects.toThrow(RangeError);
    await expect(learnReadingApi.aspect({ ...contact, aspect: "semi_sextile" })).rejects.toThrow(RangeError);
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("rejects an unlabelled or scientific reading and propagates a failed HTTP response", async () => {
    fetcher.mockResolvedValueOnce(new Response(JSON.stringify({ evidence: "astronomy" })));
    await expect(learnReadingApi.aspect(contact)).rejects.toThrow("required tradition label");
    fetcher.mockResolvedValueOnce(new Response(JSON.stringify({ detail: "unavailable" }), { status: 503 }));
    await expect(learnReadingApi.aspect(contact)).rejects.toThrow("unavailable");
  });
});
