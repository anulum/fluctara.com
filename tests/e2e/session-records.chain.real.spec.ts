// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Late listening replies during an account preflight refresh

import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { HANGING_STEP_MS } from "../../config/test/limits";

const COMPILE = "/api/v1/personalization/constraint-compile/registered";
const READINESS = "/api/v1/context-profile/readiness-inputs";
const FOLLOW_UP = new Set([
  "/api/v1/delivery/receipts",
  "/api/v1/session-history",
  "/api/v1/stream/tokens",
]);

/** Hold only the timing of one complete server response. Its status, headers and body pass through. */
async function holdReply(page: Page, path: string) {
  const received = Promise.withResolvers<number>();
  const released = Promise.withResolvers<void>();
  const sent = Promise.withResolvers<void>();
  await page.route(`**${path}`, async (route) => {
    try {
      const response = await route.fetch({ timeout: HANGING_STEP_MS });
      received.resolve(response.status());
      await released.promise;
      await route.fulfill({ response });
      sent.resolve();
    } catch (error) {
      received.reject(error);
      sent.reject(error);
    }
  }, { times: 1 });
  return {
    status: received.promise,
    release: () => released.resolve(),
    sent: sent.promise,
  };
}

/** Compare retained history identities without exposing any details of a past session. */
async function historyIds(page: Page) {
  const history = await page.request.get("/api/v1/session-history");
  expect(history.status()).toBe(200);
  const body = await history.json() as { items: { history_id: string }[] };
  return body.items.map((entry) => entry.history_id);
}

test("a late compile cannot publish while a real preflight refresh is outstanding", async ({ page }) => {
  const { listener } = JSON.parse(
    readFileSync("output/playwright/chains-c2-state.json", "utf8"),
  ) as { listener: { user: { email: string }, password: string } };

  await page.route("**/*", (route) => {
    const target = new URL(route.request().url());
    if (target.hostname !== "localhost" && target.hostname !== "127.0.0.1") {
      throw new Error(`The listening test tried to reach ${target.origin}`);
    }
    return route.continue();
  });
  await page.goto("/login");
  await page.getByPlaceholder("Email", { exact: true }).fill(listener.user.email);
  await page.getByPlaceholder("Password (min 8 characters)", { exact: true }).fill(listener.password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.waitForURL("**/session");

  const compile = page.getByRole("button", { name: "Compile current setup", exact: true });
  await expect(compile).toBeEnabled();
  const before = await historyIds(page);
  const writes: string[] = [];
  page.on("request", (request) => {
    const { pathname } = new URL(request.url());
    if (request.method() === "POST" && FOLLOW_UP.has(pathname)) writes.push(pathname);
  });
  const original = await holdReply(page, COMPILE);
  const refreshing = await holdReply(page, READINESS);
  try {
    await compile.click();
    expect(await original.status).toBe(200);
    await page.getByRole("button", { name: "Refresh preflight", exact: true }).click();
    expect(await refreshing.status).toBe(200);
    const checking = page.getByText("Checking profile, live context, device, and qualification…");
    await expect(checking).toBeVisible();

    const reply = page.waitForResponse((res) => res.url().endsWith(COMPILE));
    original.release();
    await original.sent;
    await (await reply).finished();
    await expect(checking).toBeVisible();
    refreshing.release();
    await refreshing.sent;
    await expect(compile).toBeEnabled();
    await expect(page.getByText("Setup checks changed. Review the latest results before compiling again.")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Compiled route" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Export this record" })).toHaveCount(0);
    expect(await historyIds(page)).toEqual(before);
    expect(writes).toEqual([]);
  } finally {
    original.release();
    refreshing.release();
  }
});
