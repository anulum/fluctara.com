// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Normal saved Studio edit, native map and account lifecycle journey
import { test, expect, openAudioStudio } from "../signal-visual-browser-fixture";

test("maps the actual saved player, retains a frozen revision through normal edits and clears account data", async ({ page }, info) => {
  await openAudioStudio(page, "resources");
  await page.getByRole("button", { name: "Saved projects", exact: true }).click();
  await page.getByRole("button", { name: "New timeline", exact: true }).click();
  const editor = page.getByRole("region", { name: "Timeline editor" });
  await editor.getByLabel("Duration (frames)").fill("2646000");
  await editor.getByRole("button", { name: "Save timeline", exact: true }).click();
  await expect(editor.getByText("Saved · revision 1", { exact: true })).toBeVisible();
  const playback = editor.getByRole("region", { name: "Timeline playback" });
  const inspector = playback.getByRole("region", { name: "Studio signal inspector" });
  await inspector.getByRole("button", { name: "Show signal inspector", exact: true }).focus();
  await page.keyboard.press("Enter");
  await expect(inspector.getByRole("status")).toContainText("No active native graph");
  expect(await page.evaluate(() => performance.getEntriesByType("resource").filter(entry => entry.name.includes("tonal-worklet")).length)).toBe(0);
  await playback.getByRole("button", { name: "Play saved timeline r1", exact: true }).click();
  await expect(inspector.getByRole("status")).toContainText("Observed epoch 1");
  await expect(inspector.getByRole("table", { name: "Native signal nodes" })).toContainText("AudioWorkletNode");
  await playback.getByLabel("Requested preview mode", { exact: true }).selectOption("mono-dual");
  await playback.getByRole("button", { name: "Apply preview route", exact: true }).click();
  await expect(inspector.getByRole("alert")).toContainText("forbidden");
  await expect(inspector.getByRole("region", { name: "Signal map", exact: true })).toContainText("Requested route: stereo-identity");
  await inspector.getByRole("button", { name: "Parameters", exact: true }).click();
  await expect(inspector.getByRole("table")).toContainText("Current emitted phase is not reported");
  await inspector.getByRole("button", { name: "Edit selected scene in Studio", exact: true }).click();
  await expect(editor.getByLabel("Scene title", { exact: true })).toBeFocused();
  const originalCarrier = await editor.getByLabel("carrier hz", { exact: true }).inputValue();
  await editor.getByLabel("carrier hz", { exact: true }).fill("330");
  const carrierRow = inspector.getByRole("table", { name: "Requested and current parameters" }).getByRole("row", { name: /Left carrier/ });
  await expect(carrierRow.getByRole("cell").nth(0)).toHaveText("330");
  await expect(carrierRow.getByRole("cell").nth(1)).toHaveText(originalCarrier);
  await editor.getByRole("button", { name: "Save timeline", exact: true }).click();
  await expect(editor.getByText("Saved · revision 2", { exact: true })).toBeVisible();
  await inspector.getByRole("button", { name: "Structure", exact: true }).click();
  await expect(inspector.getByRole("region", { name: "Structure map" })).toContainText("stored revision differs from the frozen playing revision");
  await expect(inspector.getByRole("status")).toContainText("playing revision 1");
  await playback.getByRole("button", { name: "Play saved timeline r2", exact: true }).click();
  await expect(inspector.getByRole("status")).toContainText("playing revision 2");
  await expect(inspector.getByRole("region", { name: "Structure map" })).toContainText("Stored and playing digests match");
  await inspector.getByRole("button", { name: "Parameters", exact: true }).click();
  await expect(carrierRow.getByRole("cell").nth(1)).toHaveText("330");
  await inspector.getByRole("button", { name: "Signal", exact: true }).click();
  await inspector.getByLabel("Search native nodes").fill("generator");
  await expect(inspector.getByRole("table", { name: "Native signal nodes" })).toContainText("generator");
  await expect(inspector.getByRole("table", { name: "Native signal nodes" })).not.toContainText("route-crosspoint");
  await inspector.getByLabel("Search native nodes").fill("");
  await page.setViewportSize({ width: 320, height: 740 });
  await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
  for (const name of ["Signal", "Parameters", "Structure"]) {
    await inspector.getByRole("button", { name, exact: true }).click();
    const layout = await page.evaluate(() => Array.from(document.querySelectorAll("body *"))
      .filter(element => element.getBoundingClientRect().right > innerWidth + 1)
      .map(element => ({ tag: element.tagName, class: element.className, right: element.getBoundingClientRect().right })));
    await info.attach(`${name.toLowerCase()}-layout`, { body: JSON.stringify(layout), contentType: "application/json" });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: info.outputPath(`${name.toLowerCase()}-320px-200percent.png`), fullPage: true });
  }
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.evaluate(() => { document.documentElement.style.fontSize = ""; });
  await inspector.getByRole("button", { name: "Structure", exact: true }).focus();
  await page.keyboard.press("Escape");
  await expect(inspector.getByRole("button", { name: "Show signal inspector", exact: true })).toBeFocused();
  await expect(playback.getByRole("button", { name: "Pause timeline", exact: true })).toBeEnabled();
  await inspector.getByRole("button", { name: "Show signal inspector", exact: true }).click();
  await expect(inspector.getByRole("status")).toContainText("playing revision 2");
  await page.getByRole("button", { name: "Sign out", exact: true }).click();
  await expect(page.getByRole("region", { name: "Studio signal inspector" })).toHaveCount(0);
  await openAudioStudio(page, "transition-second");
  await expect(page.getByRole("region", { name: "Timeline playback" })).toHaveCount(0);
});
