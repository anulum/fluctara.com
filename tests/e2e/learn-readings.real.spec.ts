// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Real browser, authentication, charts and traditional readings.
import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import type { SkySnapshot } from "../../src/lib/cosmic-sky-api";
import type { ChartReading } from "../../src/lib/learn-reading-api";

interface Session {
  token: string;
  csrf: string;
  user: { id: string; email: string; display_name: string };
}

async function openCosmos(page: Page): Promise<void> {
  const session = JSON.parse(readFileSync("output/playwright/learn-real-state.json", "utf8")) as Session;
  await page.context().addCookies([
    { name: "fl_access", value: session.token, domain: "127.0.0.1", path: "/", httpOnly: true, sameSite: "Strict" },
    { name: "fl_csrf", value: session.csrf, domain: "127.0.0.1", path: "/", sameSite: "Strict" },
  ]);
  await page.addInitScript((user) => localStorage.setItem("fluctara_user", JSON.stringify(user)), session.user);
  await page.goto("/cosmos");
  await expect(page.getByRole("heading", { name: "Moment and place" })).toBeVisible();
}

test("sky placement uses the real current snapshot, labels tradition and opens its cited Learn entry", async ({ page }) => {
  const started = Date.now();
  await openCosmos(page);
  await expect(page.getByRole("table", { name: "Positions of the chart bodies" })).toBeVisible();
  await page.getByRole("table", { name: "Positions of the chart bodies" }).getByRole("button", { name: "Sun", exact: true }).click();
  const response = page.waitForResponse((item) => item.url().includes("/learn/readings/placement") && item.status() === 200);
  await page.getByRole("button", { name: "Read Sun placement" }).click();
  const reading = await (await response).json() as ChartReading;
  expect(reading.evidence).toBe("cultural_tradition");
  const article = page.getByRole("article", { name: "Traditional reading" });
  await expect(article.getByRole("heading", { name: reading.title })).toBeVisible();
  for (const paragraph of reading.paragraphs) await expect(article.getByText(paragraph, { exact: true })).toBeVisible();
  await expect(article.getByText("Cultural tradition", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "+1 day", exact: true }).click();
  await expect(article).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Read Sun placement" })).toBeVisible();
  await page.getByRole("button", { name: "Read Sun placement" }).click();
  await page.getByRole("button", { name: "Learn: Sun", exact: true }).click();
  await expect(page).toHaveURL(/view=learn/);
  await expect(page.getByRole("region", { name: "What controlled tests found", exact: true })).toBeVisible();
  await expect(page.getByRole("region", { name: "Sources", exact: true }).getByText(/Carlson/)).toBeVisible();
  test.info().annotations.push({ type: "real-flow-ms", description: String(Date.now() - started) });
});

test("natal placement includes the computed house and an aspect reading comes from the real API", async ({ page }) => {
  await openCosmos(page);
  await page.getByRole("button", { name: "Natal chart", exact: true }).click();
  await page.getByLabel("Birth date and time").fill("1990-05-15T16:30");
  await page.getByLabel("Time zone at birth").selectOption("Europe/Bratislava");
  await page.getByLabel("Latitude", { exact: true }).fill("48.15");
  await page.getByLabel("Longitude (east positive)").fill("17.11");
  const chartResponse = page.waitForResponse((item) => new URL(item.url()).pathname === "/api/v1/cosmic/natal" && item.status() === 200);
  await page.getByRole("button", { name: "Cast chart", exact: true }).click();
  const chart = await (await chartResponse).json() as SkySnapshot;
  const sun = chart.bodies.find((body) => body.body === "sun");
  expect(sun?.house).toBeGreaterThanOrEqual(1);
  await page.getByRole("table", { name: "Positions of the chart bodies" }).getByRole("button", { name: "Sun", exact: true }).click();
  const placementResponse = page.waitForResponse((item) => item.url().includes("/learn/readings/placement") && item.status() === 200);
  await page.getByRole("button", { name: "Read Sun placement" }).click();
  const placement = await placementResponse;
  expect(new URL(placement.url()).searchParams.get("house")).toBe(String(sun?.house));
  await expect(page.getByRole("article", { name: "Traditional reading" }).getByRole("heading")).toContainText(`house ${sun?.house}`);
  // Read a supported contact of the selected body, retaining the actual chart context.
  const aspectResponse = page.waitForResponse((item) => item.url().includes("/learn/readings/aspect") && item.status() === 200);
  await page.getByRole("button", { name: /^Read .* (conjunction|opposition|trine|square|sextile|quincunx) / }).first().click();
  const aspect = await (await aspectResponse).json() as ChartReading;
  await expect(page.getByRole("article", { name: "Traditional reading" }).getByRole("heading", { name: aspect.title })).toBeVisible();
  expect(aspect.evidence).toBe("cultural_tradition");
  expect(page.url()).not.toContain("1990");
});

test("unsupported chart vocabulary does not request or invent a reading", async ({ page }) => {
  const readings: string[] = [];
  page.on("request", (request) => { if (request.url().includes("/learn/readings/")) readings.push(request.url()); });
  await openCosmos(page);
  await page.getByRole("table", { name: "Positions of the chart bodies" }).getByRole("button", { name: "Chiron", exact: true }).click();
  await expect(page.getByText("A placement reading for Chiron is not available in the library.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Read Chiron placement" })).toHaveCount(0);
  expect(readings).toEqual([]);
});
