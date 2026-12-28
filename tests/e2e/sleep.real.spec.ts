// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Reported journal

import { readFileSync, writeFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import policy from "../../config/web-baseline.json";
import { sleepMessages } from "../../src/lib/sleep/messages";
import { OFFLINE_VAULT_DB_NAME } from "../../src/lib/offline-vault";
import { SESSION_EPOCH_KEY } from "../../src/lib/session-transition";

interface Session { token: string; csrf: string; user: { id: string } }
/** Read only the owned disposable fixture's credentials; never include them in attachments. */
const sessions = () => JSON.parse(readFileSync("output/playwright/sleep-real-state.json", "utf8")) as Session[];
const m = sleepMessages("en");
const BUDGET_TEST = "keeps actual transfer, paint, load, layout and security within the existing fixed budgets";
/** Install actual cookie authentication without a synthetic response. */
async function install(page: Page, index: number) {
  const s = sessions()[index];
  await page.context().addCookies([{ name: "fl_access", value: s.token, domain: "127.0.0.1", path: "/", httpOnly: true, sameSite: "Strict" },
    { name: "fl_csrf", value: s.csrf, domain: "127.0.0.1", path: "/", sameSite: "Strict" }]);
  const consent = await page.request.post("/api/v1/privacy/consent", {
    headers: { "X-CSRF-Token": s.csrf },
    data: { purpose: "PUR-BIOMETRIC", granted: true },
  });
  expect(consent.ok()).toBe(true);
}
/** Await the admitted actual journal within the existing 15-second request contract, then its idle control. */
async function ready(page: Page) {
  await page.getByRole("region", { name: m.sleep, exact: true }).waitFor({ state: "visible" });
  await expect(page.getByRole("button", { name: m.refresh, exact: true })).toBeEnabled();
}
test.beforeEach(async ({ page }, info) => {
  await page.route("**/*", (route) => {
    if (new URL(route.request().url()).hostname !== "127.0.0.1") throw new Error("Journal qualification attempted an external request");
    return route.continue();
  });
  // Reserve a separate unused account for each viewport's cold budget case.
  const account = info.title === BUDGET_TEST ? (info.project.name === "desktop-real" ? 2 : 3) : 0;
  await install(page, account);
  const profile = await page.request.post("/api/v1/i18n/profiles", { headers: { "X-CSRF-Token": sessions()[account].csrf },
    data: { settings: { reduced_motion: true, high_contrast: true, dyslexia_friendly: true, font_scale: 1.25 } } });
  expect(profile.ok()).toBe(true);
  await page.addInitScript(() => localStorage.setItem("fluctara_accessibility", JSON.stringify({ reducedMotion: true, highContrast: true, dyslexiaFont: true, fontScale: 1.25 })));
});
test("discovers the complete recording workflow by keyboard, restores it and downloads actual private records", async ({ page }, info) => {
  const requests = new Set<string>();
  page.on("request", (request) => { const path = new URL(request.url()).pathname; if (path.startsWith("/api/v1/sleep/")) requests.add(request.method() + " " + path.replace(/\/[a-f0-9]{32}(?=\/|$)/g, "/{session_id}")); });
  await page.goto("/discover");
  const nav = page.getByRole("navigation", { name: "Primary" });
  await nav.getByText("Practice & lab", { exact: true }).focus(); await page.keyboard.press("Enter");
  await nav.getByRole("link", { name: /^Sleep journal/ }).focus(); await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/sleep\/?$/); await ready(page);
  await page.getByRole("combobox", { name: m.target, exact: true }).selectOption("n3");
  await page.getByRole("button", { name: m.startSleep, exact: true }).focus(); await page.keyboard.press("Enter"); await ready(page);
  const id = await page.getByRole("combobox", { name: m.chooseSleep, exact: true }).inputValue();
  await page.getByRole("combobox", { name: m.stage, exact: true }).selectOption("rem");
  await page.getByLabel(m.minutes, { exact: true }).fill("0");
  await page.getByRole("button", { name: m.append, exact: true }).click(); await ready(page);
  await page.getByRole("combobox", { name: m.stage, exact: true }).selectOption("n3");
  await page.getByLabel(m.minutes, { exact: true }).fill("12.5");
  await page.getByRole("button", { name: m.append, exact: true }).click(); await ready(page);
  await page.getByRole("button", { name: m.finishSleep, exact: true }).click(); await ready(page);
  await page.getByRole("combobox", { name: m.intent, exact: true }).selectOption("dream_recall");
  await page.getByRole("button", { name: m.startDream, exact: true }).click(); await ready(page);
  await page.getByRole("button", { name: m.cue, exact: true }).click(); await ready(page);
  await expect(page.getByRole("region", { name: m.dreams }).getByRole("status")).toContainText(m.noOutput);
  await page.getByLabel(m.narrative, { exact: true }).fill("Actual private lake. 🌙");
  await page.getByRole("button", { name: m.finishDream, exact: true }).click(); await ready(page);
  await page.getByRole("combobox", { name: m.chronotype, exact: true }).selectOption("evening");
  await page.getByLabel(m.wake, { exact: true }).fill("08:30"); await page.getByLabel(m.bedtime, { exact: true }).fill("00:30");
  await page.getByRole("button", { name: m.saveClock, exact: true }).click(); await ready(page);
  await page.getByRole("button", { name: m.recommend, exact: true }).click(); await ready(page);
  await expect(page.getByRole("article", { name: m.clockResult })).toContainText("0:00");
  await page.reload(); await ready(page);
  await page.getByRole("combobox", { name: m.chooseSleep, exact: true }).selectOption(id); await ready(page);
  await expect(page.getByText(m.history + " (2)", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: m.append, exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: m.export, exact: true }).scrollIntoViewIfNeeded();
  const exportGeometry = await page.getByRole("button", { name: m.export, exact: true }).evaluate((button) => {
    const rect = button.getBoundingClientRect(); const center = { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
    const style = getComputedStyle(button); const parent = button.parentElement!;
    return { overflow: [...document.querySelectorAll("body *")].filter((element) => element.getBoundingClientRect().right > document.documentElement.clientWidth + 1).map((element) => ({ tag: element.tagName, classes: element.className, rect: element.getBoundingClientRect().toJSON() })), clientWidth: document.documentElement.clientWidth, rect: rect.toJSON(), center, viewport: { width: innerWidth, height: innerHeight, scrollX, scrollY, visual: visualViewport ? { width: visualViewport.width, height: visualViewport.height, offsetTop: visualViewport.offsetTop, scale: visualViewport.scale } : null },
      style: { height: style.height, lineHeight: style.lineHeight, position: style.position, transform: style.transform }, hit: document.elementFromPoint(center.x, center.y)?.tagName,
      parent: parent.getBoundingClientRect().toJSON(), children: [...parent.children].map((child) => ({ tag: child.tagName, rect: child.getBoundingClientRect().toJSON() })) };
  });
  writeFileSync(info.outputPath("actual-export-geometry.json"), JSON.stringify(exportGeometry, null, 2) + "\n");
  const pending = page.waitForEvent("download"); await page.getByRole("button", { name: m.export, exact: true }).click();
  const download = await pending; expect(download.suggestedFilename()).toBe("fluctara-sleep-journal.json");
  try {
    const stream = await download.createReadStream(); expect(stream).not.toBeNull(); const parts: Buffer[] = [];
    for await (const part of stream!) parts.push(Buffer.from(part));
    const journal = JSON.parse(Buffer.concat(parts).toString("utf8")) as { account: string; sleep: unknown[]; dreams: unknown[] };
    expect(journal.account).toBe(sessions()[0].user.id);
    expect(journal.sleep).toEqual(expect.arrayContaining([expect.objectContaining({ session_id: id, total_deep_min: 12.5, total_rem_min: 0, sleep_score: null })]));
    expect(journal.dreams).toEqual(expect.arrayContaining([expect.objectContaining({ dream_report: "Actual private lake. 🌙", output_emitted: false })]));
  } finally { await download.delete(); }
  expect([...requests].sort()).toEqual([
    "GET /api/v1/sleep/circadian",
    "GET /api/v1/sleep/circadian/recommend",
    "GET /api/v1/sleep/dreams",
    "GET /api/v1/sleep/sessions",
    "GET /api/v1/sleep/sessions/{session_id}",
    "GET /api/v1/sleep/stages",
    "POST /api/v1/sleep/circadian/profile",
    "POST /api/v1/sleep/dreams/start",
    "POST /api/v1/sleep/dreams/{session_id}/cue",
    "POST /api/v1/sleep/dreams/{session_id}/stop",
    "POST /api/v1/sleep/sessions/start",
    "POST /api/v1/sleep/sessions/{session_id}/stage",
    "POST /api/v1/sleep/sessions/{session_id}/stop",
  ]);
  await expect(page.getByRole("link", { name: m.privacy, exact: true })).toHaveAttribute("href", "/privacy");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
});
test("reads back an actually materialised cancelled write and clears draft data on account/language/logout changes", async ({ page }) => {
  await page.goto("/sleep"); await ready(page);
  let saved = false, release!: () => void;
  const held = new Promise<void>((done) => { release = done; });
  await page.route("**/api/v1/sleep/sessions/start?*", async (route) => {
    const actual = await route.fetch(); saved = actual.ok(); await held;
    try { await route.fulfill({ response: actual }); } catch { /* The actual browser request was cancelled. */ }
  });
  await page.getByRole("button", { name: m.startSleep, exact: true }).click();
  await expect.poll(() => saved).toBe(true);
  await page.getByRole("button", { name: m.cancel, exact: true }).click(); release();
  await expect(page.getByRole("button", { name: m.startDream, exact: true })).toBeDisabled();
  await page.getByRole("button", { name: m.refresh, exact: true }).click(); await ready(page);
  await expect(page.getByRole("checkbox")).toBeEnabled(); await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: m.startDream, exact: true }).click(); await ready(page);
  await page.getByLabel(m.narrative, { exact: true }).fill("Private unsaved first account");
  await install(page, 1);
  await page.evaluate((key) => { const epoch = JSON.stringify({ id: crypto.randomUUID(), session: crypto.randomUUID(), kind: "session" }); localStorage.setItem(key, epoch); window.dispatchEvent(new StorageEvent("storage", { key, newValue: epoch })); }, SESSION_EPOCH_KEY);
  await expect(page.getByText(m.emptyDreams, { exact: true })).toBeVisible();
  await expect(page.getByRole("textbox", { name: m.narrative, exact: true })).toHaveCount(0);
  await expect(page.getByText("Private unsaved first account", { exact: true })).toHaveCount(0); await expect(page.getByText(m.unsaved, { exact: true })).toBeVisible();
  await page.addInitScript(() => localStorage.setItem("fluctara_language", "sk")); await page.reload();
  const sk = sleepMessages("sk"); await expect(page.getByRole("heading", { name: sk.title, exact: true })).toBeVisible();
  await expect(page.getByText(sk.emptyDreams, { exact: true })).toBeVisible();
  await page.context().clearCookies(); await page.goto("/sleep");
  await expect(page.getByRole("link", { name: sk.signIn, exact: true })).toBeVisible();
  await expect(page.getByRole("region", { name: sk.dreams })).toHaveCount(0);
});
test(BUDGET_TEST, async ({ page }, info) => {
  const account = await page.request.get("/api/v1/auth/me");
  expect(account.ok()).toBe(true);
  expect((await account.json()).preferences?.time_zone).toBeUndefined();
  const preferenceWrites: string[] = [];
  page.on("request", (request) => {
    if (new URL(request.url()).pathname === "/api/v1/auth/preferences") preferenceWrites.push(request.method());
  });
  await page.addInitScript(() => {
    localStorage.setItem("fluctara-theme", "light");
    localStorage.setItem("fluctara_accessibility", JSON.stringify({ reducedMotion: true, highContrast: true, dyslexiaFont: true, fontScale: 1.25 }));
    const state = { cls: 0, violations: [] as string[], shifts: [] as { value: number; fontSize: string; nodes: string[]; rectangles: unknown[] }[] }; Object.assign(window, { __sleepBudget: state });
    new PerformanceObserver((list) => { for (const entry of list.getEntries() as (PerformanceEntry & { value: number; hadRecentInput: boolean; sources?: { node?: Node; previousRect: DOMRectReadOnly; currentRect: DOMRectReadOnly }[] })[]) {
      if (!entry.hadRecentInput) { state.cls += entry.value; state.shifts.push({ value: entry.value, fontSize: document.documentElement.style.fontSize, rectangles: (entry.sources ?? []).map(({ previousRect, currentRect }) => ({ before: previousRect.toJSON(), after: currentRect.toJSON() })), nodes: (entry.sources ?? []).map(({ node }) => node instanceof Element ? node.tagName + "." + node.className : "unknown") }); }
    } }).observe({ type: "layout-shift", buffered: true });
    document.addEventListener("securitypolicyviolation", (event) => state.violations.push(event.violatedDirective + ":" + event.blockedURI));
  });
  await page.goto("/sleep"); await ready(page); await page.waitForTimeout(250);
  // Chromium can publish the paint entry after the controls become interactive.
  // Keep the original navigation clock, observation window and all budget checks.
  await page.waitForFunction(
    () => performance.getEntriesByName("first-contentful-paint", "paint").length > 0,
    undefined, { timeout: policy.budgets.browser.firstContentfulPaintMs },
  );
  const metrics = await page.evaluate(() => {
    const navigation = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming;
    const resources = performance.getEntriesByType("resource") as PerformanceResourceTiming[];
    const state = (window as typeof window & { __sleepBudget: { cls: number; violations: string[]; shifts: { value: number; fontSize: string; nodes: string[]; rectangles: unknown[] }[] } }).__sleepBudget;
    return { transferBytes: navigation.transferSize + resources.reduce((sum, item) => sum + item.transferSize, 0),
      firstContentfulPaintMs: performance.getEntriesByType("paint").find((item) => item.name === "first-contentful-paint")?.startTime ?? Infinity,
      loadMs: navigation.loadEventEnd, resourceCount: resources.length, cumulativeLayoutShift: state.cls, violations: state.violations, layoutShifts: state.shifts,
      appearance: { ...document.documentElement.dataset, fontSize: document.documentElement.style.fontSize },
      bootstrap: resources.filter((entry) => new URL(entry.name).pathname === "/ui-init.js").map((entry) => ({ responseEnd: entry.responseEnd })),
      fonts: ["--font-geist-sans", "--font-geist-mono"].map((name) => getComputedStyle(document.documentElement).getPropertyValue(name)) };
  });
  writeFileSync(info.outputPath("actual-sleep-resource-budget.json"), JSON.stringify(metrics, null, 2) + "\n");
  await info.attach("actual-sleep-resource-budget", { body: JSON.stringify(metrics), contentType: "application/json" });
  for (const [name, maximum] of Object.entries(policy.budgets.browser)) expect(metrics[name as keyof typeof policy.budgets.browser]).toBeLessThanOrEqual(maximum);
  expect(preferenceWrites).toEqual([]);
  expect(metrics.violations).toEqual([]);
  expect(metrics.appearance).toEqual(expect.objectContaining({ theme: "light", reduceMotion: "true", highContrast: "true", dyslexiaFont: "true", fontSize: "125%" }));
  expect(metrics.bootstrap).toHaveLength(1);
  expect(metrics.bootstrap[0].responseEnd).toBeLessThanOrEqual(metrics.firstContentfulPaintMs);
  expect(metrics.fonts.every((value) => value.trim().length > 0)).toBe(true);
  const response = await page.request.get("/sleep");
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
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
});

