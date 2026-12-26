// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — GPU rendering and recovery in the device manager
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { gunzipSync } from "node:zlib";
import { expect, test, type Page } from "@playwright/test";

async function openDevices(page: Page, devices: readonly object[] = [], keyboard = false) {
  const owner = { id: "atlas", email: "atlas@fluctara.test", display_name: "Atlas" };
  await page.addInitScript(
    (user) => localStorage.setItem("fluctara_user", JSON.stringify(user)),
    owner,
  );
  await page.route("**/api/v1/**", (route) => {
    const path = new URL(route.request().url()).pathname;
    const pack = path.match(
      /^\/api\/v1\/catalogue\/anatomy\/(female|male|head|nerves|body|thorax)$/,
    );
    if (pack)
      return route.fulfill({
        path: "tests/fixtures/sensory/" + pack[1] + ".bin",
        contentType: "application/octet-stream",
      });
    if (path.endsWith("/auth/me")) return route.fulfill({ json: owner });
    if (path.endsWith("/devices/catalog")) return route.fulfill({ json: { devices } });
    if (path.endsWith("/devices/status")) return route.fulfill({ json: { connections: {} } });
    if (path.endsWith("/devices/data"))
      return route.fulfill({ json: { timestamp: null, eeg_channels: null } });
    return route.fulfill({ status: 404, json: {} });
  });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/devices/");
  const map = page.getByRole("region", { name: "Sensory body map" });
  const toggle = map.getByRole("button", { name: "3D volume" });
  if (keyboard) {
    await toggle.focus();
    await toggle.press("Enter");
  } else {
    await toggle.click();
  }
  const scene = map.locator(".volume-scene");
  await expect(scene).toBeVisible();
  return { map, scene };
}

