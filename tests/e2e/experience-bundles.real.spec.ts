// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Real portable download, offline workspace and account transition
import { constants } from "node:fs";
import { copyFile, readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { test, expect } from "@playwright/test";

test("takes a native saved experience into a separate workspace, then reopens signed out and offline", async ({ page, context }, testInfo) => {
  let offline = false;
  await context.route("**/api/**", async route => {
    if (offline) { await route.abort("internetdisconnected"); return; }
    const url = new URL(route.request().url());
    const response = await route.fetch({ url: `http://127.0.0.1:8767${url.pathname}${url.search}` });
    await route.fulfill({ response });
  });
  try {
    const state: { password: string; accounts: Record<string, { email: string }> } = JSON.parse(await readFile(resolve(process.env.FLUCTARA_STUDIO_E2E_STATE ?? "output/experience-bundle-real-state.json"), "utf8"));
    await page.goto("/login");
    await page.getByPlaceholder("Email", { exact: true }).fill(state.accounts.resources.email);
    await page.getByPlaceholder("Password (min 8 characters)", { exact: true }).fill(state.password);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await page.waitForURL("**/session");
    await page.goto("/studio");
    await page.getByRole("button", { name: "Saved projects", exact: true }).click();
    await page.getByRole("button", { name: "New project", exact: true }).click();
    const editor = page.getByRole("region", { name: "Project editor" });
    await editor.getByLabel("Project title", { exact: true }).fill("Private real portable experience");
    await editor.getByLabel("Duration (s)", { exact: true }).fill("4");
    await editor.getByRole("button", { name: /Save project|Create project|Save revision/ }).click();
    await expect(editor.getByText("Saved · revision 1", { exact: true })).toBeVisible();
    const exports = editor.getByRole("region", { name: "Audio exports" });
    await exports.getByLabel("Master precision", { exact: true }).selectOption("24");
    await exports.getByRole("button", { name: "Create audio export", exact: true }).click();
    await expect(exports.getByRole("status").filter({ hasText: "Export completed" })).toBeVisible({ timeout: 30000 });
    const privateButton = exports.getByRole("button", { name: "Download private experience", exact: true });
    await expect(privateButton).toBeEnabled();
    const downloaded = page.waitForEvent("download");
    await privateButton.focus(); await page.keyboard.press("Enter");
    const download = await downloaded, path = await download.path();
    expect(path).not.toBeNull(); expect(download.suggestedFilename()).toBe("fluctara-private-experience.zip");
    await copyFile(path!, testInfo.outputPath("native-private-experience.zip"), constants.COPYFILE_EXCL);
    await page.goto("/studio/experience");
    await expect(page).toHaveURL(/\/studio\/experience$/);
    const input = page.getByLabel("Experience ZIP file", { exact: true });
    await expect(input).toBeEnabled();
    await input.setInputFiles(path!);
    await expect(page.getByRole("heading", { name: "Private real portable experience", exact: true })).toBeVisible();
    const audio = page.locator("audio");
    expect(await audio.evaluate(element => element instanceof HTMLAudioElement && element.paused && !element.autoplay)).toBe(true);
    const save = page.getByRole("button", { name: "Verify references and save as a new project", exact: true });
    await expect(save).toBeEnabled(); await save.focus(); await page.keyboard.press("Enter");
    await expect(page.getByRole("status").filter({ hasText: "Saved independent project" })).toBeVisible();
    await page.getByRole("button", { name: "Sign out", exact: true }).click();
    await expect(audio).toHaveCount(0);
    await expect(page).toHaveURL(/\/studio\/experience$/);
    offline = true; await context.setOffline(true);
    try {
      await input.setInputFiles(path!);
      await expect(page.getByRole("heading", { name: "Private real portable experience", exact: true })).toBeVisible();
      await expect(page.getByRole("status").filter({ hasText: "Offline; reference revocation cannot be checked here." })).toBeVisible();
      await expect(save).toBeDisabled();
      expect(await audio.evaluate(element => element instanceof HTMLAudioElement && element.paused)).toBe(true);
      await audio.evaluate(element => { if (!(element instanceof HTMLAudioElement)) throw new Error("Expected the actual original audio element"); return element.play(); });
      await expect.poll(() => audio.evaluate(element => { if (!(element instanceof HTMLAudioElement)) throw new Error("Expected the actual original audio element"); return element.currentTime; })).toBeGreaterThan(0);
      await page.setViewportSize({ width: 320, height: 740 });
      await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      await page.screenshot({ path: testInfo.outputPath("experience-offline-320-200percent.png"), fullPage: true });
      const close = page.getByRole("button", { name: "Close local experience", exact: true });
      await close.focus(); await page.keyboard.press("Enter");
      await expect(audio).toHaveCount(0); await expect(input).toBeFocused();
    } finally { await context.setOffline(false); offline = false; }
  } finally { await context.unrouteAll({ behavior: "wait" }); }
});
