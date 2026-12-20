// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Actual exported progress and account-owned browser journeys
import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { progressMessages } from "../../src/lib/progress/messages";
import { SESSION_EPOCH_KEY } from "../../src/lib/session-transition";

interface Session { token: string; csrf: string; user: { id: string; email: string; display_name: string } }
const sessions = () => JSON.parse(readFileSync("output/playwright/progress-real-state.json", "utf8")) as Session[];
async function install(page: Page, account: number) {
  const session = sessions()[account];
  await page.context().addCookies([
    { name: "fl_access", value: session.token, domain: "127.0.0.1", path: "/", httpOnly: true, sameSite: "Strict" },
    { name: "fl_csrf", value: session.csrf, domain: "127.0.0.1", path: "/", sameSite: "Strict" },
  ]);
}
async function switchAccount(page: Page, account: number) {
  await install(page, account);
  await page.evaluate((key) => {
    const epoch = JSON.stringify({ id: crypto.randomUUID(), session: crypto.randomUUID(), kind: "session" });
    localStorage.setItem(key, epoch); window.dispatchEvent(new StorageEvent("storage", { key, newValue: epoch }));
  }, SESSION_EPOCH_KEY);
}
async function open(page: Page, account = 0, language = "en", path = "/progress") {
  await install(page, account);
  await page.addInitScript(({ language }) => localStorage.setItem("fluctara_language", language), { language });
  await page.goto(path);
}
test.beforeEach(async ({ page }) => {
  await page.route("**/*", (route) => {
    const target = new URL(route.request().url());
    if (target.hostname !== "127.0.0.1") throw new Error("Local progress qualification attempted an external request");
    return route.continue();
  });
});
test("discovers Progress, reaches all three real reads by keyboard and displays distinct sources", async ({ page }) => {
  const paths = new Set<string>();
  page.on("request", (request) => { const path = new URL(request.url()).pathname; if (path.startsWith("/api/v1/progress/")) paths.add(path); });
  await open(page, 0, "en", "/discover");
  const nav = page.getByRole("navigation", { name: "Primary" });
  await nav.getByText("Practice & lab", { exact: true }).focus(); await page.keyboard.press("Enter");
  await nav.getByRole("link", { name: "Progress", exact: true }).focus(); await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/progress\/?$/);
  const m = progressMessages("en");
  await expect(page.getByRole("region", { name: m.rewards })).toBeVisible();
  await expect(page.getByText(m.earned, { exact: true })).toBeVisible();
  await expect(page.getByText(m.reportBasis, { exact: true })).toBeVisible();
  await expect(page.getByText(m.goalBasis, { exact: true })).toBeVisible();
  await expect(page.getByRole("region", { name: m.goals }).getByText("3 / 2 sessions", { exact: true })).toBeVisible();
  await expect(page.getByRole("region", { name: m.goals }).getByText("1 / 2 sessions", { exact: true })).toBeVisible();
  expect([...paths].sort()).toEqual(["/api/v1/progress/achievements", "/api/v1/progress/level", "/api/v1/progress/summary"]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
test("actual empty account has translated states and keyboard refresh", async ({ page }) => {
  const m = progressMessages("sk"); await open(page, 1, "sk");
  await expect(page.getByText(m.empty, { exact: true })).toBeVisible();
  await expect(page.getByText(m.noGoals, { exact: true })).toBeVisible();
  await expect(page.getByText(m.noEarned, { exact: true })).toBeVisible();
  await page.getByRole("button", { name: m.refresh }).focus(); await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: m.refresh })).toBeEnabled();
  await expect(page.getByRole("region", { name: m.rewards })).toBeVisible();
});
test("a real legacy maximum level remains visible without inventing further XP", async ({ page }) => {
  const m = progressMessages("en"); await open(page, 2);
  await expect(page.getByText(m.max, { exact: true })).toBeVisible();
  await expect(page.getByText("80000", { exact: true })).toBeVisible();
});
test("network refusal removes old data and explicit retry reloads actual results", async ({ page }) => {
  const m = progressMessages("en"); await open(page);
  await expect(page.getByRole("region", { name: m.rewards })).toBeVisible();
  await page.route("**/api/v1/progress/summary", (route) => route.abort("failed"));
  await page.getByRole("button", { name: m.refresh }).click();
  await expect(page.locator("main").getByRole("alert")).toHaveText(m.failed);
  await expect(page.getByRole("region", { name: m.rewards })).toHaveCount(0);
  await page.unroute("**/api/v1/progress/summary");
  await page.getByRole("button", { name: m.refresh }).click();
  await expect(page.getByRole("region", { name: m.rewards })).toBeVisible();
  await expect(page.locator("main").getByRole("alert")).toHaveCount(0);
});
test("actual cookie account transition clears the previous earned projection", async ({ page }) => {
  const m = progressMessages("en"); await open(page);
  await expect(page.getByText(m.earned, { exact: true })).toBeVisible();
  await switchAccount(page, 1);
  await expect(page.getByText(m.noEarned, { exact: true })).toBeVisible();
  await expect(page.getByText(m.earned, { exact: true })).toHaveCount(0);
  await expect(page.getByText(m.empty, { exact: true })).toBeVisible();
});
test("analytics hides the previous goals while a new account loads", async ({ page }) => {
  await open(page, 0, "en", "/analytics");
  const priorGoal = page.getByText("1 / 2 sessions", { exact: true });
  await expect(priorGoal).toBeVisible();

  // Hold the new account's real metrics request so a fast response cannot hide stale data.
  const metrics = "**/api/v1/analytics/metrics?*";
  const pending = page.waitForRequest(metrics);
  const gate = Promise.withResolvers<void>();
  await page.route(metrics, async (route) => {
    await gate.promise;
    await route.fallback();
  });
  try {
    await switchAccount(page, 1);
    await pending;
    await expect(page.getByRole("heading", { name: "Analytics", exact: true })).toBeVisible();
    await expect(priorGoal).toHaveCount(0);
    await expect(page.locator("main").getByText("Loading…", { exact: true })).toBeVisible();
  } finally {
    gate.resolve();
  }
  await expect(page.getByText("No goals set yet — set one to track your progress.")).toBeVisible();
  await expect(priorGoal).toHaveCount(0);
});
test("anonymous session has sign-in and no personal results", async ({ page }) => {
  await page.goto("/progress"); const m = progressMessages("en");
  await expect(page.getByRole("link", { name: m.signIn })).toBeVisible();
  await expect(page.getByRole("region", { name: m.rewards })).toHaveCount(0);
});
test("retains signed values written through actual goal APIs", async ({ page }) => {
  const m = progressMessages("en"); await open(page);
  await expect(page.getByRole("region", { name: m.rewards })).toBeVisible();
  const source = sessions()[0];
  const response = await page.request.post("/api/v1/analytics/goals", {
    headers: { "X-CSRF-Token": source.csrf }, data: { goal_type: "Reported delta", target_value: -2, unit: "delta" },
  });
  expect(response.status()).toBe(200);
  const goal = await response.json() as { goal_id: string; user_id: string };
  expect(goal.user_id).toBe(source.user.id);
  const updated = await page.request.patch(`/api/v1/analytics/goals/${goal.goal_id}?current=-1`, { headers: { "X-CSRF-Token": source.csrf } });
  expect(updated.status()).toBe(200);
  await page.getByRole("button", { name: m.refresh }).click();
  await expect(page.getByRole("region", { name: m.goals }).getByText("-1 / -2 delta", { exact: true }).first()).toBeVisible();
});
test("analytics waits for the verified session before reading private data", async ({ page }) => {
  const gate = Promise.withResolvers<void>();
  const verifying = page.waitForRequest("**/api/v1/auth/me");
  const reads: string[] = [];
  page.on("request", (request) => {
    const path = new URL(request.url()).pathname;
    if (path.startsWith("/api/v1/analytics/")) reads.push(path);
  });
  await page.route("**/api/v1/auth/me", async (route) => {
    await gate.promise;
    await route.fallback();
  });
  try {
    await open(page, 0, "en", "/analytics");
    await verifying;
    await expect(page.getByText("Loading…", { exact: true })).toBeVisible();
    expect(reads).toEqual([]);
  } finally {
    gate.resolve();
  }
  await expect(page.getByText("1 / 2 sessions", { exact: true })).toBeVisible();
  expect(reads).toContain("/api/v1/analytics/metrics");
});

