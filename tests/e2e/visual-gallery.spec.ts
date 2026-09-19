// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Real-browser visual discovery and sale-gate regression

import { readFileSync } from "node:fs";
import { expect, test, type Page, type Route } from "@playwright/test";

const catalogue = JSON.parse(readFileSync("tests/e2e/visual-catalogue.fixture.json", "utf8")) as {
  figures: Array<{ id: string; title: string; sale_state: string }>;
  proposed_figures: Array<{ id: string; title: string }>;
};

const stillSvg = '<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180"><rect width="320" height="180" fill="#123"/></svg>';

async function json(route: Route, value: unknown): Promise<void> {
  await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(value) });
}

async function installCatalogue(page: Page): Promise<string[]> {
  const unsafeCalls: string[] = [];
  await page.addInitScript(() => {
    localStorage.setItem("fluctara_user", JSON.stringify({
      id: "vis10-e2e", email: "vis10@example.test", display_name: "VIS10",
    }));
  });
  await page.route("**/api/v1/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (/\/api\/v1\/(visual\/(configure|sync)|billing\/checkout|.*export)/.test(path)) {
      unsafeCalls.push(path);
      return route.fulfill({ status: 403 });
    }
    if (path === "/api/v1/auth/me") {
      return json(route, { id: "vis10-e2e", email: "vis10@example.test", display_name: "VIS10" });
    }
    if (path === "/api/v1/visual/catalogue") return json(route, catalogue);
    if (path.startsWith("/api/v1/visual/previews/") && path.endsWith(".svg")) {
      const id = path.slice("/api/v1/visual/previews/".length, -".svg".length);
      if (catalogue.figures.some((item) => item.id === id)) {
        return route.fulfill({ status: 200, contentType: "image/svg+xml", body: stillSvg });
      }
      return route.fulfill({ status: 404 });
    }
    return route.fulfill({ status: 404 });
  });
  return unsafeCalls;
}

test("gallery renders only vocabulary figures as inert stills and keeps sale gates", async ({ page }) => {
  const unsafeCalls = await installCatalogue(page);
  await page.goto("/visuals?export_allowed=true");
  await expect(page.getByRole("heading", { name: "Visual gallery" })).toBeVisible();
  await expect(page.getByRole("img", { name: /^Static .* sample$/ })).toHaveCount(catalogue.figures.length);
  await expect(page.getByRole("heading", { name: "Qualified visual output unavailable here" })).toBeVisible();
  for (const figure of catalogue.figures.filter((item) => item.sale_state !== "deliverable")) {
    const card = page.getByRole("listitem").filter({ has: page.getByRole("heading", { name: figure.title, exact: true }) });
    await expect(card).toContainText("not exportable");
  }
  for (const proposal of catalogue.proposed_figures) {
    await expect(page.getByRole("heading", { name: proposal.title, exact: true })).toBeVisible();
    await expect(page.getByRole("img", { name: new RegExp(proposal.title) })).toHaveCount(0);
  }
  expect(unsafeCalls).toEqual([]);
});

test("keyboard filter and search reveal proposals without playback", async ({ page }) => {
  const unsafeCalls = await installCatalogue(page);
  await page.goto("/visuals");
  const search = page.getByRole("searchbox", { name: "Search visual definitions" });
  await search.focus();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: "Signal views" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("status").filter({ hasText: "visual definitions shown" })).toContainText("3 of 12");
  await search.fill("spectrogram");
  await expect(page.getByRole("heading", { name: "Spectrogram" })).toBeVisible();
  await expect(page.getByText("No visual definitions match.", { exact: false })).toHaveCount(0);
  await expect(page.getByRole("img", { name: /Spectrogram/ })).toHaveCount(0);
  expect(unsafeCalls).toEqual([]);
});