test("rotate anatomy, follow pathways and retain the selected site after context loss", async ({
  page,
}) => {
  test.slow();
  const { map, scene } = await openDevices(page);
  const selector = map.getByLabel("Inspect sensory site");
  await selector.selectOption("chest-ecg");
  await map.getByLabel("Volume layers").selectOption("circulation");
  await map.getByLabel("Volume framing").selectOption("torso");
  await map.getByRole("button", { name: "Right camera view" }).click();
  await expect(map.getByText("Yaw 90° · Tilt 0°")).toBeVisible();
  await expect(map.getByLabel("Volume framing")).toHaveValue("torso");
  await map.getByRole("button", { name: "Front camera view" }).click();
  await expect(map.getByText("Yaw 0° · Tilt 0°")).toBeVisible();
  const overlay = scene.locator("canvas").last();
  await overlay.scrollIntoViewIfNeeded();
  await expect.poll(() => overlay.evaluate((c: HTMLCanvasElement) => c.width)).not.toBe(300);
  const signature = () => overlay.evaluate((c: HTMLCanvasElement) => c.toDataURL());
  const initial = await signature();
  await overlay.press("ArrowRight");
  await expect.poll(async () => (await signature()) !== initial).toBe(true);
  const atlas = map.getByRole("button", { name: "Thorax atlas" });
  await atlas.click();
  const structures = map.getByLabel("Thorax structures");
  await expect(structures).toBeVisible();
  await expect(map.getByRole("link", { name: "BodyParts3D" })).toBeVisible();
  await structures.selectOption("heart");
  await map.locator(".thorax-layers summary").click();
  const toggles = map.locator('.thorax-layers input[type="checkbox"]');
  await expect(toggles).toHaveCount(9);
  await expect(toggles.first()).toBeDisabled();
  await toggles.nth(1).check();
  await expect(structures).toHaveValue("custom");
  await map.getByLabel("Atlas zoom").press("End");
  await map.getByRole("button", { name: "Reset view" }).click();
  await expect(map.getByLabel("Atlas zoom")).toHaveValue("100");
  await map.locator(".thorax-layers summary").click();
  await structures.selectOption("all");
  await atlas.click();
  await expect(structures).toHaveCount(0);
  await expect(selector).toHaveValue("chest-ecg");
  await atlas.click();
  await expect(structures).toBeVisible();
  const loops = map.locator('[aria-label="Feedback loop overlay"] button');
  await expect(loops).toHaveCount(6);
  for (let i = 1; i <= 5; i++) {
    await loops.nth(i).click();
    await expect(loops.nth(i)).toHaveAttribute("aria-pressed", "true");
    await expect(scene).toBeVisible();
    await expect(atlas).toHaveAttribute("aria-pressed", "true");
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

test("focus every device on the reference body and switch regions during feedback", async ({
  page,
}) => {
  test.slow();
  const { map, scene } = await openDevices(page);
  const atlas = map.getByRole("button", { name: "Body atlas" });
  await atlas.click();
  const structures = map.getByLabel("Body structures");
  const region = map.getByLabel("Atlas region");
  await expect(structures).toBeVisible({ timeout: 30000 });
  await expect(map.locator('.thorax-layers input[type="checkbox"]')).toHaveCount(39);
  await structures.selectOption("peripheral");
  await expect(region).toHaveValue("arm");
  await expect(map.locator(".thorax-layers input:checked")).toHaveCount(8);
  await expect(map.locator(".thorax-layers")).toContainText("Left ulnar nerve");
  for (const [id, count] of [
    ["arm", 6],
    ["legs", 6],
    ["limbs", 20],
  ] as const) {
    await structures.selectOption(id);
    await expect(map.locator(".thorax-layers input:checked")).toHaveCount(count);
  }
  await structures.selectOption("neural");
  await expect(region).toHaveValue("head");
  await map.getByLabel("Cut depth from the front").press("Home");
  await region.selectOption("right");
  await expect(structures).toHaveValue("all");
  await expect(map.getByLabel("Cut depth from the front")).toHaveValue("24");
  const selector = map.getByLabel("Inspect sensory site");
  const ids = await selector
    .locator("option")
    .evaluateAll((opts) => opts.map((o) => (o as HTMLOptionElement).value));
  expect(ids).toHaveLength(20);
  expect(ids).toContain("surface-emg");
  for (const id of ids) {
    await selector.selectOption(id);
    await expect(selector).toHaveValue(id);
    await expect(region).toHaveValue("selected");
  }
  const loops = map.locator('[aria-label="Feedback loop overlay"] button');
  for (let i = 1; i <= 5; i++) {
    await loops.nth(i).click();
    await expect(loops.nth(i)).toHaveAttribute("aria-pressed", "true");
    await structures.selectOption(i % 2 ? "ocular" : "flow");
    await expect(atlas).toHaveAttribute("aria-pressed", "true");
    await expect(region).toHaveValue(i % 2 ? "head" : "full");
  }
  await map.getByRole("button", { name: "Reset view" }).click();
  await expect(region).toHaveValue("full");
  await map.getByRole("button", { name: "Thorax atlas" }).click();
  await expect(map.getByLabel("Thorax structures")).toBeVisible();
  await expect(region).toHaveCount(0);
  await map.getByRole("button", { name: "2D atlas" }).click();
  await expect(scene).toHaveCount(0);
});

test("reference anatomy stays independent of selected devices and route", async ({ page }) => {
  test.slow();
  const { map, scene } = await openDevices(page);
  const ref = map.getByLabel("Reference anatomy");
  const sites = map.getByLabel("Inspect sensory site");
  const route = map.locator('[aria-label="Feedback loop overlay"] button').nth(1);
  await route.click();
  const before = await sites.inputValue();
  for (const [value, title, count] of [
    ["female", "Female", 16],
    ["male", "Male", 15],
  ] as const) {
    await ref.selectOption(value);
    await expect(
      map.getByRole("link", { name: new RegExp("Human Reference Atlas · " + title) }),
    ).toBeVisible({ timeout: 20000 });
    await expect(map.locator(".thorax-layers input[type=checkbox]")).toHaveCount(count);
    await expect(sites).toHaveValue(before);
    await expect(route).toHaveAttribute("aria-pressed", "true");
    await map.getByLabel("Body structures").selectOption("pelvic");
    await expect(map.getByLabel("Atlas region")).toHaveValue("pelvis");
    await expect(map.locator(".thorax-layers input:checked")).toHaveCount(
      value === "female" ? 3 : 2,
    );
    await map.getByLabel("Body structures").selectOption("surface");
    await map.getByLabel("Atlas region").selectOption("chest");
    await map.getByRole("button", { name: "Inspect depth" }).click();
    const report = map.locator(".atlas-depth");
    await expect(report).toContainText("Skin");
    const canvas = scene.locator("canvas").last();
    await canvas.press("ArrowRight");
    await canvas.press("Escape");
    await expect(report).toBeHidden();
    await expect(sites).toHaveValue(before);
    expect(await map.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  }
});

test("compare references without losing the cut, probe or device focus", async ({ page }) => {
  test.slow();
  const { map, scene } = await openDevices(page);
  const ref = map.getByLabel("Reference anatomy");
  await ref.selectOption("female");
  await map.getByLabel("Body structures").selectOption("pelvic");
  const canvas = scene.locator("canvas").last();
  await canvas.press("ArrowRight");
  await map.locator(".thorax-layers summary").click();
  await map.getByLabel("Atlas zoom").press("End");
  const cut = map.getByLabel("Cut depth from the front");
  await cut.press("ArrowLeft");
  await map.getByRole("button", { name: "Inspect depth" }).click();
  await canvas.press("Shift+ArrowLeft");
  for (const id of ["male", "female"]) {
    await map.getByRole("button", { name: "Compare " + id }).click();
    await expect(ref).toHaveValue(id, { timeout: 20000 });
    await expect(map.getByLabel("Body structures")).toHaveValue("pelvic");
    await expect(map.getByLabel("Atlas region")).toHaveValue("pelvis");
    await expect(map.getByLabel("Atlas zoom")).toBeVisible();
    await expect(map.getByLabel("Atlas zoom")).toHaveValue("200");
    await expect(cut).toHaveValue("23");
    await expect(map.locator(".atlas-depth")).toBeVisible();
    await expect(map.locator(".thorax-layers input:checked")).toHaveCount(id === "male" ? 2 : 3);
  }
  await canvas.press("Escape");
  await map.getByLabel("Inspect sensory site").selectOption("chest-ecg");
  await map.getByRole("button", { name: "Compare male" }).click();
  await expect(ref).toHaveValue("male");
  await expect(map.getByLabel("Inspect sensory site")).toHaveValue("chest-ecg");
  await expect(map.getByLabel("Atlas region")).toHaveValue("selected");
});

test("isolate a probed structure, compare and drag away without changing devices", async ({
  page,
}) => {
  test.slow();
  const { map, scene } = await openDevices(page);
  const ref = map.getByLabel("Reference anatomy");
  await ref.selectOption("female");
  const region = map.getByLabel("Atlas region");
  await region.selectOption("chest");
  const sites = map.getByLabel("Inspect sensory site");
  const before = await sites.inputValue();
  await map.getByRole("button", { name: "Inspect depth" }).click();
  await expect(scene).toBeInViewport({ ratio: 0.5 });
  const isolate = map.getByLabel("Isolate probed layer");
  await isolate.selectOption("skin");
  await map.getByRole("button", { name: "Compare male" }).click();
  await expect(ref).toHaveValue("male", { timeout: 20000 });
  await expect(isolate).toHaveValue("skin");
  await expect(map.getByLabel("Body structures")).toHaveValue("all");
  const canvas = scene.locator("canvas").last();
  await canvas.scrollIntoViewIfNeeded();
  const rect = (await canvas.boundingBox())!;
  await page.mouse.move(rect.x + rect.width / 2, rect.y + rect.height / 2);
  await page.mouse.down();
  await page.mouse.move(rect.x + 2, rect.y + 2, { steps: 5 });
  await page.mouse.up();
  await expect(map.locator(".atlas-depth")).toContainText("No enabled structure");
  await expect(isolate).toHaveValue("");
  await expect(sites).toHaveValue(before);
  await expect(region).toHaveValue("chest");
  await canvas.press("Escape");
  await expect(isolate).toBeHidden();
});

test("load only the requested anatomy, reject corruption and reuse verified data offline", async ({
  page,
}) => {
  test.slow();
  const requests: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("/catalogue/anatomy/"))
      requests.push(new URL(request.url()).pathname);
  });
  const { map } = await openDevices(page);
  const ref = map.getByLabel("Reference anatomy");
  expect(requests).toEqual([]);
  const female = "/api/v1/catalogue/anatomy/female";
  await page.evaluate(async (url) => {
    const store = await caches.open("fluctara-anatomy-v1");
    await store.put(url, new Response("corrupt"));
  }, female);
  await ref.selectOption("female");
  const credit = map.getByRole("link", { name: /Human Reference Atlas · Female/ });
  await expect(credit).toBeVisible({ timeout: 20000 });
  expect(requests).toEqual([female]);
  await page.route("**/catalogue/anatomy/male?*", (route) => route.fulfill({ body: "damaged" }));
  await ref.selectOption("male");
  await expect(map.getByText(/Previous atlas retained/)).toBeVisible();
  await expect(ref).toHaveValue("female");
  await expect(credit).toBeVisible();
  await map.getByRole("button", { name: "2D atlas" }).click();
  await expect(credit).toHaveCount(0);
  await page.context().setOffline(true);
  await map.getByRole("button", { name: "3D volume" }).click();
  await ref.selectOption("female");
  await expect(credit).toBeVisible({ timeout: 20000 });
  expect(requests).toEqual([female, "/api/v1/catalogue/anatomy/male"]);
});

test("section removes surface hits and restores the same sensor across specimens", async ({
  page,
}) => {
  test.slow();
  const { map, scene } = await openDevices(page);
  const cut = map.getByLabel("Cut depth from the front");
  const ref = map.getByLabel("Reference anatomy");
  const sensor = map.getByLabel("Inspect sensory site");
  const canvas = scene.locator("canvas").last();
  const centre = () =>
    canvas.evaluate(
      (node: HTMLCanvasElement) =>
        node.getContext("2d")!.getImageData(node.width / 2, node.height / 2, 1, 1).data[3],
    );
  for (const id of ["female", "male", "bp3d"]) {
    await ref.selectOption(id);
    await expect(ref).toHaveValue(id, { timeout: 20000 });
    await sensor.selectOption("chest-ecg");
    await expect(map.getByLabel("Atlas region")).toHaveValue("selected");
    await scene.scrollIntoViewIfNeeded();
    await expect.poll(centre).toBeGreaterThan(0);
    await cut.press("Home");
    await expect(cut).toHaveAttribute("aria-valuetext", "Z -18 cm · Selected site outside cut");
    await expect.poll(centre).toBe(0);
    await canvas.press("ArrowRight");
    await expect.poll(centre).toBe(0);
    await expect(sensor).toHaveValue("chest-ecg");
    await cut.press("End");
    await expect(cut).toHaveAttribute("aria-valuetext", "Full view");
    await scene.scrollIntoViewIfNeeded();
    await expect.poll(centre).toBeGreaterThan(0);
  }
});

test("turn a selected sensor behind the skin without losing zoom, section or route", async ({
  page,
}) => {
  test.slow();
  const { map, scene } = await openDevices(page);
  const ref = map.getByLabel("Reference anatomy");
  const sensor = map.getByLabel("Inspect sensory site");
  const cut = map.getByLabel("Cut depth from the front");
  const turn = map.getByRole("button", { name: "Turn 180°" });
  const behind = map.getByText("Selected site behind skin", { exact: false });
  const route = map.locator('[aria-label="Feedback loop overlay"] button').nth(1);
  await route.click();
  for (const id of ["female", "male", "bp3d"]) {
    await ref.selectOption(id);
    await expect(ref).toHaveValue(id, { timeout: 20000 });
    await sensor.selectOption("chest-ecg");
    await map.locator(".thorax-layers summary").click();
    const zoom = map.getByLabel("Atlas zoom");
    await zoom.press("End");
    await cut.press("ArrowLeft");
    await turn.click();
    await scene.scrollIntoViewIfNeeded();
    await expect(behind).toBeVisible();
    await expect(cut).toHaveValue("23");
    await expect(zoom).toHaveValue("200");
    await expect(sensor).toHaveValue("chest-ecg");
    await expect(route).toHaveAttribute("aria-pressed", "true");
    await turn.click();
    await scene.scrollIntoViewIfNeeded();
    await expect(behind).toBeHidden();
    await expect(map.getByLabel("Atlas region")).toHaveValue("selected");
    await map.locator(".thorax-layers summary").click();
  }
});

test("calibrate a skin site independently on each specimen", async ({ page }) => {
  test.slow();
  const { map, scene } = await openDevices(page);
  const ref = map.getByLabel("Reference anatomy");
  await ref.selectOption("female");
  await expect(ref).toHaveValue("female", { timeout: 30000 });
  await map.getByLabel("Inspect sensory site").selectOption("chest-ecg");
  await map.getByRole("button", { name: "Inspect depth" }).click();
  const canvas = scene.locator("canvas").last();
  await canvas.press("Shift+ArrowRight");
  const place = map.getByRole("button", { name: "Place on skin" });
  const reset = map.getByRole("button", { name: "Reset site" });
  const info = map.locator(".atlas-calibration");
  await expect(place).toBeEnabled();
  await place.click();
  await expect(info).toContainText("mm offset");
  const offset = (await info.innerText()).split("mm offset")[0];
  const opened = page.context().waitForEvent("page");
  await map.getByRole("button", { name: "Open reference section" }).click();
  const atlas = await opened;
  await expect(atlas.locator("#wi")).toHaveText("Section 43 / 165");
  await expect(atlas.locator("#ws")).toHaveValue("female");
  expect(new URL(atlas.url()).hash).toBe("#hra1/female/4252");
  expect(await atlas.evaluate(() => window.opener === null)).toBe(true);
  await atlas.close();
  await expect(info).toContainText(offset + "mm offset");
  await map.getByRole("button", { name: "Compare male" }).click();
  await expect(ref).toHaveValue("male", { timeout: 20000 });
  await expect(reset).toBeDisabled();
  await map.getByRole("button", { name: "Compare female" }).click();
  await expect(ref).toHaveValue("female");
  await expect(info).toContainText(offset + "mm offset");
  await reset.click();
  await expect(reset).toBeDisabled();
  await map.getByLabel("Cut depth from the front").press("Home");
  await canvas.scrollIntoViewIfNeeded();
  await expect(place).toBeDisabled();
});

test("local OBJ placement survives reopening via a matching calibration file", async ({ page }) => {
  test.slow();
  const { map, scene } = await openDevices(page);
  const scan = map.getByLabel("Body scan OBJ");
  const file = map.getByLabel("Calibration file");
  const upload = (data: string) =>
    scan.setInputFiles({ name: "surface.obj", mimeType: "text/plain", buffer: Buffer.from(data) });
  // Re-encode the distributed skin in metres, Z up and -Y anterior.
  const pack = readFileSync("tests/fixtures/sensory/body.bin");
  const end = pack.indexOf(10);
  const { layers } = JSON.parse(pack.subarray(0, end).toString());
  const skin = layers.at(-1);
  expect(skin.title).toBe("Skin");
  const data = gunzipSync(pack.subarray(end + 1));
  const faces = data.length - 2 * skin.indices;
  const rows: string[] = [];
  for (let i = faces - 6 * skin.vertices; i < faces; i += 6) {
    rows.push(
      `v ${data.readInt16LE(i) / 16000} ${-data.readInt16LE(i + 4) / 16000} ${-data.readInt16LE(i + 2) / 16000}`,
    );
  }
  for (let i = faces; i < data.length; i += 6) {
    rows.push(
      `f ${data.readUInt16LE(i) - skin.vertices} ${data.readUInt16LE(i + 2) - skin.vertices} ${data.readUInt16LE(i + 4) - skin.vertices}`,
    );
  }
  const obj = rows.join("\n") + "\nv 900 900 900\n";
  const pose = map.getByLabel("Orientation for next scan");
  await upload(obj);
  await expect(map.getByText(/Check scale and orientation/)).toBeVisible();
  await pose.selectOption("z");
  await upload(obj);
  const ref = map.getByLabel("Reference anatomy");
  await expect(ref).toHaveValue("scan", { timeout: 20000 });
  await expect(map.getByRole("button", { name: "Open reference section" })).toHaveCount(0);
  await expect(map.getByText(/1719 mm tall · OBJ units m/)).toBeVisible();
  const inspect = map.getByRole("button", { name: "Inspect depth" });
  await map.getByLabel("Inspect sensory site").selectOption("chest-ecg");
  await inspect.click();
  await scene.locator("canvas").last().press("Shift+ArrowRight");
  await map.getByRole("button", { name: "Place on skin" }).click();
  const info = map.locator(".atlas-calibration");
  await expect(info).toContainText("mm offset");
  const download = page.waitForEvent("download");
  await map.getByRole("button", { name: "Save calibration" }).click();
  const path = await (await download).path();
  await upload("v nan 0 0");
  await expect(map.getByText(/Cannot open scan/)).toBeVisible();
  await expect(info).toContainText("mm offset");
  await pose.selectOption("zy");
  await upload(obj);
  await expect(info).toBeHidden();
  await inspect.click();
  await file.setInputFiles(path);
  await expect(info).toContainText("No changes");
  await pose.selectOption("z");
  await upload(obj);
  await expect(info).toBeHidden();
  await inspect.click();
  await file.setInputFiles(path);
  await expect(info).toContainText("Restored sites");
  await scene.scrollIntoViewIfNeeded();
  await expect(info).toContainText("mm offset");

  // A later rejected import must supersede an older read still in flight.
  const reset = map.getByRole("button", { name: "Reset site" });
  const save = map.getByRole("button", { name: "Save calibration" });
  await reset.click();
  await expect(reset).toBeDisabled();
  await file.evaluate((node: HTMLInputElement) => {
    node.addEventListener("change", () => {
      const next = new DataTransfer();
      next.items.add(new File([" ".repeat(16385)], "oversized.json"));
      node.files = next.files;
      node.dispatchEvent(new Event("change"));
    }, { once: true });
  });
  await file.setInputFiles(path);
  await expect(info).toContainText("No changes");
  await save.click();
  await expect(info).toContainText("Place a sensor first");

  const original = JSON.parse(readFileSync(path, "utf8"));
  const repeated = JSON.stringify(original).replace(
    '"chest-ecg":', '"chest-\\u0065cg":[0,0,0],"chest-ecg":',
  );
  await file.setInputFiles({
    name: "ambiguous.json", mimeType: "application/json", buffer: Buffer.from(repeated),
  });
  await expect(info).toContainText("No changes");
  await expect(reset).toBeDisabled();
  await file.setInputFiles({
    name: "extended.json", mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify({ ...original, patient_id: "unexpected" })),
  });
  await expect(info).toContainText("No changes");
  await expect(reset).toBeDisabled();
  await file.setInputFiles(path);
  await expect(info).toContainText("Restored sites");
  await expect(reset).toBeEnabled();
});