test("analytics failure after switching accounts cannot expose the previous dashboard", async ({ page }) => {
  await open(page, 0, "en", "/analytics");
  const oldGoal = page.getByText("1 / 2 sessions", { exact: true });
  await expect(oldGoal).toBeVisible();
  await page.route("**/api/v1/analytics/metrics?*", (route) => route.abort("failed"));
  await switchAccount(page, 1);
  await expect(page.locator("main").getByText("Failed to fetch", { exact: true })).toBeVisible();
  await expect(oldGoal).toHaveCount(0);
  await expect(page.locator("main").getByRole("img")).toHaveCount(0);
  await expect(page.getByText("Total sessions", { exact: true })).toHaveCount(0);
});

test("a late dismissal failure belongs only to the original analytics account", async ({ page }) => {
  // Five real submissions cross a milestone for both accounts on desktop and mobile.
  for (const account of [2, 0]) {
    await install(page, account);
    for (let n = 0; n < 5; n++) {
      const recorded = await page.request.post("/api/v1/analytics/sessions/record", {
        headers: { "X-CSRF-Token": sessions()[account].csrf },
        data: { duration_seconds: 60, completed: true },
      });
      expect(recorded.status()).toBe(200);
    }
  }
  await open(page, 0, "en", "/analytics");
  const dismiss = page.getByRole("button", { name: /^Dismiss \d+ Sessions Milestone$/ }).first();
  const path = "**/api/v1/analytics/insights/*/dismiss";
  const accepted = Promise.withResolvers<number>();
  const gate = Promise.withResolvers<void>();
  await page.route(path, async (route) => {
    const response = await route.fetch();
    accepted.resolve(response.status());
    await gate.promise;
    // Simulate loss of the acknowledgement only after the real server has committed.
    await route.abort("failed");
  });
  const failure = page.waitForEvent("requestfailed", {
    predicate: (request) => request.url().endsWith("/dismiss"),
  });
  try {
    await dismiss.click();
    expect(await accepted.promise).toBe(200);
    await switchAccount(page, 2);
    await expect(page.getByText("No goals set yet — set one to track your progress.")).toBeVisible();
    await expect(dismiss).toBeVisible();
  } finally {
    gate.resolve();
  }
  await failure;
  await page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
  await expect(page.locator("main").getByText("Failed to fetch", { exact: true })).toHaveCount(0);
  await expect(dismiss).toBeVisible();
});
test("session history drops an open recording on withdrawal and account change", async ({ page }, testInfo) => {
  await open(page, 0, "en", "/privacy");
  const card = page.getByRole("article").filter({
    has: page.getByRole("heading", { name: "Optional biometric and sensor processing" }),
  });
  await card.getByRole("button", { name: "Allow", exact: true }).click();
  await expect(card.getByText("Allowed", { exact: true })).toBeVisible();
  const protocol = `synthetic-session-${testInfo.project.name}`;
  const headers = { "X-CSRF-Token": sessions()[0].csrf };
  const created = await page.request.post("/api/v1/sessions", { headers, data: { protocol_id: protocol } });
  expect(created.status()).toBe(200);
  const { id } = await created.json() as { id: string };
  const path = `/api/v1/sessions/${encodeURIComponent(id)}/recording`;
  const recorded = await page.request.post(path, {
    headers,
    data: { samples: [{ t_s: 0, evs_score: 60, heart_rate: 68 }, { t_s: 10, evs_score: 90, heart_rate: 72 }] },
  });
  expect(recorded.status()).toBe(200);

  const history = await page.context().newPage();
  try {
    await history.route("**/*", (route) => new URL(route.request().url()).hostname === "127.0.0.1"
      ? route.continue() : route.abort());
    await history.goto("/sessions-history");
    const row = history.getByRole("listitem").filter({ hasText: protocol });
    const replay = row.getByRole("button", { name: "Replay" });
    const trace = history.getByLabel("EVS score over the session");
    const heartRate = history.getByText("Mean heart rate 70 bpm");
    await replay.click();
    await expect(trace).toBeVisible();
    await expect(heartRate).toBeVisible();

    await card.getByRole("button", { name: "Withdraw", exact: true }).click();
    await expect(card.getByText("Not allowed", { exact: true })).toBeVisible();
    await expect(trace).toHaveCount(0);
    await expect(heartRate).toHaveCount(0);
    await replay.click();
    await expect(row.getByText("No telemetry was recorded for this session.")).toBeVisible();

    // Fail the new account's list request to expose stale rows and destructive controls.
    await history.route("**/api/v1/sessions?*", (route) => route.abort("failed"));
    await switchAccount(history, 1);
    await expect(history.locator("main").getByText("Failed to fetch", { exact: true })).toBeVisible();
    await expect(row).toHaveCount(0);
    await expect(history.getByRole("button", { name: /Delete session/ })).toHaveCount(0);
  } finally {
    await history.close();
  }
});

