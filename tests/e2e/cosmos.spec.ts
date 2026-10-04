// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Real-browser COSMIC observatory, accessibility, and visual evidence.

import { readFileSync } from "node:fs";
import { expect, test, type Page, type Route } from "@playwright/test";

// A real /api/v1/cosmic/sky response (approximate ephemeris) for 2026-03-21 12:00 UTC at
// Bratislava with Placidus houses.
const skySnapshot: unknown = JSON.parse(readFileSync("tests/e2e/cosmic-sky.fixture.json", "utf8"));
// The same route and place one day later, so a date change visibly changes the geometry.
const skyNextDay: unknown = JSON.parse(
  readFileSync("tests/e2e/cosmic-sky-next-day.fixture.json", "utf8"),
);
// Real responses for a 1990-05-15 16:30 (+02:00) Bratislava Placidus chart and for 90 days of
// lunations from 2026-03-21 12:00 UTC.
const natalChart: unknown = JSON.parse(readFileSync("tests/e2e/cosmic-natal.fixture.json", "utf8"));
const lunations: unknown = JSON.parse(
  readFileSync("tests/e2e/cosmic-lunations.fixture.json", "utf8"),
);
// Real /api/v1/learn responses: the index, every entry summary, and the Leo, Moon and Flower of
// Life entries.
const learnLibrary = JSON.parse(readFileSync("tests/e2e/learn.fixture.json", "utf8")) as {
  index: unknown;
  entries: { entries: Array<{ topic: string; name: string }> };
  [id: string]: unknown;
};

const body = {
  key: "sirius",
  name: "Sirius (Alpha Canis Majoris)",
  type: "star",
  scale: "stellar",
  equatorial: { ra_hours: 6.752, ra_degrees: 101.28, dec_degrees: -16.716 },
  ecliptic_longitude: 104.07,
  ecliptic_latitude: -39.6,
  zodiac_sign: "Cancer",
  degree_in_sign: 14.07,
  distance_ly: 8.6,
  magnitude: -1.46,
  frequency_hz: 50,
  description: "The Dog Star",
  properties: {},
};

const source = {
  schema_id: "fluctara.cosmic-source.v1",
  source_id: "fluctara.extended-catalogue.v1",
  layer: "astronomical_catalogue",
  kind: "catalogue",
  label: "Fluctara extended offline cosmic catalogue",
  version: "1",
  source_uri: "urn:fluctara:cosmic:extended-catalogue:v1",
  licence: "unknown",
  attribution: "Legacy Fluctara/CCW manually compiled catalogue",
  provenance_status: "unverified",
  retrieved_at: null,
  offline_snapshot: true,
  notes: "Upstream citations and uncertainty require reconstruction.",
};

const freshness = {
  generated_at: "2026-07-30T00:00:00Z",
  valid_until: null,
  cache_status: "immutable_snapshot",
  availability: "cached_offline",
  offline_available: true,
  availability_reason: null,
  fallback_used: false,
  fallback_reason: null,
};

const catalogueRecord = {
  schema_id: "fluctara.cosmic-record.v1",
  record_id: "catalogue:sirius:j2000",
  subject_id: "sirius",
  layer: "astronomical_catalogue",
  source_id: source.source_id,
  time: {
    epoch: "J2000.0",
    time_scale: "tt",
    observed_at: null,
    valid_from: null,
    valid_until: null,
  },
  coordinates: [],
  transformations: [],
  astronomical_data: { name: body.name },
  interpretive_data: null,
  freshness,
  provenance_note: "Offline J2000 snapshot; upstream uncertainty remains unresolved.",
};

const unavailableRecord = (layer: string, subject: string, reason: string) => ({
  ...catalogueRecord,
  record_id: `availability:${subject}:unconfigured:v1`,
  subject_id: subject,
  layer,
  source_id: `fluctara.${subject}.unconfigured.v1`,
  astronomical_data: { status: "unavailable" },
  freshness: {
    ...freshness,
    availability: "unavailable",
    offline_available: false,
    availability_reason: reason,
  },
  provenance_note: reason,
});

async function json(route: Route, value: unknown) {
  await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(value) });
}