test("registered regional anatomy shares one frame without invented sensor sites", async ({
  page,
}) => {
  test.slow();
  const { map, scene } = await openDevices(page);
  const upload = (data: string) =>
    map
      .getByLabel("Body scan OBJ")
      .setInputFiles({ name: "registered.obj", mimeType: "text/plain", buffer: Buffer.from(data) });
  const rows = ["o FLUCTARA-Region"];
  for (let i = 0; i <= 12; i++) {
    const j = i * 4 + 1;
    for (const x of [-180, 180]) for (const z of [-120, 120]) rows.push(`v ${x} ${i * 40} ${z}`);
    if (i)
      for (const n of [j, j + 1]) rows.push(`f ${n - 4} ${n - 2} ${n}`, `f ${n} ${n - 2} ${n + 2}`);
  }
  rows.push("o FLUCTARA-Heart", "v -40 200 10", "v 40 200 10", "v 0 300 10", "f 53 54 55");
  const obj = rows.join("\n");
  await upload(obj);
  await expect(map.getByText(/Regional scan/)).toBeVisible();
  await expect(map.getByLabel("Inspect sensory site")).toBeDisabled();
  await map.getByRole("button", { name: "Inspect depth" }).click();
  await scene.scrollIntoViewIfNeeded();
  await expect(map.locator(".atlas-depth")).toContainText("Heart");
  await expect(map.getByRole("button", { name: "Place on skin" })).toHaveCount(0);
  await upload(obj.replace("300 10", "300 900"));
  await expect(map.getByText(/Organ outside skin bounds/)).toBeVisible();
  await expect(map.locator(".atlas-depth")).toContainText("Heart");
  const pair = (left: number, right: number) =>
    [
      obj,
      "o FLUCTARA-LeftLung",
      `v ${left} 180 0`,
      `v ${left} 240 0`,
      `v ${left} 240 60`,
      "v -170 180 0",
      "f 56 57 58",
      "o FLUCTARA-RightLung",
      `v ${right} 180 0`,
      `v ${right} 230 0`,
      `v ${right} 230 55`,
      "f 60 61 62",
    ].join("\n");
  await upload(pair(1.00001, 1));
  await expect(map.getByText(/Check left\/right labels/)).toBeVisible();
  await upload(pair(10, -10));
  await expect(map.getByText(/Regional scan/)).toBeVisible();
  await map.locator(".thorax-layers summary").click();
  await expect(map.getByLabel("LeftLung", { exact: true })).toBeVisible();
  await map.getByLabel("LeftLung", { exact: true }).uncheck();
  await upload(pair(-10, 10).replace("FLUCTARA-Region", "FLUCTARA-Motion20"));
  await expect(map.getByText(/Check left\/right labels/)).toBeVisible();
  await expect(map.getByLabel("LeftLung", { exact: true })).not.toBeChecked();
  await expect(map.getByLabel("Inspect sensory site")).toBeDisabled();
  await upload(obj.replace("FLUCTARA-Region", "FLUCTARA-Motion00"));
  await expect(map.getByText(/Predicted phase 00/)).toBeVisible();
  await expect(map.getByLabel("Inspect sensory site")).toBeDisabled();
  await expect(map.getByRole("button", { name: "Place on skin" })).toHaveCount(0);
  await map.getByRole("button", { name: "Body atlas" }).click();
  await expect(map.getByLabel("Inspect sensory site")).toBeEnabled();
});

