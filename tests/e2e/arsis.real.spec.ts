// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Exported actual catalogue, playback, reporting and private account journeys
import { readFileSync } from "node:fs";
import { expect, test, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { arsisMessages } from "../../src/lib/arsis/messages";

interface LocalSession { token: string; csrf: string; password?: string; user: { id: string; email: string; display_name: string } }
const sessions = () => JSON.parse(readFileSync("output/playwright/arsis-real-state.json", "utf8")) as LocalSession[];
async function install(page: Page, account: number) {
  const session = sessions()[account];
  await page.context().addCookies([
    { name: "fl_access", value: session.token, domain: "127.0.0.1", path: "/", httpOnly: true, sameSite: "Strict" },
    { name: "fl_csrf", value: session.csrf, domain: "127.0.0.1", path: "/", sameSite: "Strict" },
  ]);
}
async function open(page: Page, account = 0, language = "en") {
  await install(page, account);
  await page.addInitScript(({ user, language }) => { localStorage.setItem("fluctara_user", JSON.stringify(user)); localStorage.setItem("fluctara_language", language); }, { user: sessions()[account].user, language });
  await page.goto("/arsis"); await expect(page.getByRole("button", { name: arsisMessages(language).save, exact: true })).toBeEnabled();
}
async function history(page: Page, account: number) {
  const response = await page.request.get(`/api/v1/arsis/user/${sessions()[account].user.id}/stats`);
  expect(response.status()).toBe(200); return response.json();
}

test("restores preferences, plays the declared tone and records only explicitly submitted personal feedback", async ({ page }) => {
  const m = arsisMessages("en"), errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => { if (message.type() === "error" && /Content Security Policy/.test(message.text())) errors.push(message.text()); });
  await open(page); const before = await history(page, 0);
  await page.getByRole("checkbox", { name: m.focus, exact: true }).check();
  await page.getByLabel(m.morning_goal, { exact: true }).selectOption("focus");
  await page.getByRole("button", { name: m.save, exact: true }).click(); await expect(page.getByText(m.saved, { exact: true })).toBeVisible();
  await page.reload(); await expect(page.getByRole("checkbox", { name: m.focus, exact: true })).toBeChecked();
  await expect(page.getByLabel(m.morning_goal, { exact: true })).toHaveValue("focus");
  await page.getByLabel(m.goal, { exact: true }).selectOption("focus"); await page.getByRole("button", { name: m.choose, exact: true }).click();
  const recommendations = page.getByRole("region", { name: m.suggestions, exact: true });
  await recommendations.getByRole("button", { name: m.select, exact: true }).first().click();
  const playback = page.getByRole("region", { name: m.playback, exact: true });
  await playback.getByLabel(m.minutes, { exact: true }).fill("1"); await playback.getByRole("button", { name: m.play, exact: true }).click();
  await expect(playback.getByRole("button", { name: m.pause, exact: true })).toBeEnabled();
  await expect(playback.getByLabel(m.seek, { exact: true })).not.toHaveValue("0");
  await playback.getByRole("button", { name: m.pause, exact: true }).click(); await playback.getByRole("button", { name: m.resume, exact: true }).click();
  await playback.getByRole("button", { name: m.stop, exact: true }).click();
  expect((await history(page, 0)).total_sessions).toBe(before.total_sessions);
  const report = page.getByRole("region", { name: m.report, exact: true });
  await report.getByLabel(m.minutes, { exact: true }).fill("1"); await report.getByRole("button", { name: m.record, exact: true }).click();
  await expect(page.getByText(m.recorded, { exact: true })).toBeVisible();
  await report.getByLabel(m.rating, { exact: true }).selectOption("0"); await report.getByRole("button", { name: m.rate, exact: true }).click();
  await expect(page.getByText(m.rated, { exact: true })).toBeVisible(); const after = await history(page, 0);
  expect(after.total_sessions).toBe(before.total_sessions + 1); expect(after.score_summaries.user_rating.mean).toBe(0); expect(after.score_summaries.session_evs.mean).toBeNull();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: `output/playwright/arsis-${test.info().project.name}.png`, fullPage: true }); expect(errors).toEqual([]);
});

