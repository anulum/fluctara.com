// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Real audio browser fixture and authenticated entry point
import { readFileSync } from "node:fs";
import { writeFile } from "node:fs/promises";
import { setTimeout as delay } from "node:timers/promises";
import { test as base, type Page } from "@playwright/test";
import { forwardToBackend } from "../forward-to-backend";

interface RuntimeState {
  password: string;
  accounts: Record<string, { id: string; email: string }>;
}

/** Forward logical first-party hosts to the owned real servers, without fabricated responses. */
export const test = base.extend({
  page: async ({ page }, providePage, testInfo) => {
    // Every fixture shares the same loopback IP's unchanged 30-audio-request/minute budget.
    await delay(31_000);
    let closing = false;
    const requests: Array<{ path: string; status: number; retryAfter?: string }> = [];
    await page.context().route("**/*", async (route) => {
      const url = new URL(route.request().url());
      // The same rule the production host applies: the app serves the pages, and /api and /ws
      // on that same host reach the backend process behind it.
      const backendPath = url.pathname.startsWith("/api/") || url.pathname.startsWith("/ws/");
      const port =
        url.hostname === "app.fluctara.com"
          ? backendPath
            ? 8767
            : 3101
          : url.hostname === "api.fluctara.com"
            ? 8767
            : null;
      if (port === null) { await route.abort(); return; }
      const response = await forwardToBackend(route, `http://127.0.0.1:${port}`);
      if (url.pathname.startsWith("/api/v1/audio/")) requests.push({
        path: url.pathname, status: response.status(), retryAfter: response.headers()["retry-after"],
      });
      try { await route.fulfill({ response }); }
      catch (failure) {
        if (!closing && route.request().failure()?.errorText !== "net::ERR_ABORTED") throw failure;
      }
    });
    try { await providePage(page); }
    finally {
      closing = true;
      await page.close();
      await page.context().unrouteAll({ behavior: "wait" });
      const path = testInfo.outputPath("audio-http.json");
      await writeFile(path, JSON.stringify(requests));
      await testInfo.attach("audio-http", { path, contentType: "application/json" });
    }
  },
});
export { expect } from "@playwright/test";

/** Log in through the actual UI using one disposable fixture account. */
export async function openAudioStudio(page: Page, account: string): Promise<void> {
  const state = JSON.parse(readFileSync("output/audio-real-state.json", "utf8")) as RuntimeState;
  await page.goto("/login");
  await page.getByPlaceholder("Email", { exact: true }).fill(state.accounts[account].email);
  await page.getByPlaceholder("Password (min 8 characters)", { exact: true }).fill(state.password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.waitForURL("**/session");
  await page.goto("/studio");
}
