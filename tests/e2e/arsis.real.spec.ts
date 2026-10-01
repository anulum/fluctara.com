// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Exported actual catalogue, playback, reporting and private account journeys
import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { arsisMessages } from "../../src/lib/arsis/messages";

interface LocalSession { token: string; csrf: string; user: { id: string; email: string; display_name: string } }
const sessions = () => JSON.parse(readFileSync("output/playwright/arsis-real-state.json", "utf8")) as LocalSession[];
async function install(page: Page, account: number) {
  const session = sessions()[account];
  await page.context().addCookies([
    { name: "fl_access", value: session.token, domain: "127.0.0.1", path: "/", httpOnly: true, sameSite: "Strict" },
    { name: "fl_csrf", value: session.csrf, domain: "127.0.0.1", path: "/", sameSite: "Strict" },
  ]);
}
async function open(page: Page, account = 0, language = "en") {
  await install(page, account);
  await page.addInitScript(({ user, language }) => { localStorage.setItem("fluctara_user", JSON.stringify(user)); localStorage.setItem("fluctara_language", language); }, { user: sessions()[account].user, language });
  await page.goto("/arsis"); await expect(page.getByRole("button", { name: arsisMessages(language).save, exact: true })).toBeEnabled();
}
async function history(page: Page, account: number) {
  const response = await page.request.get(`/api/v1/arsis/user/${sessions()[account].user.id}/stats`);
  expect(response.status()).toBe(200); return response.json();
}

test("restores preferences, plays the declared tone and records only explicitly submitted personal feedback", async ({ page }) => {
  const m = arsisMessages("en"), errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => { if (message.type() === "error" && /Content Security Policy/.test(message.text())) errors.push(message.text()); });
  await open(page); const before = await history(page, 0);
  await page.getByRole("checkbox", { name: m.focus, exact: true }).check();
  await page.getByLabel(m.morning_goal, { exact: true }).selectOption("focus");
  await page.getByRole("button", { name: m.save, exact: true }).click(); await expect(page.getByText(m.saved, { exact: true })).toBeVisible();
  await page.reload(); await expect(page.getByRole("checkbox", { name: m.focus, exact: true })).toBeChecked();
  await expect(page.getByLabel(m.morning_goal, { exact: true })).toHaveValue("focus");
  await page.getByLabel(m.goal, { exact: true }).selectOption("focus"); await page.getByRole("button", { name: m.choose, exact: true }).click();
  const recommendations = page.getByRole("region", { name: m.suggestions, exact: true });
  await recommendations.getByRole("button", { name: m.select, exact: true }).first().click();
  const playback = page.getByRole("region", { name: m.playback, exact: true });
  await playback.getByLabel(m.minutes, { exact: true }).fill("1"); await playback.getByRole("button", { name: m.play, exact: true }).click();
  await expect(playback.getByRole("button", { name: m.pause, exact: true })).toBeEnabled();
  await expect(playback.getByLabel(m.seek, { exact: true })).not.toHaveValue("0");
  await playback.getByRole("button", { name: m.pause, exact: true }).click(); await playback.getByRole("button", { name: m.resume, exact: true }).click();
  await playback.getByRole("button", { name: m.stop, exact: true }).click();
  expect((await history(page, 0)).total_sessions).toBe(before.total_sessions);
  const report = page.getByRole("region", { name: m.report, exact: true });
  await report.getByLabel(m.minutes, { exact: true }).fill("1"); await report.getByRole("button", { name: m.record, exact: true }).click();
  await expect(page.getByText(m.recorded, { exact: true })).toBeVisible();
  await report.getByLabel(m.rating, { exact: true }).selectOption("0"); await report.getByRole("button", { name: m.rate, exact: true }).click();
  await expect(page.getByText(m.rated, { exact: true })).toBeVisible(); const after = await history(page, 0);
  expect(after.total_sessions).toBe(before.total_sessions + 1); expect(after.score_summaries.user_rating.mean).toBe(0); expect(after.score_summaries.session_evs.mean).toBeNull();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: `output/playwright/arsis-${test.info().project.name}.png`, fullPage: true }); expect(errors).toEqual([]);
});

test("Slovak navigation, keyboard settings and a native foreign account transition tear down private playback", async ({ page }) => {
  const sk = arsisMessages("sk"); await open(page, 1, "sk");
  await expect(page.getByRole("heading", { name: sk.title, exact: true })).toBeVisible();
  await page.getByRole("checkbox", { name: sk.sleep, exact: true }).check();
  await page.getByRole("button", { name: sk.save, exact: true }).press("Enter"); await expect(page.getByText(sk.saved, { exact: true })).toBeVisible();
  await page.getByText(sk.catalogue, { exact: true }).click(); const catalogue = page.getByText(sk.catalogue, { exact: true }).locator("..");
  await catalogue.getByRole("button", { name: sk.select, exact: true }).first().click();
  const playback = page.getByRole("region", { name: sk.playback, exact: true });
  await playback.getByLabel(sk.minutes, { exact: true }).fill("1"); await playback.getByRole("button", { name: sk.play, exact: true }).click(); await expect(playback.getByRole("button", { name: sk.pause, exact: true })).toBeEnabled();
  const other = await page.context().newPage(); await other.goto("/arsis");
  try {
    await install(page, 0);
    await other.evaluate(() => localStorage.setItem("fluctara.session-epoch.v1", JSON.stringify({ id: crypto.randomUUID(), session: crypto.randomUUID(), kind: "session" })));
    await expect(page.getByRole("button", { name: sk.save, exact: true })).toBeEnabled();
    await expect(page.getByRole("region", { name: sk.playback, exact: true })).toHaveCount(0);
    await expect(page.getByRole("checkbox", { name: sk.focus, exact: true })).toBeChecked();
    await page.getByRole("navigation", { name: "Primary" }).getByText("Tvorba a objavovanie", { exact: true }).click();
    await page.getByRole("navigation", { name: "Primary" }).getByRole("link", { name: "Štúdio", exact: true }).click();
    await expect(page).toHaveURL(/\/studio\/?$/);
    await page.getByRole("navigation", { name: "Primary" }).getByRole("link", { name: "Návrhy ARSIS", exact: true }).click();
    await expect(page.getByRole("heading", { name: sk.title, exact: true })).toBeVisible();
  } finally { await other.close(); }
});

test("actual read failure and duration refusal remain recoverable without fabricated output", async ({ page }) => {
  const m = arsisMessages("en"); await open(page);
  await page.route("**/api/v1/arsis/status", (route) => route.abort("failed"));
  await page.getByRole("button", { name: m.refresh, exact: true }).click(); await expect(page.getByText(m.failed, { exact: true })).toBeVisible();
  await page.unroute("**/api/v1/arsis/status"); await page.getByRole("button", { name: m.refresh, exact: true }).click();
  await expect(page.getByRole("button", { name: m.save, exact: true })).toBeEnabled();
  await page.getByText(m.catalogue, { exact: true }).click(); await page.getByText(m.catalogue, { exact: true }).locator("..").getByRole("button", { name: m.select, exact: true }).first().click();
  const playback = page.getByRole("region", { name: m.playback, exact: true });
  await playback.getByLabel(m.minutes, { exact: true }).fill("60"); await playback.getByRole("button", { name: m.play, exact: true }).click();
  await expect(playback.getByText(m.playbackFailed, { exact: true })).toBeVisible();
  await expect(playback.getByRole("button", { name: m.pause, exact: true })).toHaveCount(0);
  await playback.getByRole("button", { name: m.stop, exact: true }).click(); await expect(playback.getByLabel(m.minutes, { exact: true })).toBeEnabled();
});