test("Slovak navigation, keyboard settings and a native foreign account transition tear down private playback", async ({ page }) => {
  const sk = arsisMessages("sk"); await open(page, 1, "sk");
  await expect(page.getByRole("heading", { name: sk.title, exact: true })).toBeVisible();
  await page.getByRole("checkbox", { name: sk.sleep, exact: true }).check();
  await page.getByRole("button", { name: sk.save, exact: true }).press("Enter"); await expect(page.getByText(sk.saved, { exact: true })).toBeVisible();
  await page.getByText(sk.catalogue, { exact: true }).click(); const catalogue = page.getByText(sk.catalogue, { exact: true }).locator("..");
  await catalogue.getByRole("button", { name: sk.select, exact: true }).first().click();
  const playback = page.getByRole("region", { name: sk.playback, exact: true });
  await playback.getByLabel(sk.minutes, { exact: true }).fill("1"); await playback.getByRole("button", { name: sk.play, exact: true }).click(); await expect(playback.getByRole("button", { name: sk.pause, exact: true })).toBeEnabled();
  const other = await page.context().newPage(); await other.goto("/arsis");
  try {
    await install(page, 0);
    await other.evaluate(() => localStorage.setItem("fluctara.session-epoch.v1", JSON.stringify({ id: crypto.randomUUID(), session: crypto.randomUUID(), kind: "session" })));
    await expect(page.getByRole("button", { name: sk.save, exact: true })).toBeEnabled();
    await expect(page.getByRole("region", { name: sk.playback, exact: true })).toHaveCount(0);
    await expect(page.getByRole("checkbox", { name: sk.focus, exact: true })).toBeChecked();
    await page.getByRole("navigation", { name: "Primary" }).getByText("Tvorba a objavovanie", { exact: true }).click();
    await page.getByRole("navigation", { name: "Primary" }).getByRole("link", { name: "Štúdio", exact: true }).click();
    await expect(page).toHaveURL(/\/studio\/?$/);
    await page.getByRole("navigation", { name: "Primary" }).getByRole("link", { name: "Návrhy ARSIS", exact: true }).click();
    await expect(page.getByRole("heading", { name: sk.title, exact: true })).toBeVisible();
  } finally { await other.close(); }
});

test("actual read failure and duration refusal remain recoverable without fabricated output", async ({ page }) => {
  // The first two accounts have Pro plans. The third has a 20-minute Free limit.
  const m = arsisMessages("en");
  await open(page, 2);
  await page.route("**/api/v1/arsis/status", (route) => route.abort("failed"));
  await page.getByRole("button", { name: m.refresh, exact: true }).click(); await expect(page.getByText(m.failed, { exact: true })).toBeVisible();
  await page.unroute("**/api/v1/arsis/status"); await page.getByRole("button", { name: m.refresh, exact: true }).click();
  await expect(page.getByRole("button", { name: m.save, exact: true })).toBeEnabled();
  await page.getByText(m.catalogue, { exact: true }).click(); await page.getByText(m.catalogue, { exact: true }).locator("..").getByRole("button", { name: m.select, exact: true }).first().click();
  const playback = page.getByRole("region", { name: m.playback, exact: true });
  await playback.getByLabel(m.minutes, { exact: true }).fill("60");
  const admission = page.waitForResponse("**/api/v1/membership/listening/admissions");
  await playback.getByRole("button", { name: m.play, exact: true }).click();
  const refusal = await admission;
  expect(refusal.request().postDataJSON()).toMatchObject({ duration_s: 3600 });
  expect(refusal.status()).toBe(409);
  expect(await refusal.json()).toMatchObject({ detail: "Session duration exceeds the plan limit" });
  await expect(playback.getByText(m.playbackFailed, { exact: true })).toBeVisible();
  await expect(playback.getByRole("button", { name: m.pause, exact: true })).toHaveCount(0);
  await playback.getByRole("button", { name: m.stop, exact: true }).click(); await expect(playback.getByLabel(m.minutes, { exact: true })).toBeEnabled();
});


const SESSION_EPOCH_STORAGE = "fluctara.session-epoch.v1";
const SESSION_LOCK_NAME = "fluctara:session-transition";

async function fixtureContext(
  browser: Browser,
  baseURL: string,
  account: LocalSession,
): Promise<BrowserContext> {
  const ctx = await browser.newContext({
    baseURL,
    timezoneId: "Asia/Tokyo",
    locale: "en-US",
    serviceWorkers: "block",
  });
  await ctx.addCookies([
    { name: "fl_access", value: account.token, url: baseURL, httpOnly: true, sameSite: "Strict" },
    { name: "fl_csrf", value: account.csrf, url: baseURL, sameSite: "Strict" },
  ]);
  return ctx;
}

async function loginContext(
  browser: Browser,
  baseURL: string,
  account: LocalSession,
): Promise<BrowserContext> {
  const ctx = await browser.newContext({
    baseURL,
    timezoneId: "Asia/Tokyo",
    locale: "en-US",
    serviceWorkers: "block",
  });
  expect(account.password).toBeTruthy();
  const res = await ctx.request.post("/api/v1/auth/login", {
    data: { email: account.user.email, password: account.password },
  });
  expect(res.status()).toBe(200);
  expect((await res.json()).user.id).toBe(account.user.id);
  return ctx;
}