test("open the local Human Holonomic Atlas from Devices", async ({ page }) => {
  const { map } = await openDevices(page);
  await map.getByRole("link", { name: "Human Holonomic Atlas" }).click();
  await expect(page.locator("#hzHuman")).toBeVisible();
  await expect(page.locator("#voxel")).toContainText("Right flexor digitorum profundus");
  const stack = page.getByRole("slider", { name: "Forearm section overview" });
  await stack.press("End");
  await expect(stack).toHaveAttribute("aria-valuenow", "5");
  await page.locator("#armSide").selectOption({ index: 1 });
  await page.locator("#armLevel").selectOption({ index: 0 });
  await expect(page.locator("#sliceInfo")).toContainText("Left forearm · Z index 1870");
  await page.locator("#muscleMap").press("ArrowRight");
  await expect(page.locator("#voxel")).toContainText("grid 40, 39");
  await page.locator("#hzHuman").fill("6");
  await expect(page.locator("#hzRead")).toHaveText("1,000,000 Hz");
  await expect(page.locator("#mtValues tr")).toHaveCount(5);
  await expect(page.getByRole("navigation").getByText("FLUCTARA")).toHaveAttribute(
    "href",
    "/devices",
  );
  await page.getByRole("link", { name: "Whole-body sections" }).click();
  await expect(page.locator("#wi")).toContainText("/ 165");
  await page.locator("#wdepth").click();
  await expect(page.locator("#wdepth")).toHaveAttribute("aria-pressed", "false");
  const views = page.getByRole("group", { name: "Anatomical camera" });
  const section = page.locator("#wx");
  const pixels = await section.evaluate((c: HTMLCanvasElement) => c.toDataURL());
  await page.locator("#wr").fill("90");
  await expect(views.getByRole("button", { name: "Right" })).toHaveAttribute("aria-pressed", "true");
  await views.getByRole("button", { name: "Left" }).click();
  await expect(page.locator("#wr")).toHaveValue("-90");
  await expect(page.locator("#wa")).toHaveText("Left · -90°");
  await expect(page.locator("#wscale")).toHaveText("Scale bar · 100 mm");
  expect(await section.evaluate((c: HTMLCanvasElement) => c.toDataURL())).toBe(pixels);
  await page.locator("#wreset").click();
  await expect(page.locator("#wr")).toHaveValue("0");
  await page.locator("#wo").selectOption("uterus");
  await expect(page.locator("#wstatus")).toHaveText("Selected · Uterus and cervix");
  await page.locator("#ws").selectOption("male");
  await page.locator("#wo").selectOption("prostate");
  await expect(page.locator("#wi")).toContainText("/ 182");
  await expect(page.locator("#wstatus")).toHaveText("Selected · Prostate");
  await expect(page.locator("#wcount")).toHaveText("Prostate · 3 sections");
  const track = page.getByRole("slider", { name: "Structure sections by physical position" });
  await track.press("Home");
  await expect(page.locator("#wi")).toHaveText("Section 89 / 182");
  await expect(page.locator("#wearlier")).toBeDisabled();
  await track.press("ArrowRight");
  await expect(track).toHaveAttribute("aria-valuenow", "90");
  await track.press("End");
  await expect(page.locator("#wi")).toHaveText("Section 91 / 182");
  await expect(page.locator("#wlater")).toBeDisabled();
  await page.getByRole("link", { name: "Overview" }).click();
  await expect(page.locator("#voxel")).toContainText("Right flexor");
  await page.getByRole("link", { name: "Hydration and temperature" }).click();
  await expect(page.locator("#fitValue")).toHaveText("96.176 %");
  await page.locator("#dielectric").click();
  await expect(page.locator("#fitValue")).toHaveText("2.2939 S/m");
  await page.locator("#personal").click();
  await page.locator("#demoVisits").click();
  await expect(page.locator("#localSummary")).toContainText("4 prior visits");
  await page.locator("#localSite").selectOption({ index: 1 });
  await expect(page.locator("#visits")).toHaveValue("");
  await page.getByRole("link", { name: "Motion across phases" }).click();
  await expect(page.locator("#moSource")).toContainText("Synthetic example");
  await expect(page.locator("#moPlot g")).toHaveCount(40);
  await page.locator("#moPhase").selectOption("30");
  const rigid = page.locator("#moStats tr").nth(2);
  await expect(rigid.locator("td")).toHaveText(["0.000", "0.000", "0.000", "0.000"]);
  await expect(page.locator("#moStats tr").last().locator("td")).toHaveText([
    "0.000", "0.000", "0.000", "0.000",
  ]);
  await page.locator("#moPoint").selectOption({ value: "8" });
  await expect(page.locator("#moDetail")).toContainText("Point 9 · held-out group");
  await page.locator("#moModel").selectOption("3");
  await page.locator("#moPeak").click();
  await expect(page.locator("#moDetail")).toContainText("Nonlinear error");
  await page.locator("#moZoom").check();
  await expect(rigid.locator("td").last()).toHaveText("0.000");
  await page.getByText("Compare a local series").click();
  await page.locator("#moFile").setInputFiles({
    name: "invalid.json",
    mimeType: "application/json",
    buffer: Buffer.from('{"unit":"cm"}'),
  });
  await expect(page.locator("#moError")).toContainText("Invalid series");
  await page.locator("#moClear").click();
  await expect(page.locator("#moError")).toBeEmpty();
  await page.getByRole("link", { name: "Organ motion by slice" }).click();
  const input = page.getByLabel("Motion report JSON");
  const summary = {
    voxels: 10, outside_fit_hull: 2, outside_source_grid: 1, mean_shift_mm: 3,
    max_shift_mm: 5, min_jacobian: 0.8, max_jacobian: 1.2,
  };
  const organ = {
    ...summary, reference_mm3: 100, predicted_mm3: 110,
    slices: [{ ...summary, k: 7, mean_jacobian: 1.1 }],
  };
  const report = {
    schema: "fluctara.motion.surface.v1", reference: "00", phase: "50",
    model: "rigid_plus_local", scope: "regional_visualization_only",
    interior: { method: "voxel_center_forward_jacobian", layers: { Heart: organ } },
  };
  const upload = () => input.setInputFiles({
    name: "report.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(report)),
  });
  await upload();
  await expect(page.locator("#readout")).toContainText("Slice 7");
  await expect(page.locator("#stats")).toContainText("0.110 mL");
  await page.locator("#metric").selectOption("mean_jacobian");
  await expect(page.locator("#heading")).toContainText("Local volume change");
  await page.getByRole("button", { name: "Clear and restore example" }).click();
  await expect(page.locator("#source")).toContainText("Synthetic example");
  await expect(page.locator("#organ option")).toHaveText(["Heart", "Liver"]);
  organ.predicted_mm3 = 20;
  await upload();
  await expect(page.locator("#message")).toContainText("Invalid report");
});

