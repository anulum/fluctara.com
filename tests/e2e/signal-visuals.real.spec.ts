// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Real saved timeline signal display journey
import { createHash } from "node:crypto";
import { test, expect, openAudioStudio } from "../signal-visual-browser-fixture";

test("observes a saved timeline only after explicit playback and retains transport when visuals close", async ({ page }, testInfo) => {
  await openAudioStudio(page, "resources");
  await page.getByRole("button", { name: "Saved projects", exact: true }).click();
  await page.getByRole("button", { name: "New timeline", exact: true }).click();
  const editor = page.getByRole("region", { name: "Timeline editor" });
  await editor.getByLabel("Duration (frames)").fill("2646000");
  await editor.getByRole("button", { name: "Save timeline", exact: true }).click();
  await expect(editor.getByText("Saved · revision 1")).toBeVisible();
  const playback = editor.getByRole("region", { name: "Timeline playback" });
  await playback.getByRole("button", { name: "Show signal visuals", exact: true }).click();
  const visuals = playback.getByRole("region", { name: "Signal visuals" });
  await expect(visuals.getByRole("status")).toContainText("Start audio to observe its signal");
  expect(await page.evaluate(() => performance.getEntriesByType("resource").filter(entry => entry.name.includes("tonal-worklet")).length)).toBe(0);
  await playback.getByRole("button", { name: "Play saved timeline r1", exact: true }).click();
  await expect(playback.getByRole("status", { name: "Timeline transport" })).toContainText("Playing saved revision 1");
  await expect.poll(async () => Number(await visuals.getByLabel("Left channel RMS").innerText())).toBeGreaterThan(0.005);
  await visuals.getByLabel("FFT window").selectOption("4096");
  await expect(visuals.getByText(/Blackman · smoothing 0/)).toBeVisible();
  await playback.getByRole("button", { name: "Pause timeline", exact: true }).click();
  await expect(visuals.getByRole("status")).toContainText("Start audio");
  await visuals.getByLabel("Visual scene").selectOption("field");
  await visuals.getByLabel("Artistic binding").selectOption("elapsed");
  await visuals.getByLabel("Artistic seed").fill("123");
  const reconstruction: Array<{ frame: number; sha256: string }> = [];
  for (const frame of [44100, 88200, 44100]) {
    await editor.getByLabel("Inspect frame", { exact: true }).fill(String(frame));
    await playback.getByRole("button", { name: "Seek to inspected frame", exact: true }).click();
    await visuals.getByRole("button", { name: "Static snapshot", exact: true }).click();
    await expect(visuals.getByRole("status")).toContainText("Paused audio snapshot");
    await expect(visuals.getByText(new RegExp(`^frame ${frame} · epoch`))).toBeVisible();
    const pixels = await visuals.getByRole("img").evaluate((canvas: HTMLCanvasElement) => canvas.toDataURL());
    reconstruction.push({ frame, sha256: createHash("sha256").update(pixels).digest("hex") });
  }
  expect(reconstruction[2].sha256).toBe(reconstruction[0].sha256);
  expect(reconstruction[1].sha256).not.toBe(reconstruction[0].sha256);
  await playback.getByRole("button", { name: "Resume timeline", exact: true }).click();
  await visuals.getByRole("button", { name: "Resume visuals", exact: true }).click();
  await expect.poll(async () => Number(await visuals.getByLabel("Left channel RMS").innerText())).toBeGreaterThan(0.005);
  await visuals.getByRole("button", { name: "Visual fullscreen", exact: true }).click();
  await expect.poll(() => page.evaluate(() => document.fullscreenElement?.hasAttribute("data-audio-workspace"))).toBe(true);
  await expect(playback.getByRole("button", { name: "Stop timeline", exact: true })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect.poll(() => page.evaluate(() => document.fullscreenElement === null)).toBe(true);
  await testInfo.attach("actual-paused-seek-reconstruction", { body: JSON.stringify(reconstruction), contentType: "application/json" });
  await playback.getByRole("button", { name: "Hide signal visuals", exact: true }).click();
  await expect(visuals).toHaveCount(0);
  await expect(playback.getByRole("button", { name: "Pause timeline", exact: true })).toBeEnabled();
  await playback.getByRole("button", { name: "Stop timeline", exact: true }).click();
  await expect(playback.getByRole("status", { name: "Timeline transport" })).toHaveText("No timeline playing");
});


for (const saved of [false, true]) {
  test(`${saved ? "saved generator" : "quick render"} observes actual media and clears private visuals on account replacement`, async ({ page }, testInfo) => {
    await openAudioStudio(page, saved ? "panel" : "generation");
    const generated = page.waitForResponse(response => response.request().method() === "POST" &&
      new URL(response.url()).pathname === "/api/v1/audio/binaural");
    if (saved) {
      await page.getByRole("button", { name: "Saved projects", exact: true }).click();
      await page.getByRole("button", { name: "New project", exact: true }).click();
      const editor = page.getByRole("region", { name: "Project editor" });
      await editor.getByLabel("Project title", { exact: true }).fill("Observed original generator");
      await editor.getByLabel("Duration (s)", { exact: true }).fill("60");
      await editor.getByRole("button", { name: "Save project", exact: true }).click();
      await expect(editor.getByText("Saved · revision 1", { exact: true })).toBeVisible();
      await editor.getByRole("button", { name: "Generate saved revision", exact: true }).click();
    } else {
      await page.getByLabel("Duration (s)", { exact: true }).fill("60");
      await page.getByRole("button", { name: "Generate", exact: true }).click();
    }
    const generationResponse = await generated;
    expect(generationResponse.status()).toBe(200);
    const result = page.getByRole("region", { name: /Result: Binaural/ });
    await expect(result).toBeVisible();
    await expect(result.locator("audio")).toHaveJSProperty("paused", true);
    await result.getByRole("button", { name: "Show signal visuals", exact: true }).focus();
    await page.keyboard.press("Enter");
    const visuals = result.getByRole("region", { name: "Signal visuals" });
    await expect(visuals.getByRole("status")).toContainText("Start audio");
    await expect(result.locator("audio")).toHaveJSProperty("paused", true);
    await result.getByRole("button", { name: "Play", exact: true }).click();
    await expect.poll(async () => Number(await visuals.getByLabel("Left channel RMS").innerText())).toBeGreaterThan(0.005);
    for (const scene of ["waveform", "spectrum", "spectrogram", "lissajous", "wave", "field"]) {
      await visuals.getByLabel("Visual scene").selectOption(scene);
      await expect(visuals.getByRole("img", { name: `${scene} of actual left audio` })).toBeVisible();
    }
    await visuals.getByLabel("Signal channel").selectOption("right");
    await expect.poll(async () => Number(await visuals.getByLabel("Right channel RMS").innerText())).toBeGreaterThan(0.005);
    await result.getByRole("button", { name: "Pause", exact: true }).click();
    await expect(visuals.getByRole("status")).toContainText("Start audio");
    await result.getByRole("slider", { name: "Seek", exact: true }).focus();
    await page.keyboard.press("Home");
    for (let step = 0; step < 10; step++) await page.keyboard.press("ArrowRight");
    await visuals.getByRole("button", { name: "Static snapshot", exact: true }).click();
    await expect(visuals.getByRole("status")).toContainText("Paused audio snapshot");
    await result.getByRole("button", { name: "Play", exact: true }).click();
    await visuals.getByRole("button", { name: "Resume visuals", exact: true }).click();
    await expect.poll(async () => Number(await visuals.getByLabel("Right channel RMS").innerText())).toBeGreaterThan(0.005);
    await page.setViewportSize({ width: 320, height: 740 });
    await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
    await page.screenshot({ path: testInfo.outputPath("signal-visuals-320px-200percent.png"), fullPage: true });
    const overflow = await page.evaluate(() => Array.from(document.querySelectorAll("body *"))
      .filter(element => element.getBoundingClientRect().right > innerWidth + 1)
      .map(element => ({ tag: element.tagName, class: element.className, right: element.getBoundingClientRect().right })));
    await testInfo.attach("layout-overflow", { body: JSON.stringify(overflow), contentType: "application/json" });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), JSON.stringify(overflow)).toBe(true);
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.evaluate(() => { document.documentElement.style.fontSize = ""; });
    await result.getByRole("button", { name: "Hide signal visuals", exact: true }).click();
    await expect(visuals).toHaveCount(0);
    await expect(result.getByRole("button", { name: "Pause", exact: true })).toBeVisible();
    await result.getByRole("button", { name: "Show signal visuals", exact: true }).click();
    await page.getByRole("button", { name: "Sign out", exact: true }).click();
    await expect(page.getByRole("region", { name: "Signal visuals" })).toHaveCount(0);
    await openAudioStudio(page, "transition-second");
    await expect(page.getByRole("region", { name: /Result: Binaural/ })).toHaveCount(0);
    await expect(page.getByRole("region", { name: "Signal visuals" })).toHaveCount(0);
  });
}
