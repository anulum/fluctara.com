// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Demo membership and preset operations through the shipped browser client
import { expect, test } from "@playwright/test";
import { build } from "esbuild";
import { readFileSync } from "node:fs";
import type { membershipApi } from "../../src/lib/api-client/membership";
import type { presetsApi } from "../../src/lib/api-client/presets";

declare global {
  interface Window {
    checkoutClient: typeof membershipApi & typeof presetsApi;
  }
}

test.beforeEach(async ({ page, baseURL }) => {
  // C1 supplies an ordinary verified account and an isolated billing store.
  expect(baseURL).toBe("http://localhost:3118");
  const state = JSON.parse(readFileSync("output/playwright/chains-c1-state.json", "utf8"));
  expect(state.app_origin).toBe(baseURL);
  await page.route("**/*", (route) => {
    if (new URL(route.request().url()).origin !== baseURL) return route.abort();
    return route.continue();
  });
  const bundle = await build({
    stdin: {
      contents: `
        import { membershipApi } from "./src/lib/api-client/membership";
        import { presetsApi } from "./src/lib/api-client/presets";
        window.checkoutClient = { ...membershipApi, ...presetsApi };
      `,
      resolveDir: process.cwd(),
    },
    bundle: true,
    write: false,
    platform: "browser",
    define: { "process.env.NEXT_PUBLIC_API_BASE": '""' },
  });
  await page.addInitScript({ content: bundle.outputFiles[0].text });
  const login = await page.request.post("/api/v1/auth/login", {
    data: { email: state.bystander.user.email, password: state.bystander.password },
  });
  expect(login.status()).toBe(200);
  await page.goto("/api/v1/billing/mode");
  expect(await page.evaluate(() => window.checkoutClient.billingMode())).toMatchObject({
    live: false, mode: "demo", provider: "demo",
  });
});

test("demo checkout activates a subscription and cancellation persists", async ({ page }) => {
  await page.goto("/membership");
  await expect(page.getByText("Demo billing", { exact: true })).toBeVisible();
  const [created, completed] = await Promise.all([
    page.waitForResponse("**/api/v1/billing/checkout/session"),
    page.waitForResponse("**/api/v1/billing/checkout/complete/*"),
    page.getByRole("button", { name: /^Upgrade to pro$/i }).click(),
  ]);
  expect(created.status()).toBe(200);
  const checkout = await created.json();
  expect(checkout).toMatchObject({ tier: "PRO", interval: "monthly" });
  expect(checkout.session_id).toBeTruthy();
  expect(completed.url()).toBe(
    new URL("/api/v1/billing/checkout/complete/" + encodeURIComponent(checkout.session_id), page.url()).href,
  );
  expect(completed.status()).toBe(200);
  const active = await completed.json();
  expect(active).toMatchObject({ tier: "PRO", status: "active" });
  expect(active.subscription_id).toBeTruthy();
  await expect(page.getByText(/Paid subscription: PRO · active/i)).toBeVisible();
  const subscription = () => page.evaluate(() => window.checkoutClient.billingSubscription());
  expect(await subscription()).toMatchObject({ ...active });
  const [cancellation] = await Promise.all([
    page.waitForResponse("**/api/v1/billing/subscription/cancel"),
    page.getByRole("button", { name: "Cancel subscription" }).click(),
  ]);
  expect(cancellation.status()).toBe(200);
  expect(await cancellation.json()).toEqual({ ok: true });
  await expect(page.getByText(/Paid subscription: PRO · canceled/i)).toBeVisible();
  expect(await subscription()).toMatchObject({
    subscription_id: active.subscription_id, tier: "PRO", status: "canceled",
  });
});

test("checkout and preset IDs remain single path segments", async ({ page }) => {
  const checkout = await page.evaluate(() => window.checkoutClient.createCheckout("PRO", "monthly"));
  expect(checkout).toMatchObject({ tier: "PRO", interval: "monthly" });
  expect(checkout.session_id).toBeTruthy();
  // A query suffix is part of the opaque identifier. Dropping it would activate
  // the real pending checkout before the exact ID was ever presented.
  await expect(page.evaluate(
    (id) => window.checkoutClient.completeCheckout(id), checkout.session_id + "?other#fragment",
  )).rejects.toThrow(/Invalid or already-completed checkout session/);
  const id = "missing ?query=1#part/%";
  for (const [method, path] of [
    ["completeCheckout", "/api/v1/billing/checkout/complete/"],
    ["deletePreset", "/api/v1/presets/"],
  ] as const) {
    const response = page.waitForResponse((r) => new URL(r.url()).pathname.startsWith(path));
    await expect(page.evaluate(
      ([operation, key]) => window.checkoutClient[operation](key),
      [method, id] as const,
    )).rejects.toThrow();
    const reply = await response;
    expect(reply.status()).toBe(404);
    expect.soft(reply.url()).toBe(new URL(path + encodeURIComponent(id), page.url()).href);
  }
  const saved = await page.evaluate(() => window.checkoutClient.createPreset({
    name: "Demo checkout", beat_frequency: 8, carrier_frequency: 220, duration_min: 5,
  }));
  expect(saved.preset_id).toBeTruthy();
  const listed = () => page.evaluate(() =>
    window.checkoutClient.listPresets().then(({ presets }) => presets.map((p) => p.preset_id)),
  );
  await expect(page.evaluate(
    (key) => window.checkoutClient.deletePreset(key), saved.preset_id + "#other",
  )).rejects.toThrow(/Preset not found or is built-in/);
  expect(await listed()).toContain(saved.preset_id);
  expect(await page.evaluate(
    (key) => window.checkoutClient.deletePreset(key), saved.preset_id,
  )).toEqual({ status: "deleted" });
  expect(await listed()).not.toContain(saved.preset_id);
});