test("keeps the journal in place while a real offline vault deletion is blocked", async ({ page }) => {
  const holdingTab = await page.context().newPage();
  try {
    await holdingTab.goto("/robots.txt");
    await holdingTab.evaluate(async (name) => {
      await new Promise<void>((resolve, reject) => {
        const request = indexedDB.open(name);
        request.onsuccess = () => {
          const connection = request.result;
          // Hold a real open connection until this tab closes.
          window.addEventListener("pagehide", () => connection.close(), { once: true });
          resolve();
        };
        request.onerror = () => reject(request.error);
      });
    }, OFFLINE_VAULT_DB_NAME);
    await page.goto("/sleep");
    await ready(page);
    const alert = page.getByRole("alert").filter({ hasText: "Local browser offline vault" });
    const retry = alert.getByRole("button", { name: "Retry cleanup" });
    const header = page.locator("header").filter({ has: page.getByRole("navigation", { name: "Primary" }) });
    await expect(alert).toBeVisible();
    await expect(retry).toBeInViewport();
    await expect.poll(async () => (await header.boundingBox())?.y).toBe(0);
    await retry.click();
    await expect(retry).toBeEnabled();
    await holdingTab.close();
    await expect(alert).toHaveCount(0);
    await expect.poll(async () => (await header.boundingBox())?.y).toBe(0);
  } finally {
    await holdingTab.close();
  }
});

