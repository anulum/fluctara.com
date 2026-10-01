// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Real browser, model, exact seed and SQL preference workflow
import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";

interface LocalSession { token: string; csrf: string; user: { id: string; email: string; display_name: string } }

async function openWorkspace(page: Page, account = 0, language = "en"): Promise<void> {
  const sessions = JSON.parse(readFileSync("output/playwright/neuron-model-real-state.json", "utf8")) as LocalSession[];
  const session = sessions[account];
  await page.context().addCookies([
    { name: "fl_access", value: session.token, domain: "127.0.0.1", path: "/", httpOnly: true, sameSite: "Strict" },
    { name: "fl_csrf", value: session.csrf, domain: "127.0.0.1", path: "/", sameSite: "Strict" },
  ]);
  await page.addInitScript(({ user, language }) => {
    localStorage.setItem("fluctara_user", JSON.stringify(user)); localStorage.setItem("fluctara_language", language);
  }, { user: session.user, language });
  await page.goto("/neuron-model");
  await expect(page.getByRole("button", { name: language === "sk" ? "Uložiť nastavenia" : "Save settings", exact: true })).toBeEnabled();
}

test("complete real model, save, replay, all comparisons, private export and deletion", async ({ page }) => {
  const violations: string[] = [];
  page.on("console", (message) => { if (message.type() === "error" && /Content Security Policy/.test(message.text())) violations.push(message.text()); });
  await openWorkspace(page);
  await page.getByLabel("Duration (s)", { exact: true }).fill("0.1");
  await page.getByLabel("Noise scale", { exact: true }).fill("0.3");
  await page.getByLabel("Replay seed", { exact: true }).fill("18446744073709551615");
  const simulationResponse = page.waitForResponse((response) => new URL(response.url()).pathname === "/api/v1/lif/simulate-entrainment" && response.status() === 200);
  await page.getByRole("button", { name: "Run simulation", exact: true }).click();
  const first = (await (await simulationResponse).json()).simulation;
  expect(first.seed_decimal).toBe("18446744073709551615");
  await expect(page.getByRole("heading", { name: "Single-run result" })).toBeVisible();
  await expect(page.getByText("18446744073709551615", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Save settings", exact: true }).click();
  await expect(page.getByText("Settings saved to your account.", { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("Replay seed", { exact: true })).toHaveValue("18446744073709551615");
  await expect(page.getByLabel("Noise scale", { exact: true })).toHaveValue("0.3");
  const replayResponse = page.waitForResponse((response) => response.url().includes("/lif/simulate-entrainment") && response.status() === 200);
  await page.getByRole("button", { name: "Run simulation", exact: true }).click();
  expect((await (await replayResponse).json()).simulation).toEqual(first);
  await page.getByLabel("Minimum (Hz)", { exact: true }).fill("2");
  await page.getByLabel("Maximum (Hz)", { exact: true }).fill("20");
  await page.getByLabel("Samples", { exact: true }).fill("5");
  await page.getByRole("button", { name: "Compare frequencies", exact: true }).click();
  await expect(page.getByRole("table", { name: "Actual frequency-grid points" }).getByRole("row")).toHaveCount(6);
  await page.getByRole("button", { name: "Compare five inputs", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Five fixed-input results" })).toBeVisible();
  const artifact = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download JSON", exact: true }).click();
  const download = await artifact;
  const path = await download.path(); expect(path).not.toBeNull();
  const exported = JSON.parse(readFileSync(path!, "utf8"));
  expect(exported.schema_version).toBe("fluctara.lif.export.v1");
  expect(exported.results.simulation.controls.seed).toBe("18446744073709551615");
  expect(exported.results.simulation.response.simulation.seed).toBe("18446744073709551615");
  expect(exported.results.sweep.controls).toEqual({ min_freq: 2, max_freq: 20, steps: 5 });
  expect(exported.results.bands.bands).toHaveLength(5);
  expect(exported.physiological_measurement).toBe(false);
  await page.screenshot({ path: `output/playwright/neuron-model-${test.info().project.name}.png`, fullPage: true });
  await page.getByRole("button", { name: "Delete saved settings", exact: true }).click();
  await expect(page.getByText("Saved settings deleted.", { exact: true })).toBeVisible();
  await page.reload(); await expect(page.getByLabel("Replay seed", { exact: true })).toHaveValue("0");
  expect(violations).toEqual([]);
});

test("the packaged App Router preserves client navigation and the actual error export", async ({ page }) => {
  const missingScripts: string[] = [];
  const runtimeErrors: string[] = [];
  page.on("response", (response) => {
    if (response.request().resourceType() === "script" && response.status() >= 400) missingScripts.push(new URL(response.url()).pathname);
  });
  page.on("pageerror", (error) => runtimeErrors.push(error.message));
  await openWorkspace(page);
  await page.getByRole("navigation", { name: "Primary" }).getByRole("link", { name: "Studio", exact: true }).click();
  await expect(page).toHaveURL(/\/studio\/?$/);
  await expect(page.getByRole("heading", { name: "Audio studio", exact: true })).toBeVisible();
  await page.getByRole("navigation", { name: "Primary" }).getByRole("link", { name: /Neuron model/ }).click();
  await expect(page.getByRole("heading", { name: "Single-neuron model", exact: true })).toBeVisible();
  const missing = await page.goto("/neuron-model-nonexistent-runtime-route");
  expect(missing!.status()).toBe(404);
  const exportedError = await page.goto("/404.html");
  expect(exportedError!.status()).toBe(200);
  await expect(page.getByText("This page could not be found.", { exact: true })).toBeVisible();
  await page.goto("/neuron-model");
  await expect(page.getByRole("button", { name: "Save settings", exact: true })).toBeEnabled();
  const worker = await page.request.get("/sw.js");
  expect(worker.status()).toBe(200);
  expect(await worker.text()).not.toMatch(/(?:framework|main)-[0-9a-f]{16}\.js/);
  expect(missingScripts).toEqual([]);
  expect(runtimeErrors).toEqual([]);
});

test("Slovak flow and a second account have independent actual preferences", async ({ page, browser }) => {
  await openWorkspace(page, 0, "sk");
  await expect(page.getByRole("heading", { name: "Model jedného neurónu", exact: true })).toBeVisible();
  await page.getByLabel("Semienko pre opakovanie", { exact: true }).fill("42");
  await page.getByRole("button", { name: "Uložiť nastavenia", exact: true }).click();
  await expect(page.getByText("Nastavenia sa uložili do vášho účtu.", { exact: true })).toBeVisible();
  const context = await browser.newContext({ baseURL: "http://127.0.0.1:3117" }); const other = await context.newPage();
  try {
    await openWorkspace(other, 1);
    await expect(other.getByLabel("Replay seed", { exact: true })).toHaveValue("0");
    const sessions = JSON.parse(readFileSync("output/playwright/neuron-model-real-state.json", "utf8")) as LocalSession[];
    const response = await context.request.get("http://127.0.0.1:3117/api/v1/lif/workspace", { headers: { Authorization: `Bearer ${sessions[1].token}` } });
    expect(response.status()).toBe(200); expect((await response.json()).preferences).toBeNull();
    await other.getByLabel("Replay seed", { exact: true }).fill("43");
    await other.getByRole("button", { name: "Save settings", exact: true }).click();
    await expect(other.getByText("Settings saved to your account.", { exact: true })).toBeVisible();
    await page.reload();
    await expect(page.getByLabel("Semienko pre opakovanie", { exact: true })).toHaveValue("42");
    await other.getByRole("button", { name: "Delete saved settings", exact: true }).click();
    await expect(other.getByText("Saved settings deleted.", { exact: true })).toBeVisible();
    await context.clearCookies(); await other.reload();
    await expect(other.getByRole("link", { name: "Sign in to open your workspace", exact: true })).toBeVisible();
    await expect(other.getByLabel("Replay seed", { exact: true })).toHaveCount(0);
  } finally { await context.close(); }
  await page.getByRole("button", { name: "Vymazať uložené nastavenia", exact: true }).click();
  await expect(page.getByText("Uložené nastavenia sa vymazali.", { exact: true })).toBeVisible();
});

test("keyboard entry preserves decimal controls and empty intermediate input", async ({ page }) => {
  await openWorkspace(page);
  const noise = page.getByLabel("Noise scale", { exact: true });
  await noise.fill("");
  await expect(noise).toHaveValue("");
  await noise.pressSequentially("0.25");
  await expect(noise).toHaveValue("0.25");
  await page.getByRole("button", { name: "Save settings", exact: true }).click();
  await expect(page.getByText("Settings saved to your account.", { exact: true })).toBeVisible();
  await page.reload(); await expect(noise).toHaveValue("0.25");
  await page.getByRole("button", { name: "Delete saved settings", exact: true }).click();
  await expect(page.getByText("Saved settings deleted.", { exact: true })).toBeVisible();
});

test("native cross-tab account observations discard the previous private workspace", async ({ page }) => {
  await openWorkspace(page);
  await page.getByLabel("Replay seed", { exact: true }).fill("42");
  await page.getByRole("button", { name: "Save settings", exact: true }).click();
  await expect(page.getByText("Settings saved to your account.", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Run simulation", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Single-run result" })).toBeVisible();
  const sessions = JSON.parse(readFileSync("output/playwright/neuron-model-real-state.json", "utf8")) as LocalSession[];
  const other = await page.context().newPage(); await other.goto("/neuron-model");
  async function switchAccount(account: number) {
    const session = sessions[account];
    await page.context().addCookies([
      { name: "fl_access", value: session.token, domain: "127.0.0.1", path: "/", httpOnly: true, sameSite: "Strict" },
      { name: "fl_csrf", value: session.csrf, domain: "127.0.0.1", path: "/", sameSite: "Strict" },
    ]);
    await other.evaluate(() => localStorage.setItem("fluctara.session-epoch.v1", JSON.stringify({ id: crypto.randomUUID(), session: crypto.randomUUID(), kind: "session" })));
    await expect(page.getByRole("button", { name: "Save settings", exact: true })).toBeEnabled();
  }
  try {
    await switchAccount(1);
    await expect(page.getByLabel("Replay seed", { exact: true })).toHaveValue("0");
    await expect(page.getByRole("heading", { name: "Single-run result" })).toHaveCount(0);
    await page.getByLabel("Replay seed", { exact: true }).fill("43");
    await page.getByRole("button", { name: "Save settings", exact: true }).click();
    await expect(page.getByText("Settings saved to your account.", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Delete saved settings", exact: true }).click();
    await expect(page.getByText("Saved settings deleted.", { exact: true })).toBeVisible();
    await switchAccount(0);
    await expect(page.getByLabel("Replay seed", { exact: true })).toHaveValue("42");
    await expect(page.getByRole("heading", { name: "Single-run result" })).toHaveCount(0);
    await page.getByRole("button", { name: "Delete saved settings", exact: true }).click();
    await expect(page.getByText("Saved settings deleted.", { exact: true })).toBeVisible();
  } finally { await other.close(); }
});