async function installApiContract(page: Page) {
  await page.addInitScript(() => {
    window.localStorage.setItem(
      "fluctara_user",
      JSON.stringify({ id: "e2e", email: "e2e@fluctara.test", display_name: "E2E" }),
    );
  });
  await page.route("**/api/v1/**", async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === "/api/v1/auth/me") {
      return json(route, { id: "e2e", email: "e2e@fluctara.test", display_name: "E2E" });
    }
    if (url.pathname.endsWith("/statistics")) {
      return json(route, {
        total_bodies: 1,
        by_type: { star: 1 },
        by_scale: { stellar: 1 },
        pulsars: 5,
        frequency_mappings: 1,
        royal_stars: 0,
      });
    }
    if (url.pathname.endsWith("/galactic-position")) {
      return json(route, {
        distance_from_center_ly: 26000,
        galactic_longitude: 0,
        galactic_latitude: 0,
        spiral_arm: "Orion-Cygnus Arm (Orion Spur)",
        local_environment: "Local Bubble",
        velocity_around_center_kms: 220,
        orbital_period_my: 225,
        position_in_supercluster: "Virgo Supercluster / Laniakea",
        movement_toward: "Great Attractor",
      });
    }
    if (url.pathname.endsWith("/metronome")) return json(route, { frequencies: [30.225] });
    if (url.pathname.endsWith("/provenance/sources")) {
      return json(route, { count: 1, sources: [source] });
    }
    if (url.pathname.endsWith("/provenance/records")) {
      const layer = url.searchParams.get("layer");
      if (layer === "space_weather_measurement") {
        return json(route, {
          count: 1,
          records: [
            unavailableRecord(
              layer,
              "space-weather",
              "No licensed and attributable measured provider is configured.",
            ),
          ],
        });
      }
      if (layer === "computed_ephemeris") return json(route, { count: 0, records: [] });
      return json(route, { count: 1, records: [catalogueRecord] });
    }
    if (url.pathname === "/api/v1/cosmic/sky") {
      const nextDay = url.searchParams.get("at")?.startsWith("2026-03-22");
      return json(route, nextDay ? skyNextDay : skySnapshot);
    }
    if (url.pathname === "/api/v1/cosmic/natal") return json(route, natalChart);
    if (url.pathname === "/api/v1/cosmic/lunations") return json(route, lunations);
    if (url.pathname === "/api/v1/learn") return json(route, learnLibrary.index);
    if (url.pathname === "/api/v1/learn/entries") {
      const topic = url.searchParams.get("topic");
      const query = (url.searchParams.get("q") ?? "").toLowerCase();
      return json(route, {
        ...learnLibrary.entries,
        entries: learnLibrary.entries.entries.filter(
          (entry) => (!topic || entry.topic === topic) && entry.name.toLowerCase().includes(query),
        ),
      });
    }
    if (url.pathname.startsWith("/api/v1/learn/entries/")) {
      const [topic, key] = url.pathname.split("/").slice(-2);
      const entry = learnLibrary[`${topic}:${key}`];
      if (entry) return json(route, entry);
    }
    if (url.pathname.endsWith("/catalogue/bodies")) {
      return json(route, { count: 1, bodies: [body], disclaimer: "Experimental" });
    }
    return route.fulfill({ status: 404, contentType: "application/json", body: "{}" });
  });
}

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await installApiContract(page);
});

test("keyboard, layers, URL state, offline fallback, and visual baseline", async ({ page }, testInfo) => {
  await page.goto("/cosmos?view=deep-sky&rotation=30&lat=47.37&lon=8.54");
  await expect(page.getByRole("heading", { name: "COSMIC observatory" })).toBeVisible();
  await expect(page.getByRole("img", { name: /Interactive ecliptic sky wheel/ })).toBeVisible();
  await page.getByRole("button", { name: /Sirius .*14.1 degrees Cancer/ }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: /Sirius .*14.1 degrees Cancer/ })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await page.getByRole("checkbox", { name: /Cultural interpretation/ }).check();
  await expect(page).toHaveURL(/layers=astronomical_catalogue%2Ccultural_interpretation/);
  await expect(page.getByText(/No licensed and attributable measured provider/)).toBeVisible();
  await expect(page.getByRole("heading", { name: "Accessible catalogue table" })).toBeVisible();
  await page.context().setOffline(true);
  await expect(page.getByText(/Offline. The currently loaded J2000 snapshot/)).toBeVisible();
  await page.context().setOffline(false);
  if (testInfo.project.name === "chromium") {
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    const skipLink = page.locator(".skip-link");
    await expect(skipLink).not.toBeFocused();
    expect(
      await skipLink.evaluate((element) => element.getBoundingClientRect().bottom),
    ).toBeLessThanOrEqual(0);
    await expect(page.locator("main")).toHaveScreenshot("cosmic-observatory.png", {
      animations: "disabled",
      maxDiffPixelRatio: 0.01,
    });
    await page.getByRole("button", { name: "Switch to light theme" }).click();
    await expect(page.getByRole("link", { name: "Open the private Experimental Lab" })).toHaveCSS(
      "color",
      "rgb(0, 108, 123)",
    );
    await expect(page.locator("main")).toHaveScreenshot("cosmic-observatory-light.png", {
      animations: "disabled",
      maxDiffPixelRatio: 0.01,
    });
  }
});

