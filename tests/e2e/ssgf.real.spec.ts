// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Exported geometry route, exact native replay and resource budgets
import { readFileSync, writeFileSync } from "node:fs";
import { expect, test, type Page, type Download } from "@playwright/test";
import policy from "../../config/web-baseline.json";
import { ssgfMessages } from "../../src/lib/ssgf/messages";
import { SESSION_EPOCH_KEY } from "../../src/lib/session-transition";

interface Session { token: string; csrf: string; user: { id: string; email: string; display_name: string } }
const sessions = () => JSON.parse(readFileSync("output/playwright/ssgf-real-state.json", "utf8")) as Session[];
const native = process.env.FLUCTARA_SSGF_NATIVE_EXPECTED !== "false";
const m = ssgfMessages("en");
async function install(page: Page, account: number) {
  const session = sessions()[account];
  await page.context().addCookies([
    { name: "fl_access", value: session.token, domain: "127.0.0.1", path: "/", httpOnly: true, sameSite: "Strict" },
    { name: "fl_csrf", value: session.csrf, domain: "127.0.0.1", path: "/", sameSite: "Strict" },
  ]);
}
async function open(page: Page, path = "/ssgf", account = 0, language = "en") {
  await install(page, account);
  await page.addInitScript(({ language }) => localStorage.setItem("fluctara_language", language), { language });
  await page.goto(path);
}
async function json(download: Download): Promise<Record<string, unknown>> {
  try {
    const input = await download.createReadStream(); expect(input).not.toBeNull();
    const chunks: Buffer[] = [];
    for await (const chunk of input!) chunks.push(Buffer.from(chunk));
    return JSON.parse(Buffer.concat(chunks).toString("utf8")) as Record<string, unknown>;
  } finally { await download.delete(); }
}
async function exported(page: Page, scope: "account-rest" | "connection-stream") {
  await page.getByLabel(m.exportScope).selectOption(scope);
  const pending = page.waitForEvent("download");
  await page.getByRole("button", { name: m.export, exact: true }).click();
  const file = await pending;
  expect(file.suggestedFilename()).toBe("fluctara-ssgf-" + scope + ".json");
  return json(file);
}
test.beforeEach(async ({ page }) => {
  await page.route("**/*", (route) => {
    if (new URL(route.request().url()).hostname !== "127.0.0.1") throw new Error("Geometry qualification attempted an external request");
    return route.continue();
  });
});

