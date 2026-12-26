// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Chain C3: real end-to-end biometric consent loop across browser, API and SQLite stores

import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { expect, test, type Page } from "@playwright/test";
import { installSyntheticHeartRateStrap, readSyntheticStrap } from "./synthetic-ble-heart-rate";

interface Account {
  password: string;
  user: { id: string; email: string };
}

interface RuntimeState {
  api_url: string;
  app_origin: string;
  stores: {
    auth_db: string;
    runtime_db: string;
    rights_db: string;
    shared_db: string;
    closedloop_state_db: string;
  };
  dropped_forgetter: string | null;
  subject: Account;
  bystander: Account & { token: string; flight_bundle: Record<string, unknown> };
}

const STATE_PATH = "output/playwright/chains-c3-state.json";
const BIOMETRIC_CARD = "Optional biometric and sensor processing";
const FLIGHT_ROUTE = "/api/v1/closedloop/safety-flight";
/** A sealed export lives one flight window (60 s); the chain withdraws well inside it. */
const FLIGHT_WINDOW_BUDGET_MS = 45_000;

function readState(): RuntimeState {
  return JSON.parse(readFileSync(STATE_PATH, "utf8")) as RuntimeState;
}

/** Query one real SQLite store file read-only, so committed writes are read live. */
function queryRows<T extends Record<string, unknown>>(
  dbPath: string,
  sql: string,
  ...params: Array<string | number | null>
): T[] {
  const db = new DatabaseSync(dbPath, { readOnly: true });
  try {
    return db.prepare(sql).all(...params) as T[];
  } finally {
    db.close();
  }
}

function storedFlightExports(sharedDb: string, userId: string): number {
  const rows = queryRows<{ total: number }>(
    sharedDb,
    "SELECT COUNT(*) AS total FROM safety_flight_bundles WHERE user_id = ?",
    userId,
  );
  return Number(rows[0]?.total ?? 0);
}

function latestBiometricDecision(
  rightsDb: string,
  userId: string,
): { granted: number; decision_code: string } | undefined {
  return queryRows<{ granted: number; decision_code: string }>(
    rightsDb,
    "SELECT granted, decision_code FROM rights_grants WHERE subject_id = ? AND purpose_id = ? ORDER BY sequence DESC LIMIT 1",
    userId,
    "PUR-BIOMETRIC",
  )[0];
}

function loopMirror(
  stateDb: string,
  userId: string,
): { running: number; withdrawn: number; payload_json: string } | undefined {
  return queryRows<{ running: number; withdrawn: number; payload_json: string }>(
    stateDb,
    "SELECT running, withdrawn, payload_json FROM closedloop_state WHERE account_id = ?",
    userId,
  )[0];
}

/** Enforce strict loopback isolation on every page of this chain. */
async function guardLoopbackOnly(page: Page): Promise<void> {
  await page.route("**/*", (route) => {
    const target = new URL(route.request().url());
    if (target.hostname !== "localhost" && target.hostname !== "127.0.0.1") {
      throw new Error(`Chain C3 attempted an external request to ${target.href}`);
    }
    return route.continue();
  });
}

