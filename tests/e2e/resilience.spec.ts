// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Production-export performance, security, and outage recovery gates.

import { readFileSync } from "node:fs";
import { expect, test, type Page, type Route } from "@playwright/test";
import { HANGING_TEST_MS } from "../../config/test/limits";
import { capabilityProjection } from "./capability-projection";

const policy = JSON.parse(readFileSync("config/web-baseline.json", "utf8"));
const user = { id: "e2e", email: "e2e@fluctara.test", display_name: "E2E" };
const protocol = {
  id: "focus",
  name: "Focus",
  category: "focus",
  difficulty: "beginner",
  total_duration_minutes: 5,
  popularity_score: 100,
  phases: [
    {
      name: "Settle",
      phase_type: "main",
      duration_minutes: 5,
      description: "Settle into the session",
      frequencies: {
        carrier_hz: 200,
        beat_hz: 10,
        modulation_depth: 0.5,
        pan_frequency: 0.1,
        volume: 0.7,
      },
      transition_time_seconds: 10,
    },
  ],
};

async function json(route: Route, value: unknown, status = 200) {
  await route.fulfill({ status, contentType: "application/json", body: JSON.stringify(value) });
}

async function installUser(page: Page) {
  await page.addInitScript((cachedUser) => {
    window.localStorage.setItem("fluctara_user", JSON.stringify(cachedUser));
  }, user);
}