async function csrfCookie(ctx: BrowserContext, baseURL: string): Promise<string> {
  const found = (await ctx.cookies(baseURL)).find((cookie) => cookie.name === "fl_csrf");
  expect(found?.value).toBeTruthy();
  return found!.value;
}

async function seedPreferences(
  ctx: BrowserContext,
  baseURL: string,
  zone: string,
  theme: string,
): Promise<void> {
  const res = await ctx.request.patch("/api/v1/auth/preferences", {
    headers: { "X-CSRF-Token": await csrfCookie(ctx, baseURL), Origin: baseURL },
    data: { preferences: { time_zone: zone, theme } },
  });
  expect(res.status()).toBe(200);
}

async function readAccountPreferences(
  ctx: BrowserContext,
): Promise<{ id: string; preferences: Record<string, unknown> }> {
  const res = await ctx.request.get("/api/v1/auth/me");
  expect(res.status()).toBe(200);
  return (await res.json()) as { id: string; preferences: Record<string, unknown> };
}

async function pendingSessionLocks(page: Page): Promise<number> {
  return page.evaluate(
    async (key) =>
      ((await navigator.locks.query()).pending ?? []).filter((l) => l.name === key).length,
    SESSION_LOCK_NAME,
  );
}

test("expiring access cookie shares one locked preference refresh across two real tabs on the same lineage", async ({
  browser,
}) => {
  // Chromium treats http://localhost as a trustworthy origin for Secure+SameSite cookies and Web Locks.
  const origin = "http://localhost:3117";
  const account = sessions()[2];
  const ctx = await loginContext(browser, origin, account);
  try {
    await seedPreferences(ctx, origin, "America/New_York", "expiry-owner");
    const settings = await ctx.newPage();
    await settings.goto("/language", { waitUntil: "domcontentloaded" });
    const tzSelect = settings.getByLabel("Time zone", { exact: true });
    const applyBtn = settings.getByRole("button", { name: "Apply time zone", exact: true });
    await expect(tzSelect).toHaveValue("America/New_York");

    const locker = await ctx.newPage();
    await locker.goto("/robots.txt", { waitUntil: "domcontentloaded" });
    expect(await locker.evaluate(() => Boolean(navigator.locks))).toBe(true);

    const initialEpoch = await settings.evaluate(
      (key) => localStorage.getItem(key),
      SESSION_EPOCH_STORAGE,
    );
    const refreshRequests: string[] = [];
    let releaseFirstRefresh!: () => void;
    let markFirstRefreshStarted!: () => void;
    const firstRefreshStarted = new Promise<void>((resolve) => {
      markFirstRefreshStarted = resolve;
    });
    const allowFirstRefresh = new Promise<void>((resolve) => {
      releaseFirstRefresh = resolve;
    });

    await ctx.route("**/api/v1/auth/refresh", async (route) => {
      refreshRequests.push(route.request().method());
      if (refreshRequests.length === 1) {
        markFirstRefreshStarted();
        await allowFirstRefresh;
      }
      await route.continue();
    });

    const patchStatuses: number[] = [];
    settings.on("response", (response) => {
      const req = response.request();
      if (new URL(req.url()).pathname === "/api/v1/auth/preferences" && req.method() === "PATCH") {
        const body = req.postDataJSON() as { preferences?: { time_zone?: string } } | null;
        if (body?.preferences?.time_zone === "Europe/Berlin") {
          patchStatuses.push(response.status());
        }
      }
    });

    await tzSelect.selectOption("Europe/Berlin");
    await ctx.clearCookies({ name: "fl_access" });
    await applyBtn.click();
    await firstRefreshStarted;

    // The second tab queues its account read while the access cookie is still absent.
    expect((await ctx.cookies(origin)).some((cookie) => cookie.name === "fl_access")).toBe(false);
    const secondTab = await ctx.newPage();
    const observedMe = secondTab.waitForResponse(
      (res) =>
        new URL(res.url()).pathname === "/api/v1/auth/me" &&
        res.request().method() === "GET" &&
        res.status() === 200,
      { timeout: 15_000 },
    );
    await secondTab.goto("/language", { waitUntil: "domcontentloaded" });
    await expect.poll(() => pendingSessionLocks(locker)).toBeGreaterThanOrEqual(1);

    releaseFirstRefresh();
    await observedMe;
    await expect.poll(() => pendingSessionLocks(locker)).toBe(0);
    await expect(settings.getByText("Time zone saved", { exact: true })).toBeVisible();
    await expect(secondTab.getByLabel("Time zone", { exact: true })).toHaveValue("Europe/Berlin");
    await expect
      .poll(async () => (await readAccountPreferences(ctx)).preferences.time_zone)
      .toBe("Europe/Berlin");

    expect(patchStatuses).toEqual([200]);
    expect(refreshRequests).toHaveLength(1);
    const endEpochRaw = await settings.evaluate(
      (key) => localStorage.getItem(key),
      SESSION_EPOCH_STORAGE,
    );
    expect(endEpochRaw).not.toBe(initialEpoch);
    const endEpoch = JSON.parse(endEpochRaw ?? "{}") as { kind?: string; session?: string };
    const startSession =
      initialEpoch === null
        ? "initial"
        : (JSON.parse(initialEpoch) as { session?: string }).session;
    expect(endEpoch.kind).toBe("refresh");
    expect(endEpoch.session).toBe(startSession);

    const arsisResp = await ctx.request.post("/api/v1/arsis/recommendations", {
      headers: { "X-CSRF-Token": await csrfCookie(ctx, origin), Origin: origin },
      data: {},
    });
    expect(arsisResp.status()).toBe(200);
    expect((await arsisResp.json()).time_zone).toBe("Europe/Berlin");
  } finally {
    await ctx.close();
  }
});