test("review a local surface report without replacing the selected device site", async ({ page }) => {
  test.slow();
  const { map } = await openDevices(page);
  const selector = map.getByLabel("Inspect sensory site");
  await selector.selectOption("chest-ecg");
  const opened = page.context().waitForEvent("page");
  await map.getByRole("button", { name: "Review CT surfaces" }).click();
  const review = await opened;
  await expect(review).toHaveURL(/\/human-holonomic-atlas\/review\.html$/);
  await expect(review.getByRole("link", { name: "Overview" })).toBeVisible();
  expect(await review.evaluate(() => window.opener === null)).toBe(true);
  const file = review.getByLabel("Surface map HTML");
  const point = Buffer.alloc(10).toString("base64");
  const data = {
    basis: [[1,0,0],[0,1,0],[0,0,1]],
    organs: { Heart: {
      reference: point,
      candidate: point,
      metrics: {
        dice: 1, centroid_mm: 0, hd95_mm: 0, hausdorff_mm: 0,
        reference_components: 1, candidate_components: 1,
      },
    } },
  };
  const load = (html: string) =>
    file.setInputFiles({ name: "review.html", mimeType: "text/html", buffer: Buffer.from(html) });
  await load(`<script id="data" type="application/json">${JSON.stringify(data)}</script>`);
  await expect(review.locator("#distance")).toHaveText("0.00 mm");
  await expect(review.locator("#message")).toBeEmpty();
  await review.getByRole("button", { name: "Clear and restore example" }).click();
  await expect(review.locator("#message")).toContainText("Synthetic example");
  await expect(review.locator("#organs button")).toHaveText(["Heart", "Liver"]);
  await load("<script>document.title = 'untrusted'</script>");
  await expect(review.locator("#message")).toContainText("Could not load");
  await expect(review).toHaveTitle(/CT surface review/);
  await review.close();
  await expect(selector).toHaveValue("chest-ecg");
});

test("compare visible phase boundaries offline", async ({ page }) => {
  await page.goto("/human-holonomic-atlas/motion.html");
  await page.getByRole("link", { name: "Motion against phase masks" }).click();
  const boundary = { faces: 24, scored: 21, touches_edge: true };
  const model = (n: number) => ({
    forward: { mean_mm: n, p95_mm: n },
    reverse: { mean_mm: n, p95_mm: n },
    mean_mm: n,
    hd95_mm: n,
    held_out_mean_mm: n + 1,
  });
  const models = { unchanged: model(3), rigid: model(2), rigid_plus_local: model(1) };
  const report = {
    schema: "fluctara.motion.validation.v1", label: 2, margin_mm: 10, reference: "10",
    held_out: [1, 3], source: boundary, phases: { "30": { target: boundary, models } },
  };
  const read = () => page.getByLabel("Comparison JSON").setInputFiles({
    name: "private.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(report)),
  });
  await read();
  await expect(page.locator("#edge")).toContainText("image edge");
  await expect(page.locator("#result")).toContainText("1.000 mm lower");
  await page.locator("#metric").selectOption("held_out_mean_mm");
  await expect(page.locator("#rows td")).toHaveText(["4.000", "3.000", "2.000"]);
  models.rigid.mean_mm = 8;
  await read();
  await expect(page.locator("#message")).toContainText("Invalid comparison");
  await expect(page.locator("#review")).toBeHidden();
});

test("explore the synthetic scan comparison on narrow screens", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 680 });
  await page.goto("/human-holonomic-atlas/cohort.html");
  await expect(page.locator("#kind")).toContainText("Synthetic example");
  await expect(page.locator("#breakdown dd")).toHaveText(["4 / 6", "124", "1", "1"]);
  await expect(page.locator("#rows svg")).toHaveCount(4);
  await expect(page.locator("#rows .reason")).toHaveText(["Pose rejected", "Local fit rejected"]);
  for (const metric of ["p95", "rms", "max", "mean"]) {
    await page.locator("#metric").selectOption(metric);
    expect(await page.locator(".scroll").evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  }
  await expect(page.locator("#clear")).toBeHidden();
});