test.describe("sky view", () => {
  test.use({ timezoneId: "UTC" });

  test("chart wheel, houses, positions and provenance, with a visual baseline", async ({ page }, testInfo) => {
    await page.clock.setFixedTime(new Date("2026-03-21T12:00:00Z"));
    await page.goto("/cosmos");
    await expect(page.getByRole("button", { name: "Sky", exact: true })).toHaveAttribute(
      "aria-current",
      "page",
    );
    await page.getByRole("checkbox", { name: "Cast for a place" }).check();
    await page.getByLabel("Latitude").fill("48.1486");
    await page.getByLabel("Longitude (east positive)").fill("17.1077");
    await expect(page.getByRole("img", { name: /Sky at 2026-03-21 12:00 UTC/ })).toBeVisible();
    await expect(page.getByText("ASC", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: /^Moon, 3°16′ Taurus/ }).focus();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("heading", { name: "Aspects of the selected body" })).toBeVisible();
    await expect(page.getByText(/Approximate ephemeris/)).toBeVisible();
    await expect(page.getByRole("heading", { name: "Positions" })).toBeVisible();
    const readings = page.getByRole("region", { name: "Chart aspects and readings" });
    await expect(readings.getByRole("button", { name: "Read Moon placement" })).toBeVisible();
    await expect(readings.getByRole("button", { name: "Read Moon square Pluto" })).toBeVisible();
    await expect(readings.getByRole("button", { name: "Read Moon sextile Mercury" })).toBeVisible();
    await expect(readings.getByText(/Readings report cultural tradition, not measured effects/)).toBeVisible();
    if (testInfo.project.name === "chromium") {
      await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
      const skipLink = page.locator(".skip-link");
      await expect(skipLink).not.toBeFocused();
      await expect
        .poll(() => skipLink.evaluate((element) => element.getBoundingClientRect().bottom))
        .toBeLessThanOrEqual(0);
      await expect(page.locator("main")).toHaveScreenshot("cosmic-sky.png", {
        animations: "disabled",
        maxDiffPixelRatio: 0.01,
      });
    }
    await expect(page.getByText("Current: 2026-03-21 12:00 UTC")).toBeVisible();
    await page.getByRole("button", { name: "+1 day" }).click();
    await expect(page.getByRole("img", { name: /Sky at 2026-03-22 12:00 UTC/ })).toBeVisible();
    await expect(page.getByText("Current: 2026-03-22 12:00 UTC")).toBeVisible();
    await expect(page.getByRole("button", { name: /^Moon, 17°45′ Taurus/ }).first()).toBeVisible();
    await expect(page.getByRole("button", { name: /^Moon, 3°16′ Taurus/ })).toHaveCount(0);
  });
});