if (native) {
  test("discovers the lab by keyboard, runs both actual native lifetimes and replays private exported settings", async ({ page }) => {
    const requests = new Set<string>(), commands: string[] = [];
    page.on("request", (request) => {
      const path = new URL(request.url()).pathname;
      if (path.startsWith("/api/v1/ssgf/")) requests.add(request.method() + " " + path);
    });
    page.on("websocket", (socket) => socket.on("framesent", ({ payload }) => commands.push(String(payload))));
    await open(page, "/discover");
    const nav = page.getByRole("navigation", { name: "Primary" });
    await nav.getByText("Practice & lab", { exact: true }).focus(); await page.keyboard.press("Enter");
    await nav.getByRole("link", { name: /^Geometry lab/ }).focus(); await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/ssgf\/?$/);
    await expect(page.getByRole("button", { name: m.save, exact: true })).toBeEnabled();
    await page.getByLabel(m.seed, { exact: true }).fill("18446744073709551615");
    await page.getByLabel(m.micro, { exact: true }).fill("2");
    await page.getByLabel(m.outer, { exact: true }).fill("2");
    const rest = page.getByRole("region", { name: m.rest, exact: true });
    const stream = page.getByRole("region", { name: m.stream, exact: true });
    await rest.getByRole("button", { name: m.initialise, exact: true }).click();
    await expect(rest.getByText(/Completed cycles: 0/)).toBeVisible();
    await rest.getByRole("button", { name: m.step, exact: true }).click();
    await expect(rest.getByText(/Completed cycles: 2/)).toBeVisible();
    await rest.getByRole("button", { name: m.state, exact: true }).click();
    await expect(rest.getByRole("button", { name: m.audio, exact: true })).toBeEnabled();
    await rest.getByRole("button", { name: m.audio, exact: true }).click();
    await expect(rest.locator("dl > div")).toHaveCount(17);
    await page.getByRole("button", { name: m.save, exact: true }).click();
    await expect(page.getByText(m.notices.saved, { exact: true })).toBeVisible();
    const original = await exported(page, "account-rest");
    expect(original).toMatchObject({ schema_version: "fluctara.ssgf.observation.v1", implementation: "compiled-rust",
      initialisation: { seed_decimal: "18446744073709551615" }, physiological_measurement: false, emitted_audio: false, geometry_persisted: false });
    expect(JSON.stringify(original)).not.toContain(sessions()[0].user.id);
    await stream.getByRole("button", { name: m.connect, exact: true }).click();
    await stream.getByRole("button", { name: m.initialise, exact: true }).click();
    await expect(stream.getByText(/Completed cycles: 0/)).toBeVisible();
    await stream.getByRole("button", { name: m.step, exact: true }).click();
    await expect(stream.getByText(/Completed cycles: 2/)).toBeVisible();
    await stream.getByRole("button", { name: m.audio, exact: true }).click();
    await expect(stream.getByRole("button", { name: m.reset, exact: true })).toBeEnabled();
    expect(await exported(page, "connection-stream")).toEqual({ ...original, scope: "connection-stream" });
    await stream.getByRole("button", { name: m.reset, exact: true }).click();
    await expect(stream.getByRole("table")).toHaveCount(0);
    await stream.getByRole("button", { name: m.disconnect, exact: true }).click();
    await page.reload();
    await expect(page.getByLabel(m.seed, { exact: true })).toHaveValue("18446744073709551615");
    await rest.getByRole("button", { name: m.initialise, exact: true }).click();
    await expect(rest.getByText(/Completed cycles: 0/)).toBeVisible();
    await rest.getByRole("button", { name: m.step, exact: true }).click();
    await expect(rest.getByText(/Completed cycles: 2/)).toBeVisible();
    expect(await exported(page, "account-rest")).toEqual(original);
    await page.getByRole("button", { name: m.remove, exact: true }).click();
    await expect(page.getByText(m.notices.removed, { exact: true })).toBeVisible();
    await rest.getByRole("button", { name: m.reset, exact: true }).click();
    await expect(rest.getByRole("table")).toHaveCount(0);
    expect([...requests]).toEqual(expect.arrayContaining([
      "POST /api/v1/ssgf/init", "POST /api/v1/ssgf/step", "GET /api/v1/ssgf/state",
      "GET /api/v1/ssgf/audio", "POST /api/v1/ssgf/reset", "GET /api/v1/ssgf/workspace",
      "PUT /api/v1/ssgf/workspace", "DELETE /api/v1/ssgf/workspace",
    ]));
    expect(commands.some((payload) => payload.includes('"seed":18446744073709551615'))).toBe(true);
    for (const action of ["init", "step", "audio", "reset"]) expect(commands.some((payload) => payload.includes('"action":"' + action + '"'))).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });

  test("clears private draft and connection on actual account change, with Slovak and anonymous states", async ({ page }) => {
    let socketsClosed = 0;
    page.on("websocket", (socket) => socket.on("close", () => { socketsClosed += 1; }));
    await open(page);
    await expect(page.getByRole("button", { name: m.save, exact: true })).toBeEnabled();
    await page.getByLabel(m.seed, { exact: true }).fill("9007199254740993");
    await page.getByRole("button", { name: m.save, exact: true }).click();
    await expect(page.getByText(m.notices.saved, { exact: true })).toBeVisible();
    const stream = page.getByRole("region", { name: m.stream, exact: true });
    await stream.getByRole("button", { name: m.connect, exact: true }).click();
    await stream.getByRole("button", { name: m.initialise, exact: true }).click();
    await expect(stream.getByText(/Completed cycles: 0/)).toBeVisible();
    await page.getByLabel(m.seed, { exact: true }).fill("3");
    await install(page, 1);
    await page.evaluate((key) => {
      const epoch = JSON.stringify({ id: crypto.randomUUID(), session: crypto.randomUUID(), kind: "session" });
      localStorage.setItem(key, epoch); window.dispatchEvent(new StorageEvent("storage", { key, newValue: epoch }));
    }, SESSION_EPOCH_KEY);
    await expect(page.getByLabel(m.seed, { exact: true })).toHaveValue("42");
    await expect.poll(() => socketsClosed).toBeGreaterThan(0);
    await page.addInitScript(() => localStorage.setItem("fluctara_language", "sk"));
    await page.reload(); const sk = ssgfMessages("sk");
    await expect(page.getByRole("heading", { name: sk.title, exact: true })).toBeVisible();
    await expect(page.getByLabel(sk.seed, { exact: true })).toHaveValue("42");
    await page.context().clearCookies();
    await page.goto("/ssgf");
    await expect(page.getByRole("link", { name: sk.signIn, exact: true })).toBeVisible();
    await expect(page.getByLabel(sk.seed, { exact: true })).toHaveCount(0);
  });
} else {
  test("keeps actual saved controls while REST and socket correctly refuse absent compiled execution", async ({ page }) => {
    await open(page);
    await expect(page.getByRole("button", { name: m.save, exact: true })).toBeEnabled();
    await page.getByLabel(m.seed, { exact: true }).fill("18446744073709551615");
    await page.getByRole("button", { name: m.save, exact: true }).click();
    await expect(page.getByText(m.notices.saved, { exact: true })).toBeVisible();
    const rest = page.getByRole("region", { name: m.rest, exact: true });
    await rest.getByRole("button", { name: m.initialise, exact: true }).click();
    await expect(page.getByText(m.notices.nativeUnavailable, { exact: true })).toBeVisible();
    const stream = page.getByRole("region", { name: m.stream, exact: true });
    await stream.getByRole("button", { name: m.connect, exact: true }).click();
    await stream.getByRole("button", { name: m.initialise, exact: true }).click();
    await expect(page.getByText(m.notices.nativeUnavailable, { exact: true })).toBeVisible();
    await expect(page.getByRole("table")).toHaveCount(0);
    await expect(page.getByRole("button", { name: m.export, exact: true })).toBeDisabled();
    await page.reload();
    await expect(page.getByLabel(m.seed, { exact: true })).toHaveValue("18446744073709551615");
  });
}

