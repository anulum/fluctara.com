// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — AudioResources compiled capacity and unavailable-service behaviour
import { readFileSync } from "node:fs";
import { test, expect, openAudioStudio } from "./audio-runtime";

test("AudioResources preserves result access while allowance transport is unavailable", async ({ page }) => {
  await openAudioStudio(page, "panel");
  const panel = page.getByRole("region", { name: "Render capacity and results" });
  await expect(panel.getByRole("status")).toContainText("100 of 100");
  await page.getByLabel("Duration (s)", { exact: true }).fill("0.1");
  await page.getByRole("button", { name: "Generate", exact: true }).click();
  await expect(page.getByRole("link", { name: "Download WAV", exact: true })).toBeVisible();
  await panel.getByText("Retained renders", { exact: true }).click();
  await expect(panel.getByRole("button", { name: "Download result", exact: true })).toHaveCount(1);
  await page.route("**/api/v1/audio/usage", (route) => route.abort("failed"));
  await panel.getByRole("button", { name: "Refresh", exact: true }).click();
  await expect(panel.getByRole("status")).toContainText("unavailable");
  await expect(panel.getByRole("button", { name: "Download result", exact: true })).toHaveCount(1);
  await page.unroute("**/api/v1/audio/usage");
  const resumed = page.waitForResponse((response) => response.url().endsWith("/api/v1/audio/usage"));
  await panel.getByRole("button", { name: "Refresh", exact: true }).click();
  expect((await resumed).status()).toBe(200);
  await expect(panel.getByRole("status")).toContainText("99 of 100");
});


test("AudioResources resolves an interrupted reservation without generating replacement audio", async ({ page }) => {
  await openAudioStudio(page, "recovery");
  const state = JSON.parse(readFileSync("output/audio-real-state.json", "utf8")) as {
    accounts: Record<string, { id: string }>;
    recovery: { intent: string; body: Record<string, number> };
  };
  // Restore the tab metadata of the fixture's real pre-dispatch reservation.
  await page.evaluate(async ({ owner, intent, body }) => {
    const request = JSON.stringify({ body: Object.fromEntries(Object.entries(body).sort(([a], [b]) => a.localeCompare(b))), endpoint: "binaural" });
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify([owner, request])));
    const fingerprint = Array.from(new Uint8Array(digest), value => value.toString(16).padStart(2, "0")).join("");
    sessionStorage.setItem("fluctara_audio_intents_v1", JSON.stringify({ [fingerprint]: intent }));
  }, { owner: state.accounts.recovery.id, ...state.recovery });
  const submissions: Array<{ intent: string | undefined; status: number }> = [];
  page.on("response", response => {
    if (response.url().endsWith("/api/v1/audio/binaural") && response.request().method() === "POST") {
      submissions.push({ intent: response.request().headers()["idempotency-key"], status: response.status() });
    }
  });
  const panel = page.getByRole("region", { name: "Render capacity and results" });
  await expect(panel.getByText("99 of 100 renders available", { exact: false })).toBeVisible();
  await panel.getByText("Retained renders", { exact: true }).click();
  const completed = page.waitForResponse(response => response.url().endsWith("/reconcile") && response.request().method() === "POST");
  await panel.getByRole("button", { name: "Recover interrupted render", exact: true }).click();
  const response = await completed;
  expect(response.status()).toBe(200);
  expect((await response.json()).status).toBe("released");
  await expect(panel.getByText("100 of 100 renders available", { exact: false })).toBeVisible();
  await expect(panel.getByText("The interrupted render ended without a result. Its reservation has been released.", { exact: true })).toBeVisible();
  await expect(panel.getByRole("button", { name: "Recover interrupted render", exact: true })).toHaveCount(0);
  await page.reload();
  await expect(panel.getByText("100 of 100 renders available", { exact: false })).toBeVisible();
  await panel.getByText("Retained renders", { exact: true }).click();
  await expect(panel.getByText(/Ended without a result/)).toBeVisible();
  await expect(panel.getByRole("button", { name: "Download result", exact: true })).toHaveCount(0);
  expect(submissions).toHaveLength(0);
  await page.getByLabel("Duration (s)", { exact: true }).fill("0.1");
  await page.getByRole("button", { name: "Generate", exact: true }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Generate again to start a new render" })).toBeVisible();
  expect(submissions).toEqual([{ intent: state.recovery.intent, status: 409 }]);
  expect(await page.evaluate(() => sessionStorage.getItem("fluctara_audio_intents_v1"))).toBeNull();
  await expect(panel.getByText("100 of 100 renders available", { exact: false })).toBeVisible();
  await page.getByRole("button", { name: "Generate", exact: true }).click();
  await expect(page.getByRole("link", { name: "Download WAV", exact: true })).toBeVisible();
  expect(submissions).toHaveLength(2);
  expect(submissions[1].status).toBe(200);
  expect(submissions[1].intent).not.toBe(state.recovery.intent);
  await expect(panel.getByText("99 of 100 renders available", { exact: false })).toBeVisible();
  await expect(panel.getByRole("button", { name: "Download result", exact: true })).toHaveCount(1);
});