test.describe("natal and moon views", () => {
  test.use({ timezoneId: "UTC" });

  test("natal chart from local birth time, with a visual baseline", async ({ page }, testInfo) => {
    await page.clock.setFixedTime(new Date("2026-03-21T12:00:00Z"));
    await page.goto("/cosmos?view=natal");
    await page.getByLabel("Time zone at birth").selectOption("Europe/Bratislava");
    await page.getByLabel("Birth date and time").fill("1990-05-15T16:30");
    await page.getByLabel("Latitude").fill("48.1486");
    await page.getByLabel("Longitude (east positive)").fill("17.1077");
    await expect(page.getByText("Read as 1990-05-15T16:30:00+02:00")).toBeVisible();
    await page.getByRole("button", { name: "Cast chart" }).click();
    await expect(
      page.getByRole("img", { name: "Natal chart for Tue, 15 May 1990, 16:30 (Europe/Bratislava)" }),
    ).toBeVisible();
    await expect(page.getByRole("heading", { name: "Arabic Parts" })).toBeVisible();
    const readings = page.getByRole("region", { name: "Chart aspects and readings" });
    await expect(readings.getByRole("button", { name: "Read Sun trine Moon" })).toBeVisible();
    await expect(readings.getByText(/Readings report cultural tradition, not measured effects/)).toBeVisible();
    await expect(page.getByRole("listitem").filter({ hasText: /^Sirius with Chiron/ })).toBeVisible();
    await expect(page.getByRole("listitem").filter({ hasText: /^Vega with Neptune/ })).toBeVisible();
    if (testInfo.project.name === "chromium") {
      await expect(page.locator("main")).toHaveScreenshot("cosmic-natal.png", {
        animations: "disabled",
        maxDiffPixelRatio: 0.01,
      });
    }
  });

  test("moon phase and lunation calendar, with a visual baseline", async ({ page }, testInfo) => {
    await page.clock.setFixedTime(new Date("2026-03-21T12:00:00Z"));
    await page.goto("/cosmos?view=moon");
    await expect(page.getByRole("heading", { name: "April 2026" })).toBeVisible();
    await expect(page.getByText("Waxing crescent")).toBeVisible();
    if (testInfo.project.name === "chromium") {
      await expect(page.locator("main")).toHaveScreenshot("cosmic-moon.png", {
        animations: "disabled",
        maxDiffPixelRatio: 0.01,
      });
    }
  });
});

test.describe("learn view", () => {
  test.use({ timezoneId: "UTC" });

  test("library overview, an entry with evidence labels, and links from the sky", async ({ page }, testInfo) => {
    await page.clock.setFixedTime(new Date("2026-03-21T12:00:00Z"));
    await page.goto("/cosmos?view=learn");
    await expect(page.getByRole("heading", { name: "How to read the labels" })).toBeVisible();
    await expect(page.getByText(/Not written yet: North Node, Chiron, Semi-sextile/)).toBeVisible();
    await page.getByLabel("Search the library").fill("flower");
    await page.getByRole("list", { name: "Entries" }).getByRole("button", { name: "Flower of Life" }).click();
    await expect(page).toHaveURL(/view=learn&entry=sacred_geometry%3Aflower_of_life/);
    await expect(page.getByRole("heading", { name: "Flower of Life" })).toBeVisible();
    await expect(page.getByRole("heading", { name: /What the figure contains/ })).toBeVisible();
    if (testInfo.project.name === "chromium") {
      await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
      await expect(page.locator("main")).toHaveScreenshot("cosmic-learn.png", {
        animations: "disabled",
        maxDiffPixelRatio: 0.01,
      });
    }
    await page.getByRole("button", { name: "Sky", exact: true }).click();
    await page.getByRole("button", { name: /^Moon, 3°16′ Taurus/ }).click();
    await page.getByRole("navigation", { name: "Learn about Moon" }).getByRole("button", { name: "Moon" }).click();
    await expect(page).toHaveURL(/view=learn&entry=planet%3Amoon/);
    await expect(page.getByRole("heading", { name: "Moon", exact: true })).toBeVisible();
    await expect(page.getByText("Changes from the ported compilation (2)")).toBeVisible();
  });
});

test("small-screen and landscape layouts have no horizontal page overflow", async ({ page }, testInfo) => {
  await page.goto("/cosmos");
  await expect(page.getByRole("heading", { name: "COSMIC observatory" })).toBeVisible();
  await expect(page.getByRole("img", { name: /Sky at 2026-03-21 12:00 UTC/ })).toBeVisible();
  let overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(1);
  await page.evaluate(() => {
    document.documentElement.style.fontSize = "125%";
  });
  overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(1);
  if (testInfo.project.name === "mobile-chromium") {
    await page.setViewportSize({ width: 844, height: 390 });
    overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(1);
  }
});

test("no-JavaScript response explains the API fallback", async ({ browser, baseURL }) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto(`${baseURL}/cosmos`);
  await expect(page.getByText(/interactive COSMIC sky wheel requires JavaScript/)).toBeVisible();
  await context.close();
});