test.describe("continuous multi-slice sleep audio playback in Chromium", () => {
  test("advances automatically from slice 1 to slice 2 and actively plays slice 2 without synthetic EEG controls", async ({ page }) => {
    const renderedSlices: Array<{ offset: number; chunk: number; peakHeader: string | null }> = [];
    // A slice lasts one second here, so record what each one really played instead of catching it while it plays.
    await page.addInitScript(() => {
      const heard: Record<string, number> = {};
      (window as unknown as { heard: Record<string, number> }).heard = heard;
      const note = (event: Event) => {
        const el = event.target;
        if (!(el instanceof HTMLAudioElement) || el.played.length === 0) return;
        const src = el.getAttribute("src") ?? "";
        heard[src] = Math.max(heard[src] ?? 0, el.played.end(el.played.length - 1));
      };
      for (const type of ["timeupdate", "pause", "ended"]) document.addEventListener(type, note, true);
    });
    await page.route("**/api/v1/sleep/audio/render", async (route) => {
      const req = route.request();
      const body = JSON.parse(req.postData() ?? "{}") as Record<string, unknown>;
      if (body.session_type && body.session_type !== "tmr_cue") {
        // Shorten total session to 2.0 s across two 1.0 s slices while rendering real WAV audio from backend.
        const origOffset = Number(body.offset_seconds ?? 0);
        const mappedOffset = origOffset === 0 ? 0 : 1;
        const patched = { ...body, duration_seconds: 2, offset_seconds: mappedOffset, chunk_seconds: 1 };
        const response = await route.fetch({ postData: JSON.stringify(patched) });
        renderedSlices.push({
          offset: mappedOffset,
          chunk: 1,
          peakHeader: response.headers()["x-fluctara-sleep-peak-dbfs"] ?? null,
        });
        await route.fulfill({ response });
        return;
      }
      await route.continue();
    });

    await page.goto("/sleep");
    await ready(page);

    // Select core_sleep and start continuous slice playback.
    await page.getByLabel(m.audioMode).selectOption("core_sleep");
    await page.getByRole("button", { name: m.audioRender }).click();

    const audio = page.locator("audio");
    await expect(audio).toBeVisible();
    await expect(page.getByText(/#\d+ ·/)).toBeVisible();
    await expect(audio).toHaveAttribute("src", /^blob:/);

    // The player advances by itself, and Chromium plays the first two slices, each from its own source.
    await expect(page.getByText(/#([2-9]|\d{2,}) ·/)).toBeVisible();
    await expect.poll(
      () => page.evaluate(() => Object.entries((window as unknown as { heard: Record<string, number> }).heard)
        .filter(([src, seconds]) => src.startsWith("blob:") && seconds > 0.05).length),
    ).toBeGreaterThanOrEqual(2);
    expect(renderedSlices.length).toBeGreaterThanOrEqual(2);
    expect(renderedSlices[0].peakHeader).toBe("-11.06");

    await page.getByRole("button", { name: m.audioStop }).click();
    await expect(audio).toHaveCount(0);

    // Create a gated_eeg TMR plan and confirm production UI shows honest live-EEG notice without synthetic buttons.
    await page.getByRole("button", { name: m.tmrNewPlan }).click();
    await page.getByLabel(m.tmrTopic).fill("Chromium live-EEG boundary check");
    await page.getByRole("button", { name: m.tmrCreatePlan }).click();
    await expect(page.getByText(m.tmrGatedRequiresLiveEeg)).toBeVisible();
    await expect(page.getByRole("button", { name: /Evaluate N2\/N3/i })).toHaveCount(0);
    await page.getByRole("button", { name: m.tmrDeletePlan }).click();
  });
});