test.describe("production web baseline", () => {
  test("login stays within real-browser budgets without CSP violations", async ({ page }) => {
    await page.addInitScript(() => {
      const state = { cls: 0, violations: [] as string[] };
      Object.assign(window, { __webBaseline: state });
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries() as (PerformanceEntry & { value: number; hadRecentInput: boolean })[]) {
          if (!entry.hadRecentInput) state.cls += entry.value;
        }
      }).observe({ type: "layout-shift", buffered: true });
      document.addEventListener("securitypolicyviolation", (event) => {
        state.violations.push(`${event.violatedDirective}:${event.blockedURI}`);
      });
    });
    await page.route("**/api/v1/**", (route) =>
      json(route, { detail: "No active session" }, 401),
    );
    await page.goto("/login", { waitUntil: "load" });
    await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
    await page.waitForTimeout(250);
    const metrics = await page.evaluate(() => {
      const navigation = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming;
      const resources = performance.getEntriesByType("resource") as PerformanceResourceTiming[];
      const paints = performance.getEntriesByType("paint");
      const fcp = paints.find((entry) => entry.name === "first-contentful-paint")?.startTime ?? Infinity;
      const baseline = (window as typeof window & {
        __webBaseline: { cls: number; violations: string[] };
      }).__webBaseline;
      return {
        transferBytes: navigation.transferSize + resources.reduce((sum, item) => sum + item.transferSize, 0),
        firstContentfulPaintMs: fcp,
        loadMs: navigation.loadEventEnd,
        resourceCount: resources.length,
        cumulativeLayoutShift: baseline.cls,
        violations: baseline.violations,
      };
    });
    expect(metrics.transferBytes).toBeLessThanOrEqual(policy.budgets.browser.transferBytes);
    expect(metrics.firstContentfulPaintMs).toBeLessThanOrEqual(
      policy.budgets.browser.firstContentfulPaintMs,
    );
    expect(metrics.loadMs).toBeLessThanOrEqual(policy.budgets.browser.loadMs);
    expect(metrics.resourceCount).toBeLessThanOrEqual(policy.budgets.browser.resourceCount);
    expect(metrics.cumulativeLayoutShift).toBeLessThanOrEqual(
      policy.budgets.browser.cumulativeLayoutShift,
    );
    expect(metrics.violations).toEqual([]);
  });

  test("security and cache headers match the governed production policy", async ({ page, request }) => {
    const response = await request.get("/login");
    expect(response.status()).toBe(200);
    const headers = response.headers();
    for (const [name, value] of Object.entries(policy.securityHeaders)) {
      if (name === "Content-Security-Policy") {
        const csp = headers["content-security-policy"];
        const scriptSrc = csp.split(";").map((d) => d.trim()).find((d) => d.startsWith("script-src ")) ?? "";
        expect(scriptSrc).toContain("script-src 'self' 'wasm-unsafe-eval'");
        expect(scriptSrc).toContain("'sha256-");
        expect(scriptSrc).not.toContain("'unsafe-inline'");
        expect(csp).toContain("require-trusted-types-for 'script'");
      } else {
        expect(headers[name.toLowerCase()]).toBe(value);
      }
    }
    expect(headers["content-security-policy"]).not.toContain("'unsafe-eval'");
    expect(headers["cache-control"]).toBe(policy.cacheControl.html);

    await page.goto("/login");
    const script = await page.locator('script[src^="/_next/static/"]').first().getAttribute("src");
    expect(script).toBeTruthy();
    const asset = await request.get(script!);
    expect(asset.headers()["cache-control"]).toBe(policy.cacheControl.immutableAssets);
    const worker = await request.get("/sw.js");
    expect(worker.headers()["cache-control"]).toBe(policy.cacheControl.serviceWorker);
    expect(worker.headers()["service-worker-allowed"]).toBe("/");
  });

  test("slow and failed protocol APIs retain a loading state and recover on retry", async ({ page }) => {
    await installUser(page);
    let unavailable = false;
    await page.route("**/api/v1/**", async (route) => {
      const path = new URL(route.request().url()).pathname;
      if (path === "/api/v1/auth/me") return json(route, user);
      if (path === "/api/v1/protocols/templates") {
        if (!unavailable) {
          await new Promise((resolve) => setTimeout(resolve, 700));
          unavailable = true;
          return json(route, { detail: "Protocol service temporarily unavailable" }, 503);
        }
        return json(route, { protocols: [protocol], total: 1 });
      }
      return json(route, { detail: "Not found" }, 404);
    });
    await page.goto("/session");
    await expect(page.getByText("Loading protocols…", { exact: true })).toBeVisible();
    await expect(
      page.getByText("Protocol service temporarily unavailable", { exact: true }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Retry protocols" }).click();
    await expect(page.getByRole("button", { name: /Focus/ })).toBeVisible();
  });

  test("payment-provider outage is explicit and does not imply an upgrade", async ({ page }) => {
    await installUser(page);
    await page.route("**/api/v1/**", async (route) => {
      const path = new URL(route.request().url()).pathname;
      if (path === "/api/v1/auth/me") return json(route, user);
      if (path === "/api/v1/membership/capabilities") {
        return json(route, capabilityProjection(user.id,
          { tier: "FREE", max_duration_s: 1200, sessions_per_week: 3, offline_allowed: false, valid_until: null }));
      }
      if (path === "/api/v1/membership/tiers") {
        return json(route, {
          tiers: [
            {
              tier: "free",
              level: 0,
              monthly: 0,
              yearly: 0,
              currency: "chf",
              limits: { sessions_per_week: 3, max_duration_min: 20, device_integrations: 0, history_days: 7 },
            },
            {
              tier: "premium",
              level: 1,
              monthly: 9.99,
              yearly: 99.99,
              currency: "chf",
              limits: { sessions_per_week: null, max_duration_min: 60, device_integrations: 3, history_days: 90 },
            },
          ],
        });
      }
      if (path === "/api/v1/billing/mode") return json(route, { live: true, mode: "live", provider: "polar" });
      if (path === "/api/v1/billing/subscription") return json(route, { tier: "FREE", status: "none" });
      if (path === "/api/v1/billing/invoices") return json(route, { invoices: [] });
      if (path === "/api/v1/billing/checkout/session") {
        return json(route, { detail: "Payment provider temporarily unavailable" }, 503);
      }
      return json(route, { detail: "Not found" }, 404);
    });
    await page.goto("/membership");
    await page.getByRole("button", { name: "Upgrade to premium" }).click();
    await expect(page.getByText("Payment provider temporarily unavailable")).toBeVisible();
    await expect(page.getByText("free", { exact: true }).first()).toBeVisible();
  });

  test("installed shell serves the offline recovery page", async ({ page, context }) => {
    await installUser(page);
    await page.route("**/api/v1/**", async (route) => {
      const path = new URL(route.request().url()).pathname;
      if (path === "/api/v1/auth/me") return json(route, user);
      if (path === "/api/v1/protocols/templates") return json(route, { protocols: [protocol], total: 1 });
      return json(route, { detail: "Not found" }, 404);
    });
    await page.goto("/session");
    await page.evaluate(() => navigator.serviceWorker.ready);
    const cacheNames = await page.evaluate(() => caches.keys());
    expect(cacheNames.some((name) => name.startsWith(policy.serviceWorker.cachePrefix))).toBe(true);
    try {
      await context.setOffline(true);
      await page.goto("/route-not-in-shell", { waitUntil: "domcontentloaded" });
      await expect(page.getByRole("heading", { name: "Fluctara is offline" })).toBeVisible();
    } finally {
      await context.setOffline(false);
    }
  });

  test("installed application cold-boots offline without the browser HTTP cache", async ({ page, context }) => {
    await installUser(page);
    await page.route("**/api/v1/**", async (route) => {
      const path = new URL(route.request().url()).pathname;
      if (path === "/api/v1/auth/me") return json(route, user);
      if (path === "/api/v1/protocols/templates") return json(route, { protocols: [protocol], total: 1 });
      return json(route, { detail: "Not found" }, 404);
    });
    await page.goto("/session");
    // The files arrive in small groups after the page has loaded; the start page is the last of them.
    await expect.poll(() => page.evaluate(async () => (await caches.match("/"))?.ok), { timeout: HANGING_TEST_MS }).toBe(true);
    const stored = await page.evaluate(async () => {
      const [name] = await caches.keys();
      return (await (await caches.open(name)).keys()).map((request) => new URL(request.url).pathname);
    });
    const listed = await page.evaluate(async () => (await (await fetch("/sw.js")).text()).match(/const PRECACHE_ASSETS = (\[.*?\]);/)?.[1]);
    expect(stored.toSorted()).toEqual((JSON.parse(listed!) as string[]).toSorted());

    const failedBuildRequests: string[] = [];
    page.on("requestfailed", (request) => {
      if (new URL(request.url()).pathname.startsWith("/_next/static/")) {
        failedBuildRequests.push(request.url());
      }
    });
    const devtools = await context.newCDPSession(page);
    await devtools.send("Network.enable");
    await devtools.send("Network.clearBrowserCache");

    try {
      await context.setOffline(true);
      await page.goto("/session", { waitUntil: "domcontentloaded" });
      await expect(page.getByRole("heading", { name: "Compiled session cockpit" })).toBeVisible();
      await expect(page.getByRole("button", { name: /Focus/ })).toBeVisible();
      expect(failedBuildRequests).toEqual([]);
    } finally {
      await context.setOffline(false);
    }
  });
});