test("rewards never carries an unpublished leaderboard name into another account", async ({ page }) => {
  await open(page, 2, "en", "/rewards");
  const name = page.getByRole("textbox", { name: "Display name" });
  const join = page.getByRole("button", { name: "Join leaderboard" });
  const rest = page.getByRole("combobox", { name: "Rest day" });
  await expect(page.getByText("80000 XP", { exact: true })).toBeVisible();
  await name.fill("Private draft");
  await rest.selectOption("1");
  await expect(join).toBeEnabled();

  await switchAccount(page, 1);
  await expect(page.getByText("0 XP", { exact: true })).toBeVisible();
  await expect(name).toHaveValue("");
  await expect(join).toBeDisabled();
  await expect(rest).toHaveValue("0");

  // Only a new choice by the new account may enable publication.
  await name.fill("Second player");
  await expect(join).toBeEnabled();
});

test("a failed rewards read after a switch leaves no old balance or actions", async ({ page }) => {
  await open(page, 2, "en", "/rewards");
  const balance = page.getByText("80000 XP", { exact: true });
  await expect(balance).toBeVisible();
  await page.getByRole("textbox", { name: "Display name" }).fill("Private draft");
  await page.route("**/api/v1/gamification/progress", (route) => route.abort("failed"));
  await switchAccount(page, 1);
  await expect(page.locator("main").getByText("Failed to fetch", { exact: true })).toBeVisible();
  await expect(balance).toHaveCount(0);
  await expect(page.getByRole("textbox", { name: "Display name" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Join leaderboard" })).toHaveCount(0);
  await expect(page.getByRole("combobox", { name: "Streak time zone" })).toHaveCount(0);
  await expect(page.getByRole("combobox", { name: "Rest day" })).toHaveCount(0);
});
