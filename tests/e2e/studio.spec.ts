// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Browser Studio provenance and explicit playback
import { readFileSync } from "node:fs";
import { expect, test, type Page, type Route } from "@playwright/test";

const schemas = readFileSync("tests/fixtures/studio-generators.json", "utf8");
const wav = readFileSync("tests/fixtures/studio-binaural.wav");
const user = { id: "studio-browser", email: "studio@example.test", display_name: "Studio" };

/** Keep transport fixtures local while exercising the built app and actual native-produced WAV. */
async function prepare(page: Page, render: (route: Route) => Promise<void>) {
  await page.route("https://api.fluctara.com/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/v1/auth/me") return route.fulfill({ json: user });
    if (path === "/api/v1/membership/access") return route.fulfill({ json: {
      schema_version: "membership-access.v1", user_id: user.id, tier: "FREE",
      listening: { tier: "FREE", max_duration_s: 1200, sessions_per_week: 3, offline_allowed: false, valid_until: null }, features: {},
    } });
    if (path === "/api/v1/audio/generators") return route.fulfill({ contentType: "application/json", body: schemas });
    // The page's capacity and retained-result panel reads these; only generator POSTs are renders.
    if (path === "/api/v1/audio/usage") return route.fulfill({ json: {
      scope: "technical-audio-operations.v1", tier: "FREE", limit: 100, remaining: 100, reserved: 0, running: 0,
      completed: 0, window_start: null, resets_at: null,
    } });
    if (path === "/api/v1/audio/operations") return route.fulfill({ json: { operations: [], next_cursor: null } });
    if (path.startsWith("/api/v1/audio/") && route.request().method() === "POST") return render(route);
    return route.fulfill({ status: 404, json: { detail: "Not used by this scenario" } });
  });
  await page.goto("/studio");
  await expect(page.getByRole("button", { name: "Generate", exact: true })).toBeEnabled();
  await page.getByLabel("Duration (s)").fill("0.1");
}

test("keeps the pending result's original generator and requires explicit playback", async ({ page }) => {
  let finish: (() => void) | undefined;
  await prepare(page, async (route) => {
    await new Promise<void>((resolve) => { finish = resolve; });
    await route.fulfill({ contentType: "audio/wav", body: wav });
  });
  await page.getByRole("button", { name: "Generate", exact: true }).click();
  await expect.poll(() => Boolean(finish)).toBe(true);
  await page.getByRole("button", { name: "Noise", exact: true }).click();
  finish!();
  await expect(page.getByRole("heading", { name: "Result: Binaural · revision 1" })).toBeVisible();
  await expect(page.locator("audio")).toHaveJSProperty("paused", true);
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await expect.poll(() => page.locator("audio").evaluate((audio: HTMLAudioElement) => audio.ended || audio.currentTime > 0)).toBe(true);
  await expect(page.getByRole("link", { name: "Download WAV" })).toHaveAttribute("download", /binaural-[a-f0-9]{12}\.wav$/);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test("refuses empty input and recovers from render failure without automatic playback", async ({ page }) => {
  let calls = 0;
  await prepare(page, async (route) => {
    calls += 1;
    if (calls === 1) return route.fulfill({ status: 503, json: { detail: "Render unavailable" } });
    return route.fulfill({ contentType: "audio/wav", body: wav });
  });
  await page.getByLabel("Carrier (Hz)").fill("");
  await page.getByRole("button", { name: "Generate", exact: true }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Carrier is required" })).toBeVisible();
  expect(calls).toBe(0);
  await page.getByLabel("Carrier (Hz)").fill("400");
  await page.getByRole("button", { name: "Generate", exact: true }).click();
  // The server's stated reason is shown instead of a bare status code.
  await expect(page.getByRole("alert").filter({ hasText: "Render unavailable" })).toBeVisible();
  await page.getByRole("button", { name: "Generate", exact: true }).click();
  await expect(page.getByRole("heading", { name: /Result: Binaural/ })).toBeVisible();
  await expect(page.locator("audio")).toHaveJSProperty("paused", true);
  expect(calls).toBe(2);
});

test("plays the native Max float32 output after explicit audition", async ({ page }) => {
  await prepare(page, async (route) => {
    expect(route.request().postDataJSON()).toMatchObject({ sample_rate: 192000, bit_depth: 32 });
    await route.fulfill({ contentType: "audio/wav", body: readFileSync("tests/fixtures/studio-binaural-float32.wav") });
  });
  await page.getByLabel("Quality").selectOption("Max");
  await page.getByRole("button", { name: "Generate", exact: true }).click();
  await expect(page.getByRole("heading", { name: /Result: Binaural/ })).toBeVisible();
  await expect(page.getByText("0.100 s · 192000 Hz · 32-bit · 2 channels", { exact: true })).toBeVisible();
  await expect(page.locator("audio")).toHaveJSProperty("paused", true);
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await expect.poll(() => page.locator("audio").evaluate((audio: HTMLAudioElement) => audio.ended || audio.currentTime > 0)).toBe(true);
});