async function signIn(page: Page, account: Account): Promise<void> {
  await page.goto("/login");
  await page.getByPlaceholder("Email").fill(account.user.email);
  await page.getByPlaceholder("Password (min 8 characters)").fill(account.password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(/\/session\/?$/);
}

/** Make the biometric choice on the privacy page, as the user does. */
async function allowBiometrics(page: Page): Promise<void> {
  await page.goto("/privacy");
  const card = page.locator("article").filter({
    has: page.getByRole("heading", { name: BIOMETRIC_CARD }),
  });
  await card.getByRole("button", { name: "Allow", exact: true }).click();
  await expect(card.getByText("Allowed", { exact: true })).toBeVisible();
}

/** Withdraw the selected choice on the privacy page of a second tab of the same session. */
async function withdrawInSecondTab(page: Page, purpose = BIOMETRIC_CARD): Promise<void> {
  await (await openWithdrawal(page, purpose))();
}

/** Load the privacy page in a second tab and return the step that withdraws the choice there. */
async function openWithdrawal(page: Page, purpose: string): Promise<() => Promise<void>> {
  const tab = await page.context().newPage();
  await guardLoopbackOnly(tab);
  await tab.goto("/privacy");
  const card = tab.locator("article").filter({
    has: tab.getByRole("heading", { name: purpose, exact: true }),
  });
  const button = card.getByRole("button", { name: "Withdraw", exact: true });
  await expect(button).toBeEnabled();
  return async () => {
    try {
      await button.click();
      await expect(card.getByText("Not allowed", { exact: true })).toBeVisible();
    } finally {
      await tab.close();
    }
  };
}

/** Pair the synthetic strap, pick the engine and start a live run on /closedloop. */
async function startLiveRun(page: Page, engine: string): Promise<void> {
  await page.goto("/closedloop");
  await page.getByRole("group", { name: "Actuation engine" }).getByRole("button", { name: engine }).click();
  await page.getByRole("button", { name: "Connect BLE heart rate" }).click();
  await expect(page.getByRole("button", { name: "Unplug BLE sensor" })).toBeVisible();
  await page.getByRole("button", { name: "Start session" }).click();
  await expect(page.getByRole("button", { name: "Stop session" })).toBeVisible();
  await expect
    .poll(async () => (await readSyntheticStrap(page)).notifications, { timeout: 15_000 })
    .toBeGreaterThanOrEqual(8);
}

/** The run ended for the withdrawal: stopped, the choice asked for, the strap released. */
async function expectRunEndedForWithdrawal(page: Page): Promise<void> {
  await expect(page.getByRole("button", { name: "Start session" })).toBeVisible({ timeout: 10_000 });
  await expect(page.getByRole("alert").filter({ hasText: "need the biometric choice" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Connect BLE heart rate" })).toBeVisible();
  await expect
    .poll(async () => {
      const strap = await readSyntheticStrap(page);
      return strap.notifying || strap.connected;
    })
    .toBe(false);
}

test.describe("Chain C3 — Real biometric consent loop", () => {
  test.beforeEach(async ({ page }) => {
    await guardLoopbackOnly(page);
    await installSyntheticHeartRateStrap(page.context());
  });

  test("grant, live loop, sealed export, withdrawal mid-run in another tab, erasure, refusal and bystander isolation", async ({
    page,
  }) => {
    test.setTimeout(240_000);
    const state = readState();
    const { rights_db: rightsDb, shared_db: sharedDb, closedloop_state_db: stateDb } = state.stores;
    const subjectId = state.subject.user.id;
    const bystanderId = state.bystander.user.id;

    // Every flight export the page posts, and every reading it sends on the loop socket.
    const flightPosts: number[] = [];
    page.on("request", (request) => {
      if (request.method() === "POST" && new URL(request.url()).pathname === FLIGHT_ROUTE) {
        flightPosts.push(Date.now());
      }
    });
    const ingestFrames: number[] = [];
    const loopReplies: string[] = [];
    page.on("websocket", (socket) => {
      if (!socket.url().endsWith("/ws/closedloop")) return;
      socket.on("framesent", (frame) => {
        if (String(frame.payload).includes('"ingest"')) ingestFrames.push(Date.now());
      });
      socket.on("framereceived", (frame) => loopReplies.push(String(frame.payload)));
    });

    // ── 1. Sign in and make the biometric choice; the rights store records the grant ──
    await signIn(page, state.subject);
    expect(latestBiometricDecision(rightsDb, subjectId)).toBeUndefined();
    await allowBiometrics(page);
    expect(latestBiometricDecision(rightsDb, subjectId)?.granted).toBe(1);

    // ── 2. A worklet run on the strap; stopping it seals the flight ring to the server ──
    await startLiveRun(page, "0.1 Hz RSA");
    const sealed = page.waitForResponse(
      (response) =>
        response.request().method() === "POST" && new URL(response.url()).pathname === FLIGHT_ROUTE,
    );
    await page.getByRole("button", { name: "Stop session" }).click();
    const sealedResponse = await sealed;
    expect(sealedResponse.status()).toBe(200);
    expect(await sealedResponse.json()).toEqual({ stored: 1 });
    const sealedAt = Date.now();
    expect(storedFlightExports(sharedDb, subjectId)).toBe(1);

    // ── 3. A server loop on the strap: readings are ingested and the loop runs ──
    await startLiveRun(page, "Server macro");
    await expect.poll(() => loopReplies.some((reply) => reply.includes('"ingested"'))).toBe(true);
    const running = await page.request.get("/api/v1/closedloop/status");
    expect((await running.json()).running).toBe(true);
    expect(loopMirror(stateDb, subjectId)?.running).toBe(1);

    // The bystander seals its own export just before the subject withdraws.
    const bystanderSeal = await fetch(`${state.api_url}${FLIGHT_ROUTE}`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${state.bystander.token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(state.bystander.flight_bundle),
    });
    expect(bystanderSeal.status).toBe(200);
    expect(storedFlightExports(sharedDb, bystanderId)).toBe(1);
    expect(storedFlightExports(sharedDb, subjectId)).toBe(1);
    expect(Date.now() - sealedAt).toBeLessThan(FLIGHT_WINDOW_BUDGET_MS);

    // ── 4. Withdraw mid-run, on the privacy page of a second tab ──
    await withdrawInSecondTab(page);
    expect(latestBiometricDecision(rightsDb, subjectId)).toEqual({
      granted: 0,
      decision_code: "user.withdrawal",
    });

    // ── 5. The run in the first tab ends, and no reading leaves it afterwards ──
    await expectRunEndedForWithdrawal(page);
    const endedAt = Date.now();
    await page.waitForTimeout(3_000);
    expect(ingestFrames.filter((at) => at > endedAt)).toEqual([]);
    expect(flightPosts.filter((at) => at > endedAt)).toEqual([]);

    // ── 6. The stores: the subject's export and loop are gone, the bystander's export stays ──
    expect(storedFlightExports(sharedDb, subjectId)).toBe(0);
    expect(storedFlightExports(sharedDb, bystanderId)).toBe(1);
    expect(loopMirror(stateDb, subjectId)).toEqual({ running: 0, withdrawn: 1, payload_json: "" });
    const stopped = await page.request.get("/api/v1/closedloop/status");
    expect((await stopped.json()).running).toBe(false);

    // ── 7. Later readings and exports are refused ──
    const refusedIngest = await page.evaluate(
      () =>
        new Promise<unknown>((resolve, reject) => {
          const socket = new WebSocket(`${window.location.origin.replace(/^http/, "ws")}/ws/closedloop`);
          const timer = window.setTimeout(() => reject(new Error("no reply on /ws/closedloop")), 10_000);
          socket.onopen = () =>
            socket.send(JSON.stringify({ action: "ingest", data: { rr_intervals_ms: [830] } }));
          socket.onmessage = (event) => {
            window.clearTimeout(timer);
            socket.close();
            resolve(JSON.parse(String(event.data)));
          };
        }),
    );
    // The socket's refusal is one constant frame (reason "missing_grant"); the REST answer
    // below is the one that says why.
    expect(refusedIngest).toMatchObject({
      type: "error",
      code: "privacy_choice_required",
      purpose: "PUR-BIOMETRIC",
    });
    const refusedExport = await page.request.post(FLIGHT_ROUTE, {
      data: state.bystander.flight_bundle,
      headers: { "X-CSRF-Token": (await page.context().cookies()).find((c) => c.name === "fl_csrf")?.value ?? "" },
    });
    expect(refusedExport.status()).toBe(403);
    expect((await refusedExport.json()).detail).toMatchObject({
      code: "privacy_choice_required",
      reason: "withdrawn",
    });
    expect(storedFlightExports(sharedDb, subjectId)).toBe(0);

    // ── 8. A worklet run withdrawn mid-run erases its flight ring: nothing is sealed ──
    await allowBiometrics(page);
    expect(latestBiometricDecision(rightsDb, subjectId)?.granted).toBe(1);
    await startLiveRun(page, "0.1 Hz RSA");
    const beforeWithdrawal = flightPosts.length;
    const pairing = await page.context().newPage();
    await guardLoopbackOnly(pairing);
    try {
      await pairing.goto("/closedloop");
      await pairing.evaluate(() => document.documentElement.setAttribute("data-c3-hold-pairing", ""));
      await pairing.getByRole("button", { name: "Connect BLE heart rate" }).click();
      await expect.poll(async () => (await readSyntheticStrap(pairing)).notifications).toBeGreaterThan(1);
      const display = pairing.getByText("Sim. HR bpm", { exact: true }).locator("..");
      await expect.soft(display).toContainText("—");
      await withdrawInSecondTab(page);
      await expectRunEndedForWithdrawal(pairing);
      await pairing.evaluate(() => window.dispatchEvent(new Event("c3-release-pairing")));
      await expect(display).toContainText("—");
      await expect(pairing.getByRole("button", { name: "Connect BLE heart rate" })).toBeVisible();
    } finally {
      await pairing.close();
    }
    await expectRunEndedForWithdrawal(page);
    await page.waitForTimeout(3_000);
    expect(flightPosts.length).toBe(beforeWithdrawal);
    expect(storedFlightExports(sharedDb, subjectId)).toBe(0);
    expect(storedFlightExports(sharedDb, bystanderId)).toBe(1);
  });

  test("SCPN keeps anchors local until allowed and forgets the programme on withdrawal", async ({ page }) => {
    const state = readState();
    await signIn(page, state.subject);
    const submissions: Array<{ iaf_hz: number | null }> = [];
    page.on("request", (request) => {
      if (request.method() === "POST" && new URL(request.url()).pathname === "/api/v1/scpn/compile") {
        submissions.push(request.postDataJSON());
      }
    });
    const mode = page.getByRole("button", { name: "Compiled Kuramoto-Sakaguchi-PRC" });
    const anchor = page.getByLabel("User-entered IAF anchor (Hz)");
    const compile = page.getByRole("button", { name: "Compile program" });
    await page.goto("/scpn");
    await mode.click();
    await anchor.fill("9.5");
    await compile.click();
    await expect(page.getByRole("alert").filter({ hasText: "clear both fields" })).toBeVisible();
    expect(submissions.map((body) => body.iaf_hz)).toEqual([null]);

    await allowBiometrics(page);
    await page.goto("/scpn");
    await mode.click();
    await anchor.fill("9.5");
    const compiled = page.waitForResponse((response) =>
      new URL(response.url()).pathname === "/api/v1/scpn/compile" && response.request().method() === "POST"
    );
    await compile.click();
    const reply = await compiled;
    expect(reply.status()).toBe(200);
    expect((await reply.json()).calibrated).toBe(false);
    expect(submissions.map((body) => body.iaf_hz)).toEqual([null, null, 9.5]);
    await expect(compile).toBeEnabled();
    await withdrawInSecondTab(page);
    await expect(mode).toHaveAttribute("aria-pressed", "false");
    await expect(page.getByText(/sha256:/)).toHaveCount(0);
    await mode.click();
    await expect(anchor).toHaveValue("");
    await anchor.fill("9.5");
    await compile.click();
    await expect(page.getByRole("alert").filter({ hasText: "clear both fields" })).toBeVisible();
    expect(submissions.map((body) => body.iaf_hz)).toEqual([null, null, 9.5, null]);
  });

  test("mood journal and tracker forget a check-in on withdrawal", async ({ page }) => {
    const state = readState();
    await signIn(page, state.subject);
    const requests: string[] = [];
    page.on("request", request => {
      const path = new URL(request.url()).pathname;
      if (path.startsWith("/api/v1/therapy/mood/")) requests.push(path);
    });
    await page.goto("/mood");
    const denied = page.getByText(/allow biometric processing in/);
    await expect(denied).toBeVisible();
    expect(requests).toEqual([]);

    await allowBiometrics(page);
    await page.goto("/mood");
    await page.getByLabel("Sleep hours").fill("8");
    await page.getByRole("button", { name: "Log mood" }).click();
    const entry = page.getByText("mood 6 · energy 6 · anxiety 4 · 8h");
    await expect(entry).toBeVisible();
    expect(requests.filter(path => path.endsWith("/entry"))).toHaveLength(1);

    const tracker = await page.context().newPage();
    await guardLoopbackOnly(tracker);
    try {
      await tracker.goto("/tracker");
      const projections = tracker.getByText("from your mood journal", { exact: true });
      await expect(projections).toHaveCount(4);
      await withdrawInSecondTab(page);
      await expect(denied).toBeVisible();
      await expect(entry).toHaveCount(0);
      await expect(projections).toHaveCount(0);
      await expect(tracker.getByText("Nothing recorded yet today.")).toBeVisible();
    } finally {
      await tracker.close();
    }
    await allowBiometrics(page);
    const listed = page.waitForResponse(response =>
      new URL(response.url()).pathname === "/api/v1/therapy/mood/entries" &&
      response.request().method() === "GET"
    );
    await page.goto("/mood");
    expect((await (await listed).json()).entries).toEqual([]);
    await expect(page.getByLabel("Sleep hours")).toHaveValue("7.5");
    await expect(entry).toHaveCount(0);
    await withdrawInSecondTab(page);
  });

  test("manual tracker entries and the weekly plan follow withdrawal across tabs", async ({ page }) => {
    const state = readState();
    await signIn(page, state.subject);
    let writes = 0;
    page.on("request", request => {
      if (new URL(request.url()).pathname === "/api/v1/health-data/observations" &&
          request.method() === "POST") writes += 1;
    });
    await page.goto("/tracker");
    const denied = page.getByText(/allow biometric processing in/);
    const value = page.getByLabel("Value", { exact: true });
    const note = page.getByLabel("Note", { exact: true });
    const entry = page.getByText("you entered this", { exact: true });
    await expect(denied).toBeVisible();
    await expect(value).toHaveCount(0);
    expect(writes).toBe(0);

    await allowBiometrics(page);
    await page.goto("/tracker");
    await page.getByLabel("Observation type").selectOption("steps");
    await value.fill("16000");
    await note.fill("synthetic walk");
    await page.getByRole("button", { name: "Record", exact: true }).click();
    await expect(entry).toBeVisible();
    await expect(note).toHaveValue("");
    await note.fill("unsaved draft");
    const schedule = await page.context().newPage();
    await guardLoopbackOnly(schedule);
    try {
      await schedule.goto("/schedule");
      await schedule.getByRole("checkbox", { name: /high step-count day/ }).check();
      await schedule.getByRole("button", { name: "Save and build week" }).click();
      const shortened = schedule.getByText(/shortened by your enabled caution rule/);
      await expect(shortened.first()).toBeVisible();
      await withdrawInSecondTab(page);
      await expect(denied).toBeVisible();
      await expect(note).toHaveCount(0);
      await expect(entry).toHaveCount(0);
      await expect(shortened).toHaveCount(0);
      await expect(schedule.getByRole("button", { name: /Export calendar/ })).toBeEnabled();
      await expect(shortened).toHaveCount(0);
      await schedule.getByRole("button", { name: "Delete my schedule" }).click();
      await expect(schedule.getByText(/Week of/)).toHaveCount(0);
    } finally {
      await schedule.close();
    }

    await allowBiometrics(page);
    await page.goto("/tracker");
    await expect(value).toHaveValue("6");
    await expect(note).toHaveValue("");
    await expect(page.getByText("Today · 0", { exact: true })).toBeVisible();
    await expect(entry).toHaveCount(0);
    expect(writes).toBe(1);
    await withdrawInSecondTab(page);
  });
});

/** Save an actual user-entered anchor with the account's personalisation choice. */
async function openCalibratedStudio(page: Page) {
  await page.goto("/privacy");
  const card = page.locator("article").filter({
    has: page.getByRole("heading", { name: "Optional personalisation", exact: true }),
  });
  await card.getByRole("button", { name: "Allow", exact: true }).click();
  await expect(card.getByText("Allowed", { exact: true })).toBeVisible();
  const csrf = (await page.context().cookies()).find((cookie) => cookie.name === "fl_csrf");
  const saved = await page.request.post("/api/v1/calibration/passport", {
    headers: { "X-CSRF-Token": csrf?.value ?? "" },
    data: {
      expected_revision: 0, idempotency_key: "studio.iaf",
      components: {
        iaf: { iaf_hz: 9.6, provenance: "user_entered", measured_at: new Date().toISOString() },
        breath_resonance: { frequency_hz: 0.09, provenance: "user_entered", measured_at: new Date().toISOString() },
        headphones: {
          provenance: "behavioral_check", measured_at: new Date().toISOString(),
          left_channel_heard: true, right_channel_heard: true, phase_check_passed: true, mono_downmix_detected: false,
        },
      },
    },
  });
  expect(saved.status()).toBe(200);
  await page.goto("/studio");
  const offer = page.getByRole("button", { name: /Use my alpha frequency \(9\.60 Hz/ });
  await offer.click();
  await expect(page.getByLabel("Beat (Hz)")).toHaveValue("9.6");
  return offer;
}

/** Open a real plan in another tab sharing the signed-in browser context. */
async function calibratedPlan(page: Page) {
  const tab = await page.context().newPage();
  await guardLoopbackOnly(tab);
  await tab.goto("/plans");
  const tuning = tab.getByRole("checkbox", { name: /alpha frequency.*9\.60 Hz/ });
  await expect(tuning).toBeVisible();
  return { tab, tuning, bar: tab.getByRole("region", { name: "Now playing" }) };
}

/** Require a real listening start receipt before checking playback across navigation. */
async function playPlan(tab: Page) {
  const started = tab.waitForResponse((response) =>
    /\/listening\/admissions\/[^/]+\/started$/.test(response.url()));
  await tab.getByRole("button", { name: "Start session" }).click();
  expect((await started).ok()).toBe(true);
}

/** Start a passport-paced exercise in the same session as the other workspaces. */
async function pacedBreathing(page: Page) {
  const tab = await page.context().newPage();
  await guardLoopbackOnly(tab);
  await tab.goto("/breathe");
  const personal = tab.getByRole("button", { name: "Your resonance breathing" });
  await personal.click();
  await expect(tab.getByText(/5.4 breaths per minute from your calibration passport/)).toBeVisible();
  const start = tab.getByRole("button", { name: "Start", exact: true });
  const stop = tab.getByRole("button", { name: "Stop", exact: true });
  await start.click();
  await expect(stop).toBeVisible();
  return { tab, personal, start, stop };
}

test.describe("Studio calibration privacy", () => {
  test.beforeEach(async ({ page }) => {
    await guardLoopbackOnly(page);
  });

  test("failed passport reads hide the previous account’s frequency in Studio and Plans", async ({ page }) => {
    const { bystander, subject } = readState();
    await signIn(page, bystander);
    const offer = await openCalibratedStudio(page);
    const breath = await pacedBreathing(page);
    await breath.tab.route("**/api/v1/calibration/passport", (route) => route.abort());
    const plan = await calibratedPlan(page);
    await plan.tuning.check();
    await plan.tab.route("**/api/v1/calibration/passport", (route) => route.abort());
    await page.route("**/api/v1/calibration/passport", (route) => route.abort());
    const other = await page.context().newPage();
    await guardLoopbackOnly(other);
    try {
      await signIn(other, subject);
      await expect(page.getByText("Chain C3 Subject", { exact: true })).toBeAttached();
      await expect(page.getByText(/passport cannot be read/)).toBeVisible();
      await expect(offer).toHaveCount(0);
      await expect(page.getByLabel("Beat (Hz)")).toHaveValue("10");
      await expect(plan.tab.getByText(/passport cannot be read/)).toBeVisible();
      await expect(plan.tuning).toHaveCount(0);
      await plan.tab.getByRole("radio", { name: "Instrumentation" }).click();
      await expect(plan.tab.getByText("Uncalibrated", { exact: true })).toBeVisible();
      await expect(breath.tab.getByText("Chain C3 Subject", { exact: true })).toBeAttached();
      await expect(breath.personal).toHaveCount(0);
      await expect(breath.start).toBeVisible();
    } finally {
      await breath.tab.close();
      await plan.tab.close();
      await other.close();
    }
  });

  test("withdrawal retires applied Studio and Plans tuning but leaves manual and untuned audio alone", async ({ page }) => {
    await signIn(page, readState().subject);
    await allowBiometrics(page);
    const offer = await openCalibratedStudio(page);
    // Reselecting the active view must not detach a draft from its biometric origin.
    await page.getByRole("button", { name: "Quick render", exact: true }).click();
    await expect(page.getByLabel("Beat (Hz)")).toHaveValue("9.6");
    const breath = await pacedBreathing(page);
    const tuned = await calibratedPlan(page);
    const original = await calibratedPlan(page);
    const pending = await calibratedPlan(page);
    const release = Promise.withResolvers<void>();
    const protocol = await page.context().newPage();
    await guardLoopbackOnly(protocol);
    const manual = await page.context().newPage();
    await guardLoopbackOnly(manual);
    try {
      await protocol.goto("/protocol-audio");
      const hrv = protocol.getByRole("region", { name: "HRV breathing pacer" });
      const rate = hrv.getByLabel(/Breathing rate/);
      const apply = hrv.getByRole("button", { name: "Use this value" });
      await rate.fill("5");
      await apply.click();
      await expect(rate).toHaveValue("5.4");
      await manual.goto("/studio");
      await expect(manual.getByRole("button", { name: /Use my alpha frequency/ })).toBeVisible();
      const beat = manual.getByLabel("Beat (Hz)");
      await beat.fill("8.7");
      await tuned.tuning.check();
      await playPlan(tuned.tab);
      await tuned.tab.getByRole("link", { name: "Open the calibration passport" }).click();
      await expect(tuned.tab).toHaveURL(/\/calibration\/?$/);
      const measured = tuned.tab.locator("dd").filter({ hasText: "9.60 Hz" });
      const retained = tuned.tab.locator("dd").filter({ hasText: "✓ ✓ ✓" });
      await expect(measured).toBeVisible();
      await expect(retained).toBeVisible();
      await expect(tuned.bar).toBeVisible();
      await original.tab.getByRole("radio", { name: "Instrumentation" }).click();
      await expect(original.tab.getByText("9.60 Hz", { exact: true })).toBeVisible();
      await playPlan(original.tab);
      await expect(original.bar).toBeVisible();

      // The server reserves the last start. Only delivery of its actual reply is delayed.
      const reserved = Promise.withResolvers<number>();
      await pending.tab.route("**/api/v1/membership/listening/admissions", async (route) => {
        try {
          const response = await route.fetch({ maxRedirects: 0 });
          reserved.resolve(response.status());
          await release.promise;
          await route.fulfill({ response });
        } catch (error) {
          reserved.reject(error);
          throw error;
        }
      });
      await pending.tuning.check();
      // The application gives up on a request after 15 s, so no page is loaded before the release.
      const withdraw = await openWithdrawal(page, BIOMETRIC_CARD);
      await pending.tab.getByRole("button", { name: "Start session" }).click();
      expect(await reserved.promise).toBe(200);
      await expect(pending.bar).toBeVisible();
      await withdraw();
      await expect(pending.bar).toHaveCount(0);
      const transition = pending.tab.waitForResponse(/\/listening\/admissions\/[^/]+\/(cancel|started)$/);
      release.resolve();
      const cancelled = await transition;
      expect(cancelled.url()).toMatch(/\/cancel$/);
      expect(cancelled.ok()).toBe(true);
      expect(await cancelled.json()).toEqual({ cancelled: true });
      await expect(pending.bar).toHaveCount(0);
      await expect(offer).toHaveCount(0);
      await expect(page.getByLabel("Beat (Hz)")).toHaveValue("10");
      await expect(manual.getByRole("button", { name: /Use my alpha frequency/ })).toHaveCount(0);
      await expect(beat).toHaveValue("8.7");
      await expect.soft(tuned.bar).toHaveCount(0);
      await expect(original.tuning).toHaveCount(0);
      await expect(original.tab.getByText("Uncalibrated", { exact: true })).toBeVisible();
      await expect(original.bar).toBeVisible();
      await expect(measured).toHaveCount(0);
      await expect(tuned.tab.getByText(/Revision 2/)).toBeVisible();
      await expect(retained).toBeVisible();
      await expect(rate).toHaveValue("5");
      await expect(apply).toBeEnabled();
      await rate.fill("7");
      await protocol.route("**/api/v1/calibration/passport", (route) => route.abort());
      // The manually entered rate survives on the server. Reusing it still needs a new selection.
      await expect(breath.personal).toHaveAttribute("aria-pressed", "false");
      await expect(breath.start).toBeVisible();
      await breath.start.click();
      await expect(breath.stop).toBeVisible();
      await breath.tab.route("**/api/v1/calibration/passport", (route) => route.abort());
      // A failed refresh must not leave a previous revision available for a later save.
      await tuned.tab.route("**/api/v1/calibration/passport", (route) => route.abort());
      await withdrawInSecondTab(page, "Optional personalisation");
      await expect(retained).toHaveCount(0);
      await expect(apply).toHaveCount(0);
      await expect(rate).toHaveValue("7");
      await expect(breath.personal).toHaveCount(0);
      await expect(breath.stop).toBeVisible();
      await expect(tuned.tab.getByText(/Could not complete this step/)).toBeVisible();
      await original.bar.getByRole("button", { name: "Stop", exact: true }).click();
    } finally {
      release.resolve();
      await breath.tab.close();
      await pending.tab.close();
      await tuned.tab.close();
      await original.tab.close();
      await protocol.close();
      await manual.close();
    }
  });
});
