// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for the COSMIC sky API client.

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { runtimeFetch, startRuntime, stopRuntime } from "../../tests/neuron-model-runtime";
import { CHART_BODIES, cosmicSkyApi, skyPath } from "./cosmic-sky-api";

const requests: { path: string; method: string; body?: BodyInit | null }[] = [];

beforeAll(async () => {
  await startRuntime();
  globalThis.fetch = (input, init) => {
    const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url, location.href);
    requests.push({ path: url.pathname + url.search, method: init?.method ?? "GET", body: init?.body });
    return runtimeFetch(input, init);
  };
}, 120_000);
afterAll(stopRuntime, 120_000);

const birth = {
  moment: "1990-05-15T16:30:00+02:00",
  latitude: 48.15,
  longitude: 17.11,
  house_system: "placidus" as const,
  include_minor: true,
};

describe("cosmicSkyApi", () => {
  it("returns the twelve chart bodies in order without houses when no place is given", async () => {
    const sky = await cosmicSkyApi.sky();
    expect(requests.at(-1)).toMatchObject({ path: "/api/v1/cosmic/sky", method: "GET" });
    expect(CHART_BODIES).toHaveLength(12);
    expect(CHART_BODIES[0]).toBe("sun");
    expect(CHART_BODIES[11]).toBe("chiron");
    expect(sky.bodies.map(({ body }) => body)).toEqual(CHART_BODIES);
    expect(sky.place).toBeNull();
    expect(sky.bodies.every(({ house }) => house === null)).toBe(true);
    expect(sky.moon.illumination).toBeGreaterThanOrEqual(0);
    expect(sky.moon.illumination).toBeLessThanOrEqual(1);
  });

  it("builds sky paths with a place only when both coordinates are present", () => {
    expect(skyPath()).toBe("/api/v1/cosmic/sky");
    expect(skyPath({ latitude: 48.15 })).toBe("/api/v1/cosmic/sky");
    expect(
      skyPath({
        at: "2026-03-21T13:00:00+01:00",
        latitude: 48.15,
        longitude: 17.11,
        houseSystem: "placidus",
        includeMinor: false,
      }),
    ).toBe(
      "/api/v1/cosmic/sky?at=2026-03-21T13%3A00%3A00%2B01%3A00&latitude=48.15&longitude=17.11" +
        "&house_system=placidus&include_minor=false",
    );
    expect(skyPath({ includeMinor: true })).toBe("/api/v1/cosmic/sky");
  });

  it("binds every longitude to the requested instant and excludes minor aspects", async () => {
    const sky = await cosmicSkyApi.sky({
      at: "2026-03-21T13:00:00+01:00", latitude: 48.15, longitude: 17.11,
      houseSystem: "placidus", includeMinor: false,
    });
    expect(Date.parse(sky.moment)).toBe(Date.UTC(2026, 2, 21, 12));
    expect(sky.place?.houses).toHaveLength(12);
    expect(sky.bodies).toHaveLength(12);
    expect(sky.bodies[0]).toMatchObject({ body: "sun", sign: "aries" });
    for (const position of sky.bodies) {
      const record = position.record;
      expect(record?.subject_id).toBe(position.body);
      expect(record?.layer).toBe("computed_ephemeris");
      expect(Date.parse(record?.time.observed_at ?? "")).toBe(Date.parse(sky.moment));
      expect(record?.coordinates[0].frame).toBe("geocentric_apparent_ecliptic_of_date");
      expect(record?.coordinates[0].longitude_degrees).toBe(position.longitude);
    }
    expect(sky.aspects.length).toBeGreaterThan(0);
    for (const { aspect } of sky.aspects) expect(["quincunx", "semisextile"]).not.toContain(aspect);
  });

  it("keeps the birth offset and distinguishes requested from polar house divisions", async () => {
    const chart = await cosmicSkyApi.natal(birth);
    expect(requests.at(-1)).toEqual({
      path: "/api/v1/cosmic/natal", method: "POST", body: JSON.stringify(birth),
    });
    expect(Date.parse(chart.moment)).toBe(Date.UTC(1990, 4, 15, 14, 30));
    expect(chart.place).toMatchObject({ house_system: "placidus", requested_house_system: "placidus" });
    const polar = await cosmicSkyApi.natal({
      ...birth, moment: "1990-12-21T12:00:00+01:00", latitude: -77.85, longitude: 166.67,
    });
    expect(polar.place).toMatchObject({ house_system: "porphyry", requested_house_system: "placidus" });
    expect(polar.place?.houses).toHaveLength(12);
  });

  it("keeps separate position records for both epochs and refuses a zero orb factor", async () => {
    const transit = "2026-06-30T12:00:00+00:00";
    const result = await cosmicSkyApi.transits(birth.moment, transit);
    expect(requests.at(-1)).toEqual({
      path: "/api/v1/cosmic/natal/transits",
      method: "POST",
      body: JSON.stringify({ natal_moment: birth.moment, transit_moment: transit, orb_factor: 1 }),
    });
    expect(Date.parse(result.natal_moment)).toBe(Date.parse(birth.moment));
    expect(Date.parse(result.transit_moment)).toBe(Date.parse(transit));
    expect(result.transits.length).toBeGreaterThan(0);
    for (const [records, moment] of [
      [result.natal_records, result.natal_moment],
      [result.transit_records, result.transit_moment],
    ] as const) {
      expect(records).toHaveLength(12);
      expect(records?.map((record) => record.subject_id)).toEqual(CHART_BODIES);
      for (const record of records ?? []) {
        expect(Date.parse(record.time.observed_at ?? "")).toBe(Date.parse(moment));
      }
    }
    await expect(cosmicSkyApi.transits(birth.moment, transit, 0)).rejects.toMatchObject({ status: 422 });
  });

  it("orders lunar phases inside the requested window and refuses an empty window", async () => {
    const start = "2026-04-01T00:00:00+00:00";
    const calendar = await cosmicSkyApi.lunations(start, 60);
    expect(requests.at(-1)).toMatchObject({
      path: "/api/v1/cosmic/lunations?start=2026-04-01T00%3A00%3A00%2B00%3A00&days=60",
      method: "GET",
    });
    expect(Date.parse(calendar.start)).toBe(Date.parse(start));
    expect(Date.parse(calendar.end)).toBe(Date.parse(start) + 60 * 86_400_000);
    expect(calendar.lunations.slice(0, 3).map(({ kind }) => kind)).toEqual([
      "full_moon", "last_quarter", "new_moon",
    ]);
    let previous = Date.parse(start);
    for (const phase of calendar.lunations) {
      const time = Date.parse(phase.moment);
      expect(time).toBeGreaterThan(previous);
      expect(time).toBeLessThan(Date.parse(calendar.end));
      previous = time;
    }
    await expect(cosmicSkyApi.lunations(start, 0)).rejects.toMatchObject({ status: 422 });
  });
});
