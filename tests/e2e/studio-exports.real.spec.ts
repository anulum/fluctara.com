// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Actual browser saved-revision export and downloaded file fidelity
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { test as base, expect } from "@playwright/test";

/** Keep application assets local and forward only API calls to actual owned authentication/DSP. */
const test = base.extend({
  page: async ({ page }, providePage) => {
    const duplicateKeys: string[] = [];
    page.on("console", message => {
      if (message.text().includes("Encountered two children with the same key")) duplicateKeys.push(message.text());
    });
    // The actual schema/capacity reads share the existing loopback 30/minute budget.
    // Use the existing real-audio fixture's pacing instead of bypassing that policy.
    await delay(31000);
    await page.context().route("**/api/**", async route => {
      const url = new URL(route.request().url());
      const response = await route.fetch({ url: `http://127.0.0.1:8767${url.pathname}${url.search}` });
      await route.fulfill({ response });
    });
    try { await providePage(page); }
    finally { await page.context().unrouteAll({ behavior: "wait" }); }
    expect(duplicateKeys).toEqual([]);
  },
});

for (const kind of ["generator", "timeline"] as const) {
  for (const format of ["wav", "flac", "mp3"] as const) {
    test(`${kind} saved revision exports actual ${format} through authenticated UI`, async ({ page }, testInfo) => {
      const state: { password: string; accounts: Record<string, { email: string }> } = JSON.parse(
        await readFile(resolve(process.env.FLUCTARA_STUDIO_E2E_STATE ?? "output/studio-export-real-state.json"), "utf8")
      );
      await page.goto("/login");
      await page.getByPlaceholder("Email", { exact: true }).fill(state.accounts.resources.email);
      await page.getByPlaceholder("Password (min 8 characters)", { exact: true }).fill(state.password);
      await page.getByRole("button", { name: "Sign in", exact: true }).click();
      await page.waitForURL("**/session");
      await page.goto("/studio");
      await page.getByRole("button", { name: "Saved projects", exact: true }).click();
      await page.getByRole("button", { name: kind === "timeline" ? "New timeline" : "New project", exact: true }).click();
      const editor = page.getByRole("region", { name: kind === "timeline" ? "Timeline editor" : "Project editor" });
      await editor.getByLabel(kind === "timeline" ? "Timeline title" : "Project title", { exact: true }).fill(`Actual ${kind} ${format}`);
      await editor.getByLabel(kind === "timeline" ? "Duration (frames)" : "Duration (s)", { exact: true }).fill(kind === "timeline" ? "8820" : "0.2");
      await editor.getByRole("button", { name: kind === "timeline" ? "Save timeline" : /Save project|Create project|Save revision/, exact: kind === "timeline" }).click();
      await expect(editor.getByText("Saved · revision 1", { exact: true })).toBeVisible();
      const exports = editor.getByRole("region", { name: "Audio exports" });
      await exports.getByLabel("Format", { exact: true }).selectOption(format);
      await exports.getByLabel("Master precision", { exact: true }).selectOption("24");
      const admission = page.waitForResponse(response => response.request().method() === "POST" && response.url().endsWith("/api/v1/studio/exports"));
      await exports.getByRole("button", { name: "Create audio export", exact: true }).focus();
      await page.keyboard.press("Enter");
      const response = await admission;
      expect(response.status()).toBe(202);
      const admitted = await response.json() as { operation_id: string };
      await expect(exports.getByRole("status").filter({ hasText: "Export completed" })).toBeVisible({ timeout: 30000 });
      const downloadable = page.waitForResponse(value => value.url().includes(`/${admitted.operation_id}/download`) && value.request().method() === "GET");
      const saved = page.waitForEvent("download");
      await exports.getByRole("button", { name: "Download verified audio", exact: true }).click();
      const delivered = await downloadable;
      expect(delivered.status()).toBe(200);
      const download = await saved, path = await download.path();
      expect(path).not.toBeNull();
      const bytes = await readFile(path!);
      const decoded: { frames: number; channels: number; rate: number; finite: boolean } = JSON.parse(
        execFileSync(resolve(process.env.FLUCTARA_E2E_BACKEND_ROOT ?? "../FLUCTARA", ".venv/bin/python"),
          ["-B", "-c", "import json,sys,numpy as np,soundfile as sf; x,r=sf.read(sys.argv[1],always_2d=True); print(json.dumps(dict(frames=len(x),channels=x.shape[1],rate=r,finite=bool(np.isfinite(x).all()))))", path!],
          { encoding: "utf8", timeout: 10000 }).trim()
      );
      expect(decoded).toEqual({ frames: 8820, channels: 2, rate: 44100, finite: true });
      expect(download.suggestedFilename()).toBe(`${admitted.operation_id}.${format}`);
      const sha = createHash("sha256").update(bytes).digest("hex");
      expect(delivered.headers()["x-fluctara-artifact-sha256"]).toBe(sha);
      await expect(exports.getByText(`File SHA-256: ${sha}`, { exact: true })).toBeVisible();
      expect(Number(delivered.headers()["content-length"])).toBe(bytes.length);
      expect(delivered.headers()["cache-control"]).toBe("private, no-store");
      await testInfo.attach(`actual-${kind}-${format}`, { body: bytes, contentType: delivered.headers()["content-type"] });
      await page.reload();
      await page.getByRole("button", { name: "Saved projects", exact: true }).click();
      await page.getByRole("button", { name: `Actual ${kind} ${format} · revision 1`, exact: true }).click();
      const reopened = page.getByRole("region", { name: "Audio exports" });
      await reopened.getByRole("region", { name: "Export history" }).getByRole("button", {
        name: `Actual ${kind} ${format} · revision 1 · ${format.toUpperCase()} · succeeded`, exact: true,
      }).click();
      await expect(reopened.getByText(`File SHA-256: ${sha}`, { exact: true })).toBeVisible();
      await page.setViewportSize({ width: 320, height: 740 });
      await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
      await expect(reopened.getByRole("button", { name: "Download verified audio" })).toBeVisible();
      const overflow = await page.evaluate(() => Array.from(document.querySelectorAll("body *"))
        .filter(element => element.getBoundingClientRect().right > window.innerWidth + 1)
        .map(element => ({ tag: element.tagName, class: element.className,
          right: element.getBoundingClientRect().right, text: element.textContent?.slice(0, 80) })));
      await testInfo.attach("mobile-overflow", { body: JSON.stringify(overflow), contentType: "application/json" });
      await page.screenshot({ path: testInfo.outputPath("mobile-200percent.png"), fullPage: true });
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), JSON.stringify(overflow)).toBe(true);
    });
  }
}
