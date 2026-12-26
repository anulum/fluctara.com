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

for (const mode of ["hosted", "downloaded"]) {
  test(`reject invalid CT surface records and recover offline (${mode})`, async ({ page, context }, info) => {
    await page.goto("/human-holonomic-atlas/review.html");
    if (mode === "downloaded") {
      const pending = page.waitForEvent("download");
      await page.locator(".atlas-save a[download]").click();
      const saved = info.outputPath("review.html");
      await (await pending).saveAs(saved);
      await page.goto(pathToFileURL(saved).href);
    }
    const message = page.locator("#message");
    await expect(message).toContainText("Synthetic example");
    await context.setOffline(true);
    const problems: string[] = [];
    page.on("request", (request) => problems.push(request.url()));
    page.on("pageerror", (error) => problems.push(error.message));

    // One boundary voxel per mask, linked to index zero on the opposite surface.
    const point = Buffer.alloc(10);
    const reference = point.toString("base64");
    point.writeUInt16LE(3);
    const candidate = point.toString("base64");
    const metrics = {
      dice: 0, centroid_mm: 3, hd95_mm: 3, hausdorff_mm: 3,
      reference_components: 1, candidate_components: 1,
    };
    const valid = { reference, candidate, metrics };
    const load = async (heart: typeof valid) => {
      const map = { basis: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], organs: { Heart: heart } };
      const html = `<script id="data" type="application/json">${JSON.stringify(map)}</script>`;
      await page.getByLabel("Surface map HTML").setInputFiles({
        name: "pair.html", mimeType: "text/html", buffer: Buffer.from(html),
      });
    };
    for (const invalid of [
      { ...valid, metrics: { ...metrics, reference_components: 2 } },
      { ...valid, metrics: { ...metrics, candidate_components: 0 } },
      { ...valid, metrics: { ...metrics, reference_components: 0.5 } },
      { ...valid, candidate: candidate + "\n" },
    ]) {
      await load(invalid);
      await expect(message).toContainText("Could not load");
      await expect(page.locator("#review")).toBeHidden();
      await load(valid);
      await expect(message).toBeEmpty();
      await expect(page.locator("#distance")).toHaveText("3.00 mm");
      await expect(page.locator("#organs button")).toHaveText(["Heart"]);
    }
    expect(problems).toEqual([]);
  });
}
