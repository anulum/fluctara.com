// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Membership recovery and competing-operation admission in the production export
import { expect, test, type Page, type Route } from "@playwright/test";

async function json(route: Route, body: unknown, status = 200) {
  await route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
}

async function installMembership(page: Page, unavailable = false) {
  const state = { tier: "FREE", subscription: { tier: "FREE", status: "none" } as Record<string, string>, unavailable, checkouts: [] as unknown[], release: () => {} };
  await page.route("https://api.fluctara.com/api/v1/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/v1/auth/me") {
      return json(route, { id: "membership-e2e", email: "membership@fluctara.test", display_name: "Member" });
    }
    if (path === "/api/v1/membership/access") {
      return state.unavailable ? json(route, { detail: "Membership verification unavailable" }, 503)
        : json(route, { schema_version: "membership-access.v1", user_id: "membership-e2e", tier: state.tier,
          listening: { tier: state.tier, max_duration_s: 1200, sessions_per_week: 3, offline_allowed: false, valid_until: null }, features: {} });
    }
    if (path === "/api/v1/membership/tiers") {
      return json(route, { tiers: ["free", "premium", "pro"].map((tier, level) => ({
        tier, level, monthly: [0, 9.99, 19.99][level], yearly: [0, 99.99, 199.99][level], currency: "chf",
        limits: { sessions_per_week: level ? null : 3, max_duration_min: 20, device_integrations: 0, history_days: 7, expert_mode: false },
      })) });
    }
    if (path === "/api/v1/billing/mode") return json(route, { live: true, mode: "live", provider: "polar" });
    if (path === "/api/v1/billing/invoices") return json(route, { invoices: [] });
    if (path === "/api/v1/billing/subscription") {
      return state.unavailable
        ? json(route, { detail: "Membership verification unavailable" }, 503)
        : json(route, state.subscription);
    }
    if (path === "/api/v1/billing/checkout/session") {
      state.checkouts.push(route.request().postDataJSON());
      await new Promise<void>((resolve) => { state.release = resolve; });
      return json(route, { detail: "Payment provider unavailable" }, 503);
    }
    return json(route, { detail: "Not found" }, 404);
  });
  return state;
}

test("membership outage is visible and keyboard retry restores verified state", async ({ page }) => {
  const state = await installMembership(page, true);
  await page.goto("/membership");
  await expect(page.getByRole("main").getByRole("alert")).toContainText("Membership verification unavailable");
  await expect(page.getByText("Membership unavailable", { exact: true })).toBeVisible();
  await expect(page.getByText("Current plan", { exact: true })).toHaveCount(1);
  await expect(page.getByRole("button", { name: "Upgrade to premium" })).toBeDisabled();
  state.unavailable = false;
  await page.getByRole("main").getByRole("button", { name: "Retry", exact: true }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("main").getByRole("alert")).toHaveCount(0);
  await expect(page.getByText("Current plan", { exact: true })).toHaveCount(2);
  await expect(page.getByRole("button", { name: "Upgrade to premium" })).toBeEnabled();
  expect(state.checkouts).toEqual([]);
});

test("one pending purchase disables competing plans and unlocks after failure", async ({ page }) => {
  const state = await installMembership(page);
  await page.goto("/membership");
  const premium = page.getByRole("button", { name: "Upgrade to premium" });
  await expect(premium).toBeEnabled();
  await premium.dblclick();
  await expect.poll(() => state.checkouts.length).toBe(1);
  await expect(page.getByRole("button", { name: "Upgrade to pro" })).toBeDisabled();
  await expect(page.getByRole("button", { name: "yearly" })).toBeDisabled();
  expect(state.checkouts).toEqual([{ tier: "PREMIUM", interval: "monthly" }]);
  state.release();
  await expect(page.getByRole("main").getByRole("alert")).toContainText("Payment provider unavailable");
  await expect(page.getByRole("button", { name: "Upgrade to pro" })).toBeEnabled();
});


test("effective Pro access keeps its independent Premium subscription visible", async ({ page }) => {
  const state = await installMembership(page);
  state.tier = "PRO";
  state.subscription = { tier: "PREMIUM", status: "active", current_period_end: "2099-01-01T00:00:00Z" };
  await page.goto("/membership");
  await expect(page.getByRole("link", { name: "Your membership", exact: true })).toHaveText("PRO");
  await expect(page.locator("main p.uppercase")).toHaveText("pro");
  await expect(page.getByText(/Paid subscription: PREMIUM/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Cancel subscription" })).toBeEnabled();
  await expect(page.getByRole("button", { name: "Upgrade to pro" })).toHaveCount(0);
  expect(state.checkouts).toEqual([]);
});