test("queued stale time-zone save is discarded with zero PATCH calls when another tab signs into a new account", async ({
  browser,
}) => {
  const origin = "http://localhost:3117";
  const firstAccount = sessions()[2];
  const secondAccount = sessions()[3];
  const ctx = await fixtureContext(browser, origin, firstAccount);
  const seedSecond = await fixtureContext(browser, origin, secondAccount);
  try {
    await seedPreferences(ctx, origin, "Asia/Tokyo", "first-owner");
    await seedPreferences(seedSecond, origin, "America/New_York", "second-owner");

    const settings = await ctx.newPage();
    await settings.goto("/language", { waitUntil: "domcontentloaded" });
    const tzSelect = settings.getByLabel("Time zone", { exact: true });
    const applyBtn = settings.getByRole("button", { name: "Apply time zone", exact: true });
    await expect(tzSelect).toHaveValue("Asia/Tokyo");

    const dispatchedZones: string[] = [];
    settings.on("request", (req) => {
      if (new URL(req.url()).pathname === "/api/v1/auth/preferences" && req.method() === "PATCH") {
        const body = req.postDataJSON() as { preferences?: { time_zone?: string } } | null;
        if (body?.preferences?.time_zone) dispatchedZones.push(body.preferences.time_zone);
      }
    });

    const locker = await ctx.newPage();
    await locker.goto("/robots.txt", { waitUntil: "domcontentloaded" });
    await locker.evaluate(
      (key) =>
        new Promise<void>((acquired) => {
          void navigator.locks.request(
            key,
            () =>
              new Promise<void>((release) => {
                (window as unknown as { __releaseLock?: () => void }).__releaseLock = release;
                acquired();
              }),
          );
        }),
      SESSION_LOCK_NAME,
    );

    const loginTab = await ctx.newPage();
    await loginTab.goto("/login", { waitUntil: "domcontentloaded" });
    await loginTab.getByPlaceholder("Email", { exact: true }).fill(secondAccount.user.email);
    await loginTab
      .getByPlaceholder("Password (min 8 characters)", { exact: true })
      .fill(secondAccount.password ?? "");

    const beforeLogin = await pendingSessionLocks(locker);
    const loginDone = loginTab.waitForResponse(
      (res) =>
        new URL(res.url()).pathname === "/api/v1/auth/login" && res.request().method() === "POST",
      { timeout: 15_000 },
    );
    await loginTab.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect.poll(() => pendingSessionLocks(locker)).toBeGreaterThan(beforeLogin);

    const beforeSave = await pendingSessionLocks(locker);
    await tzSelect.selectOption("Europe/Paris");
    await applyBtn.click();
    await expect.poll(() => pendingSessionLocks(locker)).toBeGreaterThan(beforeSave);
    expect(dispatchedZones).toEqual([]);

    await locker.evaluate(() => {
      (window as unknown as { __releaseLock?: () => void }).__releaseLock?.();
    });
    expect((await loginDone).status()).toBe(200);
    await expect.poll(async () => (await readAccountPreferences(ctx)).id).toBe(secondAccount.user.id);
    await settings.bringToFront();
    await expect.poll(() => pendingSessionLocks(locker)).toBe(0);
    expect(dispatchedZones).toEqual([]);
    await expect(tzSelect).toHaveValue("America/New_York");
    await expect(applyBtn).toBeEnabled();
    expect(dispatchedZones).toEqual([]);

    const verifyFirst = await fixtureContext(browser, origin, firstAccount);
    try {
      expect((await readAccountPreferences(verifyFirst)).preferences).toEqual({
        time_zone: "Asia/Tokyo",
        theme: "first-owner",
      });
    } finally {
      await verifyFirst.close();
    }
    expect((await readAccountPreferences(ctx)).preferences).toEqual({
      time_zone: "America/New_York",
      theme: "second-owner",
    });
  } finally {
    await seedSecond.close();
    await ctx.close();
  }
});