test("stays within existing real-browser resource and layout budgets with production headers", async ({ page }, info) => {
  await page.addInitScript(() => {
    const state = { cls: 0, violations: [] as string[] };
    Object.assign(window, { __ssgfBudget: state });
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries() as (PerformanceEntry & { value: number; hadRecentInput: boolean })[]) {
        if (!entry.hadRecentInput) state.cls += entry.value;
      }
    }).observe({ type: "layout-shift", buffered: true });
    document.addEventListener("securitypolicyviolation", (event) => state.violations.push(event.violatedDirective + ":" + event.blockedURI));
  });
  await open(page);
  await expect(page.getByRole("button", { name: m.save, exact: true })).toBeEnabled();
  await page.waitForTimeout(250);
  const metrics = await page.evaluate(() => {
    const navigation = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming;
    const resources = performance.getEntriesByType("resource") as PerformanceResourceTiming[];
    const state = (window as typeof window & { __ssgfBudget: { cls: number; violations: string[] } }).__ssgfBudget;
    return { transferBytes: navigation.transferSize + resources.reduce((sum, item) => sum + item.transferSize, 0),
      firstContentfulPaintMs: performance.getEntriesByType("paint").find((item) => item.name === "first-contentful-paint")?.startTime ?? Infinity,
      loadMs: navigation.loadEventEnd, resourceCount: resources.length, cumulativeLayoutShift: state.cls, violations: state.violations,
      resources: resources.map((item) => ({ path: new URL(item.name).pathname, transferBytes: item.transferSize, encodedBytes: item.encodedBodySize, decodedBytes: item.decodedBodySize })) };
  });
  await info.attach("actual-geometry-resource-budget", { body: JSON.stringify(metrics, null, 2), contentType: "application/json" });
  writeFileSync(info.outputPath("actual-geometry-resource-budget.json"), JSON.stringify(metrics, null, 2) + "\n");
  for (const [name, maximum] of Object.entries(policy.budgets.browser)) expect(metrics[name as keyof typeof policy.budgets.browser]).toBeLessThanOrEqual(maximum);
  expect(metrics.violations).toEqual([]);
  const response = await page.request.get("/ssgf");
  for (const [name, value] of Object.entries(policy.securityHeaders)) {
    if (name === "Content-Security-Policy") {
      const csp = response.headers()["content-security-policy"] ?? "";
      const scriptSrc = csp.split(";").map((d) => d.trim()).find((d) => d.startsWith("script-src ")) ?? "";
      expect(scriptSrc).toContain("script-src 'self' 'wasm-unsafe-eval'");
      expect(scriptSrc).not.toContain("'unsafe-inline'");
      expect(csp).toContain("require-trusted-types-for 'script'");
    } else {
      expect(response.headers()[name.toLowerCase()]).toBe(value);
    }
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