test("review a landmark cohort", async ({ page }) => {
  await page.goto("/human-holonomic-atlas/validation.html");
  await page.getByRole("link", { name: "Landmark error by scan pair" }).click();
  const rigid = { mean: 2, rms: 3, p95: 4, max: 5 };
  const report = {
    schema: "fluctara.motion.cohort.v1",
    fit_count: 32,
    unit: "mm",
    cases: [
      { points: 52, status: "ok", rigid, local: { ...rigid, mean: 1 } },
      { points: 42, status: "bound", rigid, local: null },
    ],
  };
  const read = (data: unknown = report) =>
    page.locator("#file").setInputFiles({
      name: "report.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(data)),
    });
  await read();
  await expect(page.locator("#source")).toContainText("1 of 2 pairs · 20");
  await expect(page.locator("#result")).toContainText("Lower in 1");
  await page.locator("#metric").selectOption("max");
  await expect(page.locator("#result")).toContainText("tied in 1");
  await page.locator("#clear").click();
  await expect(page.locator("#load")).toBeFocused();
  await expect(page.locator("#kind")).toContainText("Synthetic example");
  await expect(page.locator("#breakdown dd")).toHaveText(["4 / 6", "124", "1", "1"]);
  const declared = {
    ...report,
    schema: "fluctara.motion.cohort.v2",
    reference_modality: "optical",
    target_modality: "mri",
  };
  await read(declared);
  await expect(page.locator("#protocol")).toContainText("Optical → MRI");
  await expect(page.locator("#source")).toContainText("1 of 2 pairs · 20");
  await page.locator("#file").setInputFiles({
    name: "ambiguous.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(declared).replace('"mean":2', '"me\\u0061n":0,"mean":2')),
  });
  await expect(page.locator("#message")).toContainText("Invalid cohort");
  await expect(page.locator("#protocol")).toBeEmpty();
  await read(declared);
  await expect(page.locator("#protocol")).toContainText("Optical → MRI");
  const distance = 37500 * Math.sqrt(3);
  const extreme = { mean: distance, rms: distance, max: distance, p95: distance };
  await read({ ...declared, cases: [{ points: 33, status: "ok", rigid: extreme, local: extreme }] });
  await expect(page.locator("#blocked")).toContainText("Extreme residual");
  await expect(page.locator("#rows tr")).toContainText("64951.905");
  await read({ ...declared, subject: 1 });
  await expect(page.locator("#message")).toContainText("Invalid cohort");
  await expect(page.locator("#protocol")).toBeEmpty();
  await read();
  await expect(page.locator("#protocol")).toContainText("grouping unknown");
  rigid.max = 1;
  await read();
  await expect(page.locator("#message")).toContainText("Invalid cohort");
  await expect(page.locator("#review")).toBeHidden();
});

test("catalogue navigation keeps the reference volume mounted and returns keyboard focus", async ({ page }) => {
  const { map, scene } = await openDevices(page, [{
    device_type: "muse_2", category: "eeg", display_name: "Muse 2", sample_rate: 256, eeg_channels: [],
  }]);
  const ref = map.getByLabel("Reference anatomy");
  await ref.selectOption("male");
  const region = map.getByLabel("Atlas region");
  await region.selectOption("chest");
  const origin = page.getByRole("group", { name: "Map sites for Muse 2" })
    .getByRole("button", { name: "Head Motion IMU" });
  await origin.focus();
  await origin.press("Enter");
  const explorer = map.getByRole("group", { name: "Explore Muse 2" });
  await expect(explorer).toBeFocused();
  await expect(map.getByLabel("Inspect sensory site")).toHaveValue("head-motion");
  await expect(region).toHaveValue("selected");
  await expect(map.getByRole("button", { name: "Left camera view" })).toHaveAttribute("aria-pressed", "true");
  await expect(map.getByLabel("Cut depth from the front")).toHaveAttribute("aria-valuetext", "Full view");
  await region.selectOption("chest");
  await explorer.getByRole("button", { name: "Scalp EEG" }).click();
  await expect(region).toHaveValue("selected");
  await expect(map.getByLabel("Inspect sensory site")).toHaveValue("scalp-eeg");
  await expect(ref).toHaveValue("male");
  await expect(scene).toBeVisible();
  await explorer.getByRole("button", { name: "View 3D scene" }).click();
  await expect(scene.locator("canvas[tabindex]")).toBeFocused();
  await expect(scene).toBeInViewport({ ratio: 0.75 });
  await explorer.getByRole("button", { name: "Back to device" }).click();
  await expect(origin).toBeFocused();
});

test("round-trip every published calibration site through each reference skin", async ({ page }) => {
  test.slow();
  const profiles = JSON.parse(readFileSync("tests/fixtures/sensory/calibration-v1.json", "utf8"));
  const { map, scene } = await openDevices(page);
  const reference = map.getByLabel("Reference anatomy");
  const picker = map.getByLabel("Inspect sensory site");
  const inspect = map.getByRole("button", { name: "Inspect depth" });
  const info = map.locator(".atlas-calibration");
  const input = map.getByLabel("Calibration file");
  const reset = map.getByRole("button", { name: "Reset site" });
  const upload = (id: string, data = profiles[id]) => input.setInputFiles({
    name: "calibration.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(data)),
  });
  const models = ["bp3d", "female", "male"];
  expect(Object.keys(profiles).sort()).toEqual(models);
  for (const model of models) {
    await reference.selectOption(model);
    await expect(reference).toHaveValue(model, { timeout: 30000 });
    if (await inspect.getAttribute("aria-pressed") !== "true") await inspect.click();
    const sites = await picker.locator("option").evaluateAll(options =>
      options.map(option => ({ id: option.getAttribute("value")!, label: option.textContent! })),
    );
    expect(sites).toHaveLength(20);
    expect(sites.map(site => site.id)).toContain("surface-emg");
    const legacy = structuredClone(profiles[model]);
    delete legacy.sites["surface-emg"];
    await upload(model, legacy);
    await expect(info).toContainText("Restored sites · 19");
    await upload(model);
    await expect(info).toContainText("Restored sites · 20");
    for (const { id, label } of sites) {
      await picker.selectOption(id);
      await scene.scrollIntoViewIfNeeded();
      await expect(info).toContainText(label + " · ");
      await expect(info).toContainText("mm offset");
      await expect(reset).toBeEnabled();
    }
    // An incompatible import must preserve the complete active set.
    await upload(model === "male" ? "female" : "male");
    await expect(info).toContainText("No changes");
    const download = page.waitForEvent("download");
    await map.getByRole("button", { name: "Save calibration" }).click();
    const exported = JSON.parse(readFileSync(await (await download).path(), "utf8"));
    expect(exported).toEqual(profiles[model]);
  }
});

