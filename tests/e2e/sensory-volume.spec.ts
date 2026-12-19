// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — GPU rendering and recovery in the device manager
import { expect, test } from "@playwright/test";

test("rotate anatomy, follow pathways and retain the selected site after context loss", async ({
  page,
}) => {
  test.slow();
  const owner = { id: "atlas", email: "atlas@fluctara.test", display_name: "Atlas" };
  await page.addInitScript(
    (user) => localStorage.setItem("fluctara_user", JSON.stringify(user)),
    owner,
  );
  await page.route("**/api/v1/**", (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith("/auth/me")) return route.fulfill({ json: owner });
    if (path.endsWith("/devices/catalog")) return route.fulfill({ json: { devices: [] } });
    if (path.endsWith("/devices/status")) return route.fulfill({ json: { connections: {} } });
    if (path.endsWith("/devices/data"))
      return route.fulfill({ json: { timestamp: null, eeg_channels: null } });
    return route.fulfill({ status: 404, json: {} });
  });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/devices/");
  const map = page.getByRole("region", { name: "Sensory body map" });
  await map.getByRole("button", { name: "3D volume" }).click();
  const scene = map.locator(".volume-scene");
  await expect(scene).toBeVisible();
  const selector = map.getByLabel("Inspect sensory site");
  await selector.selectOption("chest-ecg");
  await map.getByLabel("Volume layers").selectOption("circulation");
  await map.getByLabel("Volume framing").selectOption("torso");
  const overlay = scene.locator("canvas").last();
  await overlay.scrollIntoViewIfNeeded();
  await expect.poll(() => overlay.evaluate((c: HTMLCanvasElement) => c.width)).not.toBe(300);
  const signature = () => overlay.evaluate((c: HTMLCanvasElement) => c.toDataURL());
  const initial = await signature();
  await overlay.press("ArrowRight");
  await expect.poll(async () => (await signature()) !== initial).toBe(true);
  const loops = map.locator('[aria-label="Feedback loop overlay"] button');
  await expect(loops).toHaveCount(6);
  for (let i = 1; i <= 5; i++) {
    await loops.nth(i).click();
    await expect(loops.nth(i)).toHaveAttribute("aria-pressed", "true");
    await expect(scene).toBeVisible();
  }
  await loops.first().click();
  await expect(selector).toHaveValue("thorax-breath");
  await selector.selectOption("chest-ecg");
  await expect(selector).toHaveValue("chest-ecg");
  expect(await scene.evaluate((el) => el.getBoundingClientRect().right <= innerWidth)).toBe(true);
  await scene
    .locator("canvas")
    .first()
    .evaluate((c: HTMLCanvasElement) =>
      c.getContext("webgl2")!.getExtension("WEBGL_lose_context")!.loseContext(),
    );
  await expect(map.getByText(/3D unavailable/)).toBeVisible();
  await expect(map.getByRole("group", { name: /Anatomical anterior/ })).toBeVisible();
  await map.getByRole("button", { name: "3D volume" }).click();
  await expect(selector).toHaveValue("chest-ecg");
  await map.getByRole("button", { name: "2D atlas" }).click();
  await expect(scene).toHaveCount(0);
});
