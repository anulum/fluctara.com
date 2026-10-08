// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Actual account-owned signal observation browser fixture
import { readFileSync } from "node:fs";
import { setTimeout as delay } from "node:timers/promises";
import { resolve } from "node:path";
import { writeFile } from "node:fs/promises";
import { test as base, type Page } from "@playwright/test";

interface RuntimeState {
  password: string;
  accounts: Record<string, { id: string; email: string }>;
}

/** Keep app assets on their real origin and forward API calls to the owned backend. */
export const test = base.extend({
  page: async ({ page }, providePage, testInfo) => {
    // Keep the actual loopback technical-read budget, matching the existing Studio export qualification.
    await delay(31000);
    const diagnostics: Array<{ path: string; method?: string; status?: number; failure?: string }> = [];
    page.on("response", response => diagnostics.push({
      path: new URL(response.url()).pathname,
      method: response.request().method(), status: response.status(),
    }));
    page.on("requestfailed", request => diagnostics.push({
      path: new URL(request.url()).pathname, method: request.method(),
      failure: request.failure()?.errorText,
    }));
    await page.context().route("**/api/**", async route => {
      const url = new URL(route.request().url());
      const response = await route.fetch({ url: `http://127.0.0.1:8767${url.pathname}${url.search}` });
      await route.fulfill({ response });
    });
    try { await providePage(page); }
    finally {
      await page.context().unrouteAll({ behavior: "wait" });
      const path = testInfo.outputPath("request-paths.json");
      await writeFile(path, JSON.stringify({ page: new URL(page.url()).pathname, diagnostics }, null, 2));
      await testInfo.attach("request-paths", { path, contentType: "application/json" });
    }
  },
});
export { expect } from "@playwright/test";

/** Sign in through the real application using an exclusively owned runtime account. */
export async function openAudioStudio(page: Page, account: string): Promise<void> {
  const path = resolve(process.env.FLUCTARA_VISUAL_E2E_STATE ?? "output/signal-visual-real-state.json");
  const state = JSON.parse(readFileSync(path, "utf8")) as RuntimeState;
  await page.goto("/login");
  await page.getByPlaceholder("Email", { exact: true }).fill(state.accounts[account].email);
  await page.getByPlaceholder("Password (min 8 characters)", { exact: true }).fill(state.password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.waitForURL("**/session", { waitUntil: "commit", timeout: 15_000 });
  await page.goto("/studio");
}