test("expand the live anatomy without losing the camera, probe or sensor", async ({ page }) => {
  test.slow();
  const { map, scene } = await openDevices(page);
  const expand = map.getByRole("button", { name: "Expand 3D" });
  const stage = page.getByRole("dialog", { name: "Expanded anatomy" });
  const canvas = scene.locator("canvas").last();
  const original = await canvas.elementHandle();
  await map.getByLabel("Reference anatomy").selectOption("male");
  await expect(map.getByRole("button", { name: "Compare female" })).toBeVisible();
  await expand.click();
  await expect(stage.getByText("Male · Human Reference Atlas")).toBeVisible();
  await expect(canvas).toBeFocused();
  await expect(canvas).toBeInViewport({ ratio: 0.99 });
  expect(await stage.evaluate((d) => d.scrollWidth <= d.clientWidth)).toBe(true);
  expect(await canvas.evaluate((c) => c.clientHeight / innerHeight)).toBeGreaterThan(0.5);
  const originalViewport = page.viewportSize();
  if (originalViewport) {
    for (const viewport of [
      { width: 320, height: 568 },
      { width: 544, height: 320 },
      { width: 568, height: 320 },
      { width: 844, height: 390 },
    ]) {
      await page.setViewportSize(viewport);
      await expect(stage.getByLabel("Atlas zoom")).toBeInViewport({ ratio: 0.99 });
      await expect(canvas).toBeInViewport({ ratio: 0.99 });
      expect(await stage.evaluate((d) => d.scrollWidth <= d.clientWidth)).toBe(true);
      expect(await canvas.evaluate((c) => c.clientHeight / innerHeight)).toBeGreaterThan(0.5);
    }
    await page.setViewportSize(originalViewport);
  }
  for (const side of ["Front", "Right", "Back", "Left"]) {
    const button = stage.getByRole("button", { name: side + " camera view" });
    await expect(button).toBeInViewport({ ratio: 0.99 });
    expect(await button.evaluate((b) => b.clientHeight)).toBeGreaterThanOrEqual(42);
  }
  await stage.getByLabel("Inspect sensory site").selectOption("chest-ecg");
  await stage.getByRole("button", { name: "Right camera view" }).click();
  await expect(stage.getByText("Yaw 90° · Tilt 0°")).toBeVisible();
  await stage.getByLabel("Atlas zoom").press("End");
  await stage.getByRole("button", { name: "Front camera view" }).click();
  await expect(stage.getByText("Yaw 0° · Tilt 0°")).toBeVisible();
  await expect(stage.getByLabel("Atlas zoom")).toHaveValue("200");
  await stage.getByLabel("Cut depth from the front").press("ArrowLeft");
  await canvas.press("ArrowRight");
  await canvas.press("Escape");
  await expect(stage).toBeHidden();
  await expect(expand).toBeFocused();
  expect(await canvas.evaluate((c, old) => c === old, original)).toBe(true);
  await expect(map.getByLabel("Inspect sensory site")).toHaveValue("chest-ecg");
  await expect(map.getByLabel("Cut depth from the front")).toHaveValue("23");
  await expect(map.getByText("Yaw 10° · Tilt 0°")).toBeVisible();
  await expect(map.locator(".thorax-layers").getByLabel("Atlas zoom")).toHaveValue("200");
  await map.getByRole("button", { name: "Inspect depth" }).click();
  await expand.click();
  await expect(stage.locator(".atlas-depth")).toBeVisible();
  await canvas.press("Escape");
  await expect(stage).toBeVisible();
  await expect(stage.locator(".atlas-depth")).toBeHidden();
  await stage.getByRole("button", { name: "Close view" }).click();
  await expect(expand).toBeFocused();
  await expect(map.locator(".volume-scene")).toHaveCount(1);
});

test("opening 3D reveals the complete inline scene and supports immediate keyboard rotation", async ({ page }) => {
  const { map, scene } = await openDevices(page, [], true);
  await expect(scene).toBeInViewport({ ratio: 0.99 });
  await expect(scene.locator("canvas").last()).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await expect(map.getByText("Yaw 10° · Tilt 0°")).toBeVisible();
  await map.getByRole("button", { name: "2D atlas" }).click();
  await page.setViewportSize({ width: 568, height: 320 });
  await map.getByRole("button", { name: "3D volume" }).click();
  await expect(scene).toBeInViewport({ ratio: 0.99 });
  expect((await scene.boundingBox())?.height).toBeGreaterThan(200);
});

test("resolve fine nerve edges from the live anatomy mesh", async ({ page }) => {
  const { map, scene } = await openDevices(page);
  await map.getByRole("button", { name: "Body atlas" }).click();
  const structures = map.getByLabel("Body structures");
  await expect(structures).toBeVisible();
  const canvas = scene.locator("canvas").first();
  await canvas.scrollIntoViewIfNeeded();
  // Inspect the original WebGL drawing buffer before the browser clears it for presentation.
  await canvas.evaluate((el: HTMLCanvasElement) => {
    const gl = el.getContext("webgl2")!;
    const observer = new MutationObserver(() => {
      const { width, height } = el;
      if (width * height <= 300000) return;
      const pixels = new Uint8Array(width * height * 4);
      gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
      let edges = 0;
      for (let i = 3; i < pixels.length; i += 4) {
        if (pixels[i] > 0 && pixels[i] < 255) edges++;
      }
      el.dataset.nerveEdges = String(edges);
      el.dataset.renderError = String(gl.getError());
      observer.disconnect();
    });
    observer.observe(el, { attributes: true, attributeFilter: ["width"] });
  });
  await structures.selectOption("limbs");
  await canvas.scrollIntoViewIfNeeded();
  await expect(canvas).toHaveAttribute("data-nerve-edges", /^[1-9]/);
  await expect(canvas).toHaveAttribute("data-render-error", "0");
  await expect(map.locator(".thorax-layers input:checked")).toHaveCount(20);
});

test("step through every feedback path inside expanded anatomy", async ({ page }) => {
  test.slow();
  await page.setViewportSize({ width: 320, height: 568 });
  const { map } = await openDevices(page);
  const loops = map.locator('[aria-label="Feedback loop overlay"] button');
  const stage = page.getByRole("dialog", { name: "Expanded anatomy" });
  const path = stage.getByRole("region", { name: "Illustrative feedback path" });
  const expand = map.getByRole("button", { name: "Expand 3D" });
  await expand.click();
  await expect(path).toBeHidden();
  await page.keyboard.press("Escape");
  for (let i = 1; i <= 5; i++) {
    await loops.nth(i).click();
    await expand.click();
    await expect(path.getByRole("button")).toHaveCount(3);
    expect(await stage.evaluate((d) => d.scrollWidth <= d.clientWidth)).toBe(true);
    for (const phase of ["Measure", "Decide", "Act"]) {
      const step = path.getByRole("button", { name: new RegExp("^" + phase) });
      await expect(step.locator("span")).not.toBeEmpty();
      await step.press("Enter");
      await expect(step).toHaveAttribute("aria-pressed", "true");
      await expect(step).toBeFocused();
    }
    await page.keyboard.press("Escape");
    await expect(map.getByLabel("Pathway phase").getByText("Act", { exact: true })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  }
});

test("keep the stock site marker separate from the section on the bundled body", async ({ page }) => {
  await page.goto("/human-holonomic-atlas/body.html#hra1/female/4252");
  await expect(page.locator("#woriginText")).toContainText("pink triangles");
  const marker = () => page.locator("#wtrack").evaluate((strip: HTMLCanvasElement) =>
    Array.from(strip.getContext("2d")!.getImageData(362, 91, 1, 1).data),
  );
  const pink = [255, 159, 207, 255];
  await page.locator("#wl").press("End");
  await expect(page.locator("#wi")).toHaveText("Section 165 / 165");
  expect(await marker()).toEqual(pink);
  await page.locator("#ws").selectOption("male");
  expect(await marker()).not.toEqual(pink);
  await page.locator("#wreturn").click();
  expect(await marker()).toEqual(pink);
});

test("open a link to a body section with that section on the screen of a phone", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  for (const link of ["#hra1/male/4000", "#structure/female/bladder"]) {
    await page.goto("about:blank");
    await page.goto(`/human-holonomic-atlas/body.html${link}`);
    // The browser scrolls by whole pixels, so a part of one may stay outside.
    await page.waitForFunction(() => {
      const picture = document.getElementById("wx")!.getBoundingClientRect();
      return (
        document.getElementById("wi")!.textContent !== "" &&
        picture.top >= 0 &&
        picture.bottom < window.innerHeight + 1
      );
    });
  }
});

