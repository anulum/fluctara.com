// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Durable render queue in the compiled application
//
// The test server holds its real exclusive render guard while a control file
// exists, so an admitted render genuinely stays queued in the native API. The
// browser then leaves, reloads and resubmits; releasing the guard lets the
// server's own dispatcher render exactly once.
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { setTimeout as delay } from "node:timers/promises";
import { test, expect, openAudioStudio } from "./audio-runtime";

interface QueueState {
  queue_hold: { control: string; held: string };
}

test("a queued render survives reload and completes once without another unit", async ({ page }) => {
  // The shared 30-request/minute audio budget can throttle the final download; the
  // client waits out Retry-After, so allow for one throttled interval.
  test.setTimeout(180_000);
  const state = JSON.parse(readFileSync("output/audio-real-state.json", "utf8")) as QueueState;
  const submissions: Array<{ intent: string | undefined; status: number; operation: string | undefined }> = [];
  page.on("response", (response) => {
    if (response.url().endsWith("/api/v1/audio/binaural") && response.request().method() === "POST") {
      submissions.push({
        intent: response.request().headers()["idempotency-key"],
        status: response.status(),
        operation: response.headers()["x-fluctara-operation-id"],
      });
    }
  });
  // Start with a whole request window unused by the previous scenario; this journey needs ~22
  // audio requests and must not be throttled by traffic that is not its own.
  await delay(30_000);
  writeFileSync(state.queue_hold.control, "hold");
  try {
    for (let attempt = 0; !existsSync(state.queue_hold.held); attempt += 1) {
      expect(attempt, "test server did not take the render guard").toBeLessThan(200);
      await delay(50);
    }
    await openAudioStudio(page, "queue");
    const panel = page.getByRole("region", { name: "Render capacity and results" });
    await expect(panel.getByRole("status")).toContainText("100 of 100");
    await page.getByLabel("Duration (s)", { exact: true }).fill("0.1");
    await page.getByRole("button", { name: "Generate", exact: true }).click();
    await expect(page.getByText(/Queued · next to render/)).toBeVisible();
    await panel.getByRole("button", { name: "Refresh", exact: true }).click();
    await panel.getByText("Retained renders", { exact: true }).click();
    await expect(panel.getByText(/Queued · next/)).toBeVisible();
    await expect(panel.getByRole("button", { name: "Recover interrupted render", exact: true })).toHaveCount(0);
    await expect(panel.getByRole("status")).toContainText("99 of 100");

    await page.reload();
    await page.getByLabel("Duration (s)", { exact: true }).fill("0.1");
    await page.getByRole("button", { name: "Generate", exact: true }).click();
    await expect(page.getByText(/Queued · next to render/)).toBeVisible();
    rmSync(state.queue_hold.control);
    await expect(page.getByRole("link", { name: "Download WAV", exact: true })).toBeVisible({ timeout: 120_000 });
  } finally {
    rmSync(state.queue_hold.control, { force: true });
  }
  expect(submissions.map((row) => row.status)).toEqual([202, 202]);
  expect(submissions[1].intent).toBe(submissions[0].intent);
  expect(submissions[1].operation).toBe(submissions[0].operation);
  const panel = page.getByRole("region", { name: "Render capacity and results" });
  await panel.getByRole("button", { name: "Refresh", exact: true }).click();
  await expect(panel.getByRole("status")).toContainText("99 of 100");
  await panel.getByText("Retained renders", { exact: true }).click();
  await expect(panel.getByRole("button", { name: "Download result", exact: true })).toHaveCount(1);
  expect(await page.evaluate(() => sessionStorage.getItem("fluctara_audio_intents_v1"))).toBeNull();
});
