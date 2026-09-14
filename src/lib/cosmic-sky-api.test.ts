// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for the COSMIC sky API client.

import { beforeEach, describe, expect, it, vi } from "vitest";

const authenticatedJson = vi.hoisted(() => vi.fn());
vi.mock("./api", () => ({ authenticatedJson }));

import { CHART_BODIES, cosmicSkyApi, skyPath } from "./cosmic-sky-api";

describe("cosmicSkyApi", () => {
  beforeEach(() => {
    authenticatedJson.mockReset();
    authenticatedJson.mockResolvedValue({ ok: true });
  });

  it("lists the twelve chart bodies in backend order", () => {
    expect(CHART_BODIES).toHaveLength(12);
    expect(CHART_BODIES[0]).toBe("sun");
    expect(CHART_BODIES[11]).toBe("chiron");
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

  it("calls every route with the expected method and body", async () => {
    await cosmicSkyApi.sky();
    expect(authenticatedJson).toHaveBeenLastCalledWith("/api/v1/cosmic/sky");
    const natal = {
      moment: "1990-05-15T16:30:00+02:00",
      latitude: 48.15,
      longitude: 17.11,
      house_system: "placidus" as const,
      include_minor: true,
    };
    await cosmicSkyApi.natal(natal);
    expect(authenticatedJson).toHaveBeenLastCalledWith("/api/v1/cosmic/natal", {
      method: "POST",
      body: JSON.stringify(natal),
    });
    await cosmicSkyApi.transits("1990-05-15T16:30:00+02:00", "2026-06-30T12:00:00+00:00");
    expect(authenticatedJson).toHaveBeenLastCalledWith("/api/v1/cosmic/natal/transits", {
      method: "POST",
      body: JSON.stringify({
        natal_moment: "1990-05-15T16:30:00+02:00",
        transit_moment: "2026-06-30T12:00:00+00:00",
        orb_factor: 1,
      }),
    });
    await cosmicSkyApi.lunations("2026-04-01T00:00:00+00:00", 60);
    expect(authenticatedJson).toHaveBeenLastCalledWith(
      "/api/v1/cosmic/lunations?start=2026-04-01T00%3A00%3A00%2B00%3A00&days=60",
    );
  });
});
