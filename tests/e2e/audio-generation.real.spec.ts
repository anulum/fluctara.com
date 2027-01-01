// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2027 Miroslav Šotek. All rights reserved.
// © Code 2020–2027 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — AudioGeneration real reload and idempotent native dispatch tests
import { createHash } from "node:crypto";
import { test, expect, openAudioStudio } from "./audio-runtime";
import { forwardToBackend } from "../forward-to-backend";

test("AudioGeneration reuses native result after response loss and real reload", async ({ page }) => {
  await openAudioStudio(page, "generation");
  const receipts: Array<{ intent: string | undefined; operation: string; hash: string }> = [];
  await page.route("**/api/v1/audio/binaural", async (route) => {
    const response = await forwardToBackend(route);
    expect(response.status()).toBe(200);
    receipts.push({ intent: route.request().headers()["idempotency-key"],
      operation: response.headers()["x-fluctara-operation-id"],
      hash: createHash("sha256").update(await response.body()).digest("hex") });
    if (receipts.length === 1) await route.abort("failed");
    else await route.fulfill({ response });
  });
  const panel = page.getByRole("region", { name: "Render capacity and results" });
  await page.getByLabel("Duration (s)", { exact: true }).fill("0.1");
  await page.getByRole("button", { name: "Generate", exact: true }).click();
  await expect(page.getByRole("main").getByRole("alert")).toBeVisible();
  await expect(panel.getByRole("status")).toContainText("99 of 100");
  const saved = await page.evaluate(() => sessionStorage.getItem("fluctara_audio_intents_v1"));
  expect(saved).not.toBeNull();
  await page.reload();
  expect(await page.evaluate(() => sessionStorage.getItem("fluctara_audio_intents_v1"))).toBe(saved);
  await page.getByLabel("Duration (s)", { exact: true }).fill("0.1");
  await page.getByRole("button", { name: "Generate", exact: true }).click();
  await expect(page.getByRole("link", { name: "Download WAV", exact: true })).toBeVisible();
  await expect(panel.getByRole("status")).toContainText("99 of 100");
  expect(receipts).toHaveLength(2);
  expect(receipts[1]).toEqual(receipts[0]);
  expect(await page.evaluate(() => sessionStorage.getItem("fluctara_audio_intents_v1"))).toBeNull();
});


test("AudioGeneration retains the original retry across an actual account switch", async ({ page }) => {
  await openAudioStudio(page, "transition-first");
  const receipts: Array<{ intent: string | undefined; owner: string | undefined; operation: string; hash: string }> = [];
  await page.route("**/api/v1/audio/binaural", async route => {
    const response = await forwardToBackend(route);
    expect(response.status()).toBe(200);
    receipts.push({ intent: route.request().headers()["idempotency-key"],
      owner: route.request().headers()["x-fluctara-account-id"],
      operation: response.headers()["x-fluctara-operation-id"],
      hash: createHash("sha256").update(await response.body()).digest("hex") });
    if (receipts.length === 1) await route.abort("failed");
    else await route.fulfill({ response });
  });
  const panel = page.getByRole("region", { name: "Render capacity and results" });
  await page.getByLabel("Duration (s)", { exact: true }).fill("0.1");
  await page.getByRole("button", { name: "Generate", exact: true }).click();
  await expect(page.getByRole("main").getByRole("alert")).toBeVisible();
  await expect(panel.getByRole("status")).toContainText("99 of 100");
  const saved = await page.evaluate(() => sessionStorage.getItem("fluctara_audio_intents_v1"));
  expect(saved).not.toBeNull();
  await page.getByRole("button", { name: "Sign out", exact: true }).click();
  await page.waitForURL("**/login");
  await openAudioStudio(page, "transition-second");
  await expect(panel.getByRole("status")).toContainText("100 of 100");
  await page.getByLabel("Duration (s)", { exact: true }).fill("0.1");
  await page.getByRole("button", { name: "Generate", exact: true }).click();
  await expect(page.getByRole("link", { name: "Download WAV", exact: true })).toBeVisible();
  await expect(panel.getByRole("status")).toContainText("99 of 100");
  expect(receipts).toHaveLength(2);
  expect(receipts[1].intent).not.toBe(receipts[0].intent);
  expect(receipts[1].owner).not.toBe(receipts[0].owner);
  expect(receipts[1].operation).not.toBe(receipts[0].operation);
  expect(await page.evaluate(() => sessionStorage.getItem("fluctara_audio_intents_v1"))).toBe(saved);
  await page.getByRole("button", { name: "Sign out", exact: true }).click();
  await page.waitForURL("**/login");
  await openAudioStudio(page, "transition-first");
  await page.getByLabel("Duration (s)", { exact: true }).fill("0.1");
  await page.getByRole("button", { name: "Generate", exact: true }).click();
  await expect(page.getByRole("link", { name: "Download WAV", exact: true })).toBeVisible();
  await expect(panel.getByRole("status")).toContainText("99 of 100");
  expect(receipts).toHaveLength(3);
  expect(receipts[2]).toEqual(receipts[0]);
  expect(await page.evaluate(() => sessionStorage.getItem("fluctara_audio_intents_v1"))).toBeNull();
});
