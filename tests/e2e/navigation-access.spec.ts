// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Browser navigation under membership transport failure

import { expect, test } from "@playwright/test";

/** Fault injection verifies navigation recovery, not payment-provider qualification. */
test("membership outage preserves grouped navigation and purchased library access", async ({ page }) => {
  const requests: string[] = [];
  await page.route("**/api/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    requests.push(path);
    if (path === "/api/v1/auth/me") {
      await route.fulfill({ json: { id: "navigation-user", email: "navigation@example.test", display_name: "Listener" } });
    } else if (path === "/api/v1/membership/capabilities") {
      await route.fulfill({ status: 503, json: { detail: "Membership temporarily unavailable" } });
    } else {
      await route.abort();
    }
  });
  await page.goto("/discover");
  await expect(page.getByRole("link", { name: "Your membership", exact: true })).toHaveText("Membership");
  const retry = page.getByRole("button", { name: "Retry membership", exact: true });
  await expect(retry).toBeVisible();
  await retry.click();
  await expect.poll(() => requests.filter((path) => path === "/api/v1/membership/capabilities").length).toBeGreaterThanOrEqual(2);
  const nav = page.getByRole("navigation", { name: "Primary" });
  for (const summary of await nav.locator("summary").all()) {
    if (await summary.locator("..").getAttribute("open") === null) await summary.click();
  }
  await expect(nav.getByRole("link")).toHaveCount(37);
  await expect(nav.getByRole("link", { name: "Listen together", exact: true })).toHaveAttribute("href", "/session/together");
  await expect(nav.getByRole("link", { name: "Sleep journal", exact: true })).toHaveAttribute("href", "/sleep");
  await expect(nav.getByRole("link", { name: /Neuron model/ })).toHaveAttribute("href", "/neuron-model");
  await expect(page.getByText("Unavailable", { exact: true })).toHaveCount(12);
  await expect(page.getByRole("link", { name: /AI coach/ })).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await nav.locator('a[href="/library"]').click();
  await expect(page).toHaveURL(/\/library\/?$/);
  await expect(page.getByRole("main")).toBeVisible();
});

/** A cached account is not sufficient to fetch or display membership rights. */
test("an expired session clears cached identity before membership discovery", async ({ page }) => {
  const membershipRequests: string[] = [];
  await page.addInitScript(() => {
    localStorage.setItem("fluctara_user", JSON.stringify({ id: "expired-user", email: "expired@example.test", display_name: "Expired" }));
  });
  await page.route("**/api/**", async (route) => {
    if (route.request().url().includes("/membership/")) membershipRequests.push(route.request().url());
    await route.fulfill({ status: 401, json: { detail: "Not authenticated" } });
  });
  await page.goto("/discover");
  await expect(page).toHaveURL(/\/login\/?$/);
  expect(membershipRequests).toEqual([]);
  await expect(page.getByRole("link", { name: "Your membership", exact: true })).toHaveCount(0);
});