test("shade only closed lung contours on the reference section", async ({ page }) => {
  await page.goto("/human-holonomic-atlas/body.html#structure/male/lungs");
  await expect(page.locator("#wname")).toContainText("Lungs");
  await page.locator("#wl").fill("36");
  const samples = await page.locator("#wx").evaluate((canvas: HTMLCanvasElement) => {
    const ctx = canvas.getContext("2d")!;
    const alpha = (x: number, y: number) => ctx.getImageData(x, y, 1, 1).data[3];
    return {
      open: alpha(339, 214),
      closed: alpha(419, 232),
      edge: alpha(376, 192),
    };
  });
  expect(samples.open).toBe(0);
  expect(samples.closed).toBeGreaterThan(0);
  expect(samples.closed).toBeLessThan(samples.edge);
  expect(samples.edge).toBeGreaterThanOrEqual(200);
  await expect(page.locator("#wopen")).toHaveText("Lungs · 3 open contours shown without fill.");
  await page.locator("#wl").fill("0");
  await expect(page.locator("#wopen")).toBeEmpty();
});

test("lead from a body section to the same structure on the 3D body", async ({ page }) => {
  await page.goto("/human-holonomic-atlas/body.html#structure/female/uterus");
  const model = page.getByRole("link", { name: "Show it on the 3D body" });
  await expect(model).toHaveAttribute("href", /:\/\/[^/]+\/devices#structure\/female\/uterus$/);
  await expect(page.locator("#wmissing")).toBeEmpty();
  await page.locator("#ws").selectOption("male");
  await expect(page.locator("#wmissing")).toHaveText(
    "The male reference has no structure “Uterus and cervix”. Shown: Heart, male reference.",
  );
  await expect(model).toHaveAttribute("href", /:\/\/[^/]+\/devices#structure\/male\/heart$/);
  await page.locator("#wo").selectOption("liver");
  await expect(page.locator("#wname")).toHaveText("Liver · what this atlas holds");
  await expect(model).toBeHidden();
});

test("keep the offline save link unavailable when the section file is missing", async ({ page }) => {
  await page.route("**/body-sections.js", (route) => route.abort());
  await page.goto("/human-holonomic-atlas/body.html#structure/male/liver");
  await expect(page.locator("#wstatus")).toContainText("Sections unavailable");
  await expect(page.locator("a[download][href]")).toHaveCount(0);
});

test("save the body sections as one page that opens without the application", async ({ context, page }, info) => {
  await page.goto("/human-holonomic-atlas/body.html#structure/male/liver");
  await expect(page.locator("#wi")).toContainText("/ 182");
  const origin = new URL(page.url()).origin;
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("link", { name: "Save sections offline" }).click(),
  ]);
  expect(download.suggestedFilename()).toBe("body.html");
  const saved = info.outputPath("body.html");
  await download.saveAs(saved);
  await context.setOffline(true);
  const problems: string[] = [];
  page.on("pageerror", (error) => problems.push(error.message));
  page.on("console", (message) => message.type() === "error" && problems.push(message.text()));
  page.on("request", (request) => request.url().startsWith("file:") || problems.push(request.url()));
  await page.goto(pathToFileURL(saved).href + "#structure/female/breasts");
  await expect(page.locator("#wname")).toHaveText("Breasts · what this atlas holds");
  await expect(page.locator("#wi")).toContainText("/ 165");
  await expect(page.locator("a[download]")).toHaveCount(0);
  await expect(page.locator(".atlas-menu a").first()).toHaveAttribute(
    "href",
    origin + "/human-holonomic-atlas/index.html",
  );
  await page.locator("#wo").selectOption("kidneys");
  await expect(page.locator("#wmodel")).toHaveAttribute("href", origin + "/devices#structure/female/kidneys");
  expect(problems).toEqual([]);
});

test("open the card of an organ from the bodies on the atlas overview", async ({ page }) => {
  await page.goto("/human-holonomic-atlas/index.html");
  const caption = page.locator("#structureName");
  const kidneys = await page.locator(".atlas-male a[href$='/kidneys'] path").boundingBox();
  if (kidneys === null) throw new Error("the drawing shows no kidneys");
  // The spine lies between the two kidneys, so aim at the left edge of the drawing.
  const [x, y] = [kidneys.x + kidneys.width * 0.12, kidneys.y + kidneys.height * 0.5];
  await page.mouse.move(x, y);
  await expect(caption).toHaveText("Kidneys");
  await page.mouse.click(x, y);
  await expect(page).toHaveURL(/\/human-holonomic-atlas\/body\.html#structure\/male\/kidneys$/);
  await expect(page.locator("#wname")).toHaveText("Kidneys · what this atlas holds");
  await expect(page.locator("#wshape")).toContainText("In 13 of 182 sections");
  await page.locator("#wo").selectOption("vessels");
  await page.getByRole("link", { name: "pig blood" }).click();
  await expect(page.locator("#fitLabel")).toHaveText("Blood · Conductivity");
});

test("follow Sensory section history without reloading the atlas", async ({ page }) => {
  await page.goto("/human-holonomic-atlas/body.html#hra1/female/4252");
  const height = page.locator("#wd");
  await expect(height).toContainText("4.8 mm below site");
  await page.locator("#wnext").click();
  await expect(height).toContainText("14.8 mm below site");
  await page.locator("#ws").selectOption("male");
  await expect(height).toContainText("Different reference");
  await page.locator("#wreturn").click();
  await expect(height).toContainText("4.8 mm below site");
  await page.evaluate(() => {
    location.hash = "hra1/male/4451";
  });
  await expect(page.locator("#ws")).toHaveValue("male");
  await expect(height).toContainText("4.9 mm below site");
  await page.goBack();
  await expect(height).toContainText("4.8 mm below site");
  await page.goForward();
  await expect(height).toContainText("4.9 mm below site");
  await page.evaluate(() => {
    location.hash = "hra1/scan/1";
  });
  await expect(page.locator("#worigin")).toBeHidden();
  await expect(height).not.toContainText("site");
});

test("annotate both feedback outputs without moving the controller across the body", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  const { map, scene } = await openDevices(page);
  await map.locator('[aria-label="Feedback loop overlay"] button').nth(4).click();
  await map.getByRole("button", { name: "Expand 3D" }).click();
  const stage = page.getByRole("dialog", { name: "Expanded anatomy" });
  const overlay = scene.locator("canvas").last();
  for (const view of ["Left", "Front"]) {
    await stage.getByRole("button", { name: view + " camera view" }).click();
    await expect.poll(() => overlay.evaluate((node: HTMLCanvasElement) => {
      const { width, height } = node;
      const data = node.getContext("2d")!.getImageData(0, 0, width, height).data;
      // Count the pale name rows, excluding the coloured role headings.
      return [0.04, 0.61].map((start, index) => {
        let last = -height;
        let count = 0;
        for (let y = 0; y < height; y++) {
          for (let x = Math.floor(width * start); x < width * (index ? 0.99 : 0.39); x++) {
            const k = (y * width + x) * 4;
            if (data[k] < 220 || data[k + 1] < 235 || data[k + 2] < 240 || data[k + 3] < 180)
              continue;
            if (y - last > 8 * width / node.clientWidth) count++;
            last = y;
            break;
          }
        }
        return count;
      });
    })).toEqual([1, 3]);
  }
});
