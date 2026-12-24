// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Standalone research tools downloaded from the application
import { pathToFileURL } from "node:url";
import { expect, test } from "@playwright/test";

const viewers = [
  ["cohort", "metric", "chart"],
  ["conditions", "dielectric", "study"],
  ["interior", "metric", "readout"],
  ["motion", "moModel", "moWorst"],
  ["review", "back", "map"],
  ["validation", "metric", "heading"],
] as const;

for (const [name, action, result] of viewers) {
  test(`use the saved ${name} viewer without any other file`, async ({ page, context }, info) => {
    await page.goto(`/human-holonomic-atlas/${name}.html`);
    const download = page.waitForEvent("download");
    await page.locator(".atlas-save a[download]").click();
    const file = await download;
    expect(file.suggestedFilename()).toBe(`${name}.html`);
    const saved = info.outputPath("renamed.html");
    await file.saveAs(saved);

    const url = pathToFileURL(saved).href;
    const problems: string[] = [];
    await context.setOffline(true);
    page.on("request", (request) => {
      if (request.url() !== url) problems.push(request.url());
    });
    page.on("pageerror", (error) => problems.push(error.message));
    await page.goto(url);
    await expect(page.locator("a[download]")).toHaveCount(0);
    await expect(page.locator('.atlas-menu a[href^="https://app.fluctara.com/human-holonomic-atlas/"]')).toHaveCount(8);

    const output = page.locator("#" + result);
    const snapshot = () => output.evaluate((el) =>
      el instanceof HTMLCanvasElement ? el.toDataURL() : el.outerHTML,
    );
    const before = await snapshot();
    const control = page.locator("#" + action);
    if (action === "back" || action === "dielectric") await control.click();
    else await control.selectOption({ index: 1 });
    await expect.poll(snapshot).not.toBe(before);
    expect(problems).toEqual([]);
  });
}
