// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Audio resource client native result retrieval tests
import { readFile } from "node:fs/promises";
import { test, expect, openAudioStudio } from "./audio-runtime";

test("audio-resources retrieves original WAV bytes without another generation unit", async ({ page }) => {
  await openAudioStudio(page, "resources");
  const panel = page.getByRole("region", { name: "Render capacity and results" });
  await page.getByLabel("Duration (s)", { exact: true }).fill("0.1");
  await page.getByRole("button", { name: "Generate", exact: true }).click();
  await expect(page.getByRole("link", { name: "Download WAV", exact: true })).toBeVisible();
  const originalPromise = page.waitForEvent("download");
  await page.getByRole("link", { name: "Download WAV", exact: true }).click();
  const original = await originalPromise;
  await panel.getByText("Retained renders", { exact: true }).click();
  const recoveredPromise = page.waitForEvent("download");
  await panel.getByRole("button", { name: "Download result", exact: true }).click();
  const recovered = await recoveredPromise;
  expect(await readFile((await recovered.path())!)).toEqual(await readFile((await original.path())!));
  await panel.getByRole("button", { name: "Refresh", exact: true }).click();
  await expect(panel.getByRole("status")).toContainText("99 of 100");
});
