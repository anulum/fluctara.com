// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Chain C2: real end-to-end listening session across API, PyO3, audio stream, WASM worklet and app.db

import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { expect, test, type Download, type Page } from "@playwright/test";
import { progressMessages } from "../../src/lib/progress/messages";
import { HANGING_STEP_MS } from "../../config/test/limits";

interface SeededAccount {
  token: string;
  csrf: string;
  password: string;
  user: { id: string; email: string; display_name: string };
}

interface RuntimeState {
  api_url: string;
  app_origin: string;
  native_engine: {
    has_rust: boolean;
    module: string;
    symbols: string[];
  };
  stores: {
    auth_db: string;
    runtime_db: string;
    billing_db: string;
    rights_db: string;
    delivery_db: string;
    mail_db: string;
    stream_cache_dir: string;
  };
  candidate: {
    candidate_id: string;
    display_name: string;
    programme_id: string;
    programme_version: string;
    playback_template_id: string;
    duration_s: number;
  };
  listener: SeededAccount;
  bystander: SeededAccount;
}

interface HistoryExportPayload {
  exported_at: string;
  entries: Array<{
    history_id: string;
    revision: number;
    data_label: string;
    programme_id: string;
    programme_version: string;
    candidate_id: string;
    receipt_id: string;
    receipt_status: string;
    constraint_sha256: string;
    ir_sha256: string;
    replay: { eligible: boolean; reasons: string[] };
  }>;
  tombstones: unknown[];
  limitations: string[];
}

interface DecodedWav {
  channels: number;
  sampleRate: number;
  bitDepth: number;
  frames: number;
  rmsLeft: number;
  rmsRight: number;
  peak: number;
  nonFinite: number;
}

const STATE_PATH = "output/playwright/chains-c2-state.json";

function readState(): RuntimeState {
  return JSON.parse(readFileSync(STATE_PATH, "utf8")) as RuntimeState;
}

/** Query one real SQLite store file in read-only mode so WAL commits are read live. */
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

/** Decode a 16-bit PCM RIFF WAV and verify non-silent finite stereo samples. */
function decodePcm16Wav(bytes: Buffer): DecodedWav {
  expect(bytes.toString("ascii", 0, 4)).toBe("RIFF");
  expect(bytes.toString("ascii", 8, 12)).toBe("WAVE");
  const channels = bytes.readUInt16LE(22);
  const sampleRate = bytes.readUInt32LE(24);
  const bitDepth = bytes.readUInt16LE(34);
  expect(bitDepth).toBe(16);
  let offset = 12;
  while (offset + 8 <= bytes.length && bytes.toString("ascii", offset, offset + 4) !== "data") {
    offset += 8 + bytes.readUInt32LE(offset + 4);
  }
  expect(bytes.toString("ascii", offset, offset + 4)).toBe("data");
  const dataSize = bytes.readUInt32LE(offset + 4);
  const frames = dataSize / (2 * channels);
  let sumSqL = 0;
  let sumSqR = 0;
  let peak = 0;
  let nonFinite = 0;
  for (let frame = 0; frame < frames; frame += 1) {
    const base = offset + 8 + frame * 2 * channels;
    const left = bytes.readInt16LE(base) / 32767;
    const right = bytes.readInt16LE(base + 2 * (channels - 1)) / 32767;
    if (!Number.isFinite(left) || !Number.isFinite(right)) {
      nonFinite += 1;
      continue;
    }
    sumSqL += left * left;
    sumSqR += right * right;
    peak = Math.max(peak, Math.abs(left), Math.abs(right));
  }
  return {
    channels,
    sampleRate,
    bitDepth,
    frames,
    rmsLeft: Math.sqrt(sumSqL / Math.max(1, frames)),
    rmsRight: Math.sqrt(sumSqR / Math.max(1, frames)),
    peak,
    nonFinite,
  };
}

/** Read a Playwright download's complete raw bytes from disk. */
async function readDownloadBytes(download: Download): Promise<Buffer> {
  const path = await download.path();
  expect(path).not.toBeNull();
  return readFileSync(path as string);
}

/** Confirm that returning from Studio and refreshing do not relabel or replace the receipt. */
async function verifyDeliveryRecord(
  page: Page,
  receiptId: string,
  candidateId: string,
  constraintDigest: string,
) {
  const refresh = page.getByRole("button", { name: "Refresh preflight", exact: true });
  await expect(refresh).toBeEnabled();
  const [readiness] = await Promise.all([
    page.waitForResponse((res) => res.url().endsWith("/api/v1/context-profile/readiness-inputs")),
    refresh.click(),
  ]);
  expect(readiness.status()).toBe(200);
  await expect(refresh).toBeEnabled();
  const record = page.getByRole("region", { name: "What happened", exact: true });
  await expect(record.getByText("Sensor confidence at request").locator(".."))
    .toContainText("measured with quality");
  await expect(record.getByText("Qualification at request").locator(".."))
    .toContainText("qualified");

  const [download] = await Promise.all([
    page.waitForEvent("download"),
    record.getByRole("button", { name: "Export this record" }).click(),
  ]);
  expect(download.suggestedFilename()).toBe(`fluctara-delivery-${receiptId}.json`);
  const bytes = await readDownloadBytes(download);
  const exported: unknown = JSON.parse(bytes.toString("utf8"));
  expect(exported).toMatchObject({
    schema: "fluctara.delivery-explanation-export.v1",
    request: { candidate_id: candidateId },
    compile: { selected_candidate_id: candidateId, constraint_sha256: constraintDigest },
    delivery: { receipt_id: receiptId, event_count: 3 },
  });
  expect(bytes.includes("requestEvidence")).toBe(false);
  expect(bytes.includes("CTX-SENSOR-QUALITY")).toBe(false);
  expect(bytes.includes("measured with quality")).toBe(false);
}

/** Assert the listener's real reward progress row directly in runtime.db (fails closed). */
function assertStoredRewardProgress(
  runtimeDb: string,
  userId: string,
  receiptId: string,
): {
  xp: number;
  coins: number;
  achievements: string[];
  sessionsCompleted: number;
  listeningSeconds: number;
} {
  const rows = queryRows<{ data_json: string }>(
    runtimeDb,
    "SELECT data_json FROM generic_store WHERE engine = 'gamification' AND entity_type = 'progress' AND entity_id = ?",
    userId,
  );
  if (rows.length !== 1) {
    throw new Error(
      `Expected exactly one gamification progress row for ${userId}, found ${rows.length}`,
    );
  }
  const parsed = JSON.parse(rows[0].data_json) as {
    xp?: number;
    coins?: number;
    achievements?: string[];
    listening?: {
      sessions_completed?: number;
      listening_seconds?: number;
      receipts?: Record<string, { seconds?: number; counted?: boolean }>;
    };
  };
  const receiptEntry = parsed.listening?.receipts?.[receiptId];
  if (!receiptEntry || receiptEntry.counted !== true || Number(receiptEntry.seconds ?? 0) < 60) {
    throw new Error(
      `Expected runtime.db progress for ${userId} to count receipt ${receiptId} (>= 60 s), found ${JSON.stringify(parsed.listening)}`,
    );
  }
  return {
    xp: Number(parsed.xp ?? 0),
    coins: Number(parsed.coins ?? 0),
    achievements: parsed.achievements ?? [],
    sessionsCompleted: Number(parsed.listening?.sessions_completed ?? 0),
    listeningSeconds: Number(parsed.listening?.listening_seconds ?? 0),
  };
}

/** Block any external network request so the chain runs strictly against local real servers. */
async function blockExternalRequests(page: Page): Promise<void> {
  await page.route("**/*", (route) => {
    const target = new URL(route.request().url());
    if (target.hostname !== "localhost" && target.hostname !== "127.0.0.1") {
      throw new Error(`Chain C2 attempted an external request to ${target.origin}`);
    }
    return route.continue();
  });
}

test.describe("Chain C2 — Real listening session", () => {
  test.beforeEach(async ({ page }) => {
    await blockExternalRequests(page);
  });

  test("sign-in, protocol choice, compiled stream, native PyO3 render, WASM worklet playback, progress overview and history export", async ({
    page,
  }) => {
    // Accommodates the genuine >= 60 s server-timed delivery interval (no fake clock).
    const state = readState();
    expect(state.native_engine.has_rust).toBe(true);
    const listenerId = state.listener.user.id;
    const listenerAuth = { Authorization: `Bearer ${state.listener.token}` };
    const bystanderAuth = { Authorization: `Bearer ${state.bystander.token}` };

    // Negative control (isolation rule): runtime launcher refuses pre-existing leftover state.
    const leftoverDir = mkdtempSync(join(tmpdir(), "fluctara-c2-leftover-"));
    try {
      const leftoverState = join(leftoverDir, "leftover-c2.json");
      const sentinel = '{"leftover": true}\n';
      writeFileSync(leftoverState, sentinel, "utf8");
      const backendRoot = resolve(process.env.FLUCTARA_E2E_BACKEND_ROOT ?? "../FLUCTARA");
      const python = resolve(
        backendRoot,
        process.env.FLUCTARA_TEST_RUNTIME_PYTHON ?? ".venv/bin/python",
      );
      const script = resolve(backendRoot, "tests/e2e/serve_listening_session_runtime.py");
      const refused = spawnSync(
        python,
        [script, "--state", leftoverState, "--port", "0", "--app-origin", "http://localhost:3119"],
        {
          cwd: backendRoot,
          env: {
            ...process.env,
            PYTHONPATH: resolve(backendRoot, "src"),
          },
          encoding: "utf8",
          timeout: HANGING_STEP_MS,
        },
      );
      expect(refused.status).toBe(2);
      expect(refused.stderr).toContain("state file already exists");
      expect(readFileSync(leftoverState, "utf8")).toBe(sentinel);
    } finally {
      rmSync(leftoverDir, { recursive: true, force: true });
    }

    // Step 1: Sign in through the real /login UI and verify clean empty initial stores.
    await page.goto("/login", { waitUntil: "networkidle" });
    await page.getByPlaceholder("Email", { exact: true }).fill(state.listener.user.email);
    await page.getByPlaceholder("Password (min 8 characters)", { exact: true }).fill(
      state.listener.password,
    );
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await page.waitForURL("**/session");

    const cookies = await page.context().cookies();
    expect(cookies.some((cookie) => cookie.name === "fl_access")).toBe(true);
    expect(cookies.some((cookie) => cookie.name === "fl_csrf")).toBe(true);

    const meResponse = await page.request.get("/api/v1/auth/me");
    expect(meResponse.status()).toBe(200);
    expect(((await meResponse.json()) as { id: string }).id).toBe(listenerId);

    // The server counts whole minutes per local day. Pick the zone where it is now about noon, so
    // that a run near midnight UTC does not split the listening minute between two days.
    // POSIX names count west of Greenwich, so Etc/GMT+3 is three hours behind UTC.
    const hoursBehind = new Date().getUTCHours() - 12;
    const noonZone = `Etc/GMT${hoursBehind < 0 ? "" : "+"}${hoursBehind}`;
    const zoneResponse = await page.request.put(
      `${state.api_url}/api/v1/gamification/streak/settings`,
      { headers: listenerAuth, data: { time_zone: noonZone } },
    );
    expect(zoneResponse.status()).toBe(200);

    // Baseline check: zero session history and zero reward XP before starting.
    const baselineSummary = await page.request.get("/api/v1/progress/summary");
    expect(baselineSummary.status()).toBe(200);
    const baselineProgress = (await baselineSummary.json()) as {
      progress: { xp: number; sessions_completed: number };
    };
    expect(baselineProgress.progress.xp).toBe(0);
    expect(baselineProgress.progress.sessions_completed).toBe(0);
    expect(
      queryRows<{ total: number }>(
        state.stores.runtime_db,
        "SELECT COUNT(*) AS total FROM session_history_records WHERE owner_id = ?",
        listenerId,
      )[0]?.total,
    ).toBe(0);

    // Step 2: Protocol choice, route compilation, signed stream token and playback start on /session.
    await expect(
      page.getByRole("button", { name: state.candidate.display_name, exact: true }),
    ).toHaveAttribute("aria-pressed", "true");
    const compileButton = page.getByRole("button", {
      name: "Compile current setup",
      exact: true,
    });
    await expect(compileButton).toBeEnabled();

    const compileRespPromise = page.waitForResponse(
      (res) =>
        res.url().includes("/api/v1/personalization/constraint-compile/registered") &&
        res.request().method() === "POST",
    );
    const receiptRespPromise = page.waitForResponse(
      (res) =>
        res.url().endsWith("/api/v1/delivery/receipts") && res.request().method() === "POST",
    );
    const historyRespPromise = page.waitForResponse(
      (res) =>
        res.url().endsWith("/api/v1/session-history") && res.request().method() === "POST",
    );
    const tokenRespPromise = page.waitForResponse(
      (res) => res.url().endsWith("/api/v1/stream/tokens") && res.request().method() === "POST",
    );

    await compileButton.click();

    const [compileResp, receiptResp, historyResp, tokenResp] = await Promise.all([
      compileRespPromise,
      receiptRespPromise,
      historyRespPromise,
      tokenRespPromise,
    ]);
    expect(compileResp.status()).toBe(200);
    expect(receiptResp.status()).toBe(201);
    expect(historyResp.status()).toBe(201);
    expect(tokenResp.status()).toBe(200);

    const compiledBody = (await compileResp.json()) as {
      constraint_sha256: string;
      duration_ns: number;
      compilation: { ir_sha256: string };
    };
    const receiptBody = (await receiptResp.json()) as { receipt_id: string };
    const historyBody = (await historyResp.json()) as { history_id: string };
    const preparedTokenBody = (await tokenResp.json()) as {
      token: string;
      url: string;
      admission_id: string | null;
    };
    const receiptId = receiptBody.receipt_id;
    const historyId = historyBody.history_id;
    expect(compiledBody.duration_ns).toBe(state.candidate.duration_s * 1_000_000_000);
    expect(preparedTokenBody.admission_id).toBeNull();

    await expect(page.getByText("Compiled and ready. Playback has not started.")).toBeVisible();
    await expect(page.getByRole("link", { name: "Open history", exact: true })).toHaveAttribute(
      "href",
      `/history#${historyId}`,
    );

    // Negative controls on the HKDF-signed stream token boundary:
    // (a) unactivated prepared token cannot fetch audio directly;
    const unactivatedAudio = await page.request.get(
      `/api/v1/stream/audio?token=${encodeURIComponent(preparedTokenBody.token)}`,
    );
    expect(unactivatedAudio.status()).toBe(403);
    // (b) tampered signature is refused with 401;
    const tamperedToken = `${preparedTokenBody.token.slice(0, -4)}0000`;
    const tamperedAudio = await page.request.get(
      `/api/v1/stream/audio?token=${encodeURIComponent(tamperedToken)}`,
    );
    expect(tamperedAudio.status()).toBe(401);
    // (c) bystander cannot activate listener's owner-bound prepared token (403).
    const crossActivate = await page.request.post(
      `${state.api_url}/api/v1/stream/activate`,
      {
        headers: bystanderAuth,
        data: { token: preparedTokenBody.token, intent_id: "c2-bystander-hijack" },
      },
    );
    expect(crossActivate.status()).toBe(403);

    // Start real playback of the compiled stream in the browser.
    const activateRespPromise = page.waitForResponse(
      (res) => res.url().endsWith("/api/v1/stream/activate") && res.request().method() === "POST",
    );
    const streamAudioRespPromise = page.waitForResponse(
      (res) =>
        res.url().includes("/api/v1/stream/audio?token=") && res.request().method() === "GET",
    );
    const startedRespPromise = page.waitForResponse(
      (res) =>
        res.url().includes("/api/v1/membership/listening/admissions/") &&
        res.url().endsWith("/started") &&
        res.request().method() === "POST",
    );
    const deliveredRespPromise = page.waitForResponse(
      (res) =>
        res.url().includes(`/api/v1/delivery/receipts/${receiptId}/events`) &&
        res.request().method() === "POST" &&
        (res.request().postData() ?? "").includes('"checkpoint":"delivered"'),
    );

    await page.getByRole("button", { name: "Play", exact: true }).click();

    const [activateResp, streamAudioResp, startedResp, deliveredResp] = await Promise.all([
      activateRespPromise,
      streamAudioRespPromise,
      startedRespPromise,
      deliveredRespPromise,
    ]);
    const deliveredWallMs = Date.now();
    expect(activateResp.status()).toBe(200);
    expect([200, 206]).toContain(streamAudioResp.status());
    expect(streamAudioResp.headers()["content-type"]).toContain("audio/wav");
    expect(startedResp.status()).toBe(200);
    expect(deliveredResp.status()).toBe(200);

    const activatedBody = (await activateResp.json()) as { admission_id: string; token: string };
    expect(activatedBody.admission_id).toBeTruthy();

    await expect(page.getByText("Playing locally; delivery receipt reconciled.")).toBeVisible();
    const nowPlayingBar = page.getByRole("region", { name: "Now playing" });
    await expect(nowPlayingBar).toBeVisible();
    await expect(nowPlayingBar.getByText("Compiled session")).toBeVisible();

    // Direct store and filesystem checks: billing.db listening admission + rendered WAV in stream cache.
    const admissionRows = queryRows<{ status: string; duration_s: number; user_id: string }>(
      state.stores.billing_db,
      "SELECT status, duration_s, user_id FROM listening_admissions WHERE admission_id = ?",
      activatedBody.admission_id,
    );
    expect(admissionRows).toEqual([
      { status: "started", duration_s: state.candidate.duration_s, user_id: listenerId },
    ]);

    const cachedFiles = readdirSync(state.stores.stream_cache_dir).filter((name) =>
      name.endsWith(".wav"),
    );
    expect(cachedFiles.length).toBeGreaterThanOrEqual(1);
    const cachedWavHeader = readFileSync(
      join(state.stores.stream_cache_dir, cachedFiles[0]),
    ).subarray(0, 12);
    expect(cachedWavHeader.toString("ascii", 0, 4)).toBe("RIFF");
    expect(cachedWavHeader.toString("ascii", 8, 12)).toBe("WAVE");

    // Step 3: Navigate within the SPA to /studio while the compiled stream keeps playing,
    // and execute a real native PyO3 engine render (RustNoiseGenerator) through the UI.
    const primaryNav = page.getByRole("navigation", { name: "Primary" });
    const createGroup = primaryNav
      .locator("details")
      .filter({ has: page.locator('a[href="/studio"]') });
    if ((await createGroup.getAttribute("open")) === null) {
      await createGroup.locator("summary").click();
    }
    await createGroup.locator('a[href="/studio"]').click();
    await page.waitForURL("**/studio");

    // Persistent player stayed active across client-side navigation.
    await expect(nowPlayingBar).toBeVisible();
    await expect(nowPlayingBar.getByText("Compiled session")).toBeVisible();

    const capacityRegion = page.getByRole("region", { name: "Render capacity and results" });
    await expect(capacityRegion.getByRole("status")).toContainText("100 of 100");

    await page.getByRole("button", { name: "Noise", exact: true }).click();
    await page.getByLabel("Duration (s)", { exact: true }).fill("1");
    await page.getByRole("button", { name: "Generate", exact: true }).click();

    await expect(
      page.getByText("Ready: Noise · revision 1. Press Play to listen."),
    ).toBeVisible({ timeout: HANGING_STEP_MS });
    await expect(capacityRegion.getByRole("status")).toContainText("99 of 100");

    const [wavDownload] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("link", { name: "Download WAV", exact: true }).click(),
    ]);
    const wavBytes = await readDownloadBytes(wavDownload);
    const wavSha256 = createHash("sha256").update(wavBytes).digest("hex");
    const decoded = decodePcm16Wav(wavBytes);
    expect(decoded.channels).toBe(2);
    expect(decoded.sampleRate).toBe(44_100);
    expect(decoded.frames).toBe(44_100);
    expect(decoded.nonFinite).toBe(0);
    expect(decoded.rmsLeft).toBeGreaterThan(0.01);
    expect(decoded.rmsRight).toBeGreaterThan(0.01);
    expect(decoded.peak).toBeLessThanOrEqual(1.0);

    // Direct billing.db assertion: the native render settled with the exact WAV SHA-256.
    const renderOps = queryRows<{
      resource: string;
      status: string;
      artifact_sha256: string | null;
    }>(
      state.stores.billing_db,
      "SELECT resource, status, artifact_sha256 FROM resource_operations WHERE owner = ? AND resource = 'audio_generations'",
      listenerId,
    );
    expect(renderOps).toEqual([
      { resource: "audio_generations", status: "succeeded", artifact_sha256: wavSha256 },
    ]);

    // Step 4: Playback in the shipped WebAssembly AudioWorklet on /closedloop (second tab,
    // so Tab 1's compiled listening session never pauses during its server-timed interval).
    const workletPage = await page.context().newPage();
    try {
      await blockExternalRequests(workletPage);
      await workletPage.addInitScript(() => {
        const violations: string[] = [];
        Object.assign(window, { __c2CspViolations: violations });
        document.addEventListener("securitypolicyviolation", (event) => {
          violations.push(`${event.violatedDirective}:${event.blockedURI}`);
        });
      });

      const wasmStatuses: number[] = [];
      const workletJsStatuses: number[] = [];
      workletPage.on("response", (res) => {
        const pathname = new URL(res.url()).pathname;
        if (/\/fluctara_worklet_wasm_bg(\.[0-9a-f]+)?\.wasm$/.test(pathname)) {
          wasmStatuses.push(res.status());
        }
        if (/\/closedloop-worklet(\.[0-9a-f]+)?\.js$/.test(pathname)) {
          workletJsStatuses.push(res.status());
        }
      });

      const clResponse = await workletPage.goto("/closedloop", { waitUntil: "networkidle" });
      expect(clResponse?.headers()["cross-origin-opener-policy"]).toBe("same-origin");
      expect(clResponse?.headers()["cross-origin-embedder-policy"]).toBe("require-corp");
      expect(clResponse?.headers()["cross-origin-resource-policy"]).toBe("same-origin");
      expect(await workletPage.evaluate(() => globalThis.crossOriginIsolated === true)).toBe(true);

      await workletPage.getByRole("button", { name: "Start session", exact: true }).click();
      await expect(workletPage.getByRole("button", { name: "Stop session", exact: true })).toBeVisible();
      await expect.poll(() => wasmStatuses.includes(200)).toBe(true);
      await expect.poll(() => workletJsStatuses.includes(200)).toBe(true);
      await expect(
        workletPage.getByRole("region", { name: "Now playing" }).getByText("Closed-loop · 0.1 Hz RSA"),
      ).toBeVisible();

      // Prove deterministic WASM AudioWorklet PCM synthesis and telemetry in AudioWorkletGlobalScope.
      const workletProof = await workletPage.evaluate(async () => {
        const manifestResp = await fetch("/runtime-module-integrity.json");
        if (!manifestResp.ok) throw new Error(`Manifest HTTP ${manifestResp.status}`);
        const manifest = (await manifestResp.json()) as { immutable: Record<string, string> };
        const wasmResp = await fetch(manifest.immutable["/fluctara_worklet_wasm_bg.wasm"]);
        if (!wasmResp.ok) throw new Error(`WASM HTTP ${wasmResp.status}`);
        const wasmBytes = await wasmResp.arrayBuffer();
        const wasmModule = await WebAssembly.compile(wasmBytes);

        const ctx = new OfflineAudioContext(2, 24_000, 48_000);
        await ctx.audioWorklet.addModule(manifest.immutable["/closedloop-worklet.js"]);
        const node = new AudioWorkletNode(ctx, "fluctara-closedloop-worklet-v1", {
          numberOfInputs: 0,
          numberOfOutputs: 1,
          outputChannelCount: [2],
          processorOptions: {
            wasmModule,
            mode: "theta_gamma_pac",
            outputLatencyMs: 8,
            isBluetoothA2dp: false,
            latencyMeasured: true,
            reportEveryQuanta: 4,
            postPortTelemetry: true,
          },
        });
        let telemetryCount = 0;
        node.port.onmessage = (event: MessageEvent) => {
          if (event.data?.type === "telemetry" && Array.isArray(event.data.values)) {
            telemetryCount += 1;
          }
        };
        const thetaSamples = Array.from({ length: 250 }, (_, i) =>
          40 * Math.cos((2 * Math.PI * 6 * i) / 250),
        );
        const injectAtS = 128 / 48_000;
        void ctx.suspend(injectAtS).then(() => {
          node.port.postMessage({
            type: "ingest",
            slotIdx: 1,
            samples: thetaSamples,
            sampleRateHz: 250,
            clockUncertaintyNs: 500_000,
            qualityFlagCode: 0,
            enqueueMs: injectAtS * 1000,
          });
          setTimeout(() => {
            void ctx.resume();
          }, 20);
        });
        node.connect(ctx.destination);
        const rendered = await ctx.startRendering();
        await new Promise((resolveDelay) => setTimeout(resolveDelay, 25));
        const left = rendered.getChannelData(0);
        const right = rendered.getChannelData(1);
        let sumSqL = 0;
        let sumSqR = 0;
        let sumSqDiff = 0;
        let nonFinite = 0;
        for (let i = 0; i < left.length; i += 1) {
          const l = left[i];
          const r = right[i];
          if (!Number.isFinite(l) || !Number.isFinite(r)) {
            nonFinite += 1;
            continue;
          }
          sumSqL += l * l;
          sumSqR += r * r;
          sumSqDiff += (l - r) * (l - r);
        }
        return {
          wasmByteLength: wasmBytes.byteLength,
          telemetryCount,
          nonFinite,
          rmsL: Math.sqrt(sumSqL / left.length),
          rmsR: Math.sqrt(sumSqR / right.length),
          dichoticRmsDiff: Math.sqrt(sumSqDiff / left.length),
        };
      });
      expect(workletProof.wasmByteLength).toBeLessThanOrEqual(120_000);
      expect(workletProof.nonFinite).toBe(0);
      expect(workletProof.telemetryCount).toBeGreaterThan(0);
      expect(workletProof.rmsL).toBeGreaterThan(0.005);
      expect(workletProof.rmsR).toBeGreaterThan(0.005);
      expect(workletProof.dichoticRmsDiff).toBeGreaterThan(0.005);

      await workletPage.getByRole("button", { name: "Stop session", exact: true }).click();
      await expect(
        workletPage.getByRole("button", { name: "Start session", exact: true }),
      ).toBeVisible();
      const cspViolations = await workletPage.evaluate(
        () => (window as unknown as { __c2CspViolations?: string[] }).__c2CspViolations ?? [],
      );
      expect(cspViolations).toEqual([]);
    } finally {
      await workletPage.close();
    }

    // Step 5: Return to /session via the persistent Now playing bar, complete >= 60 s of real
    // server-timed delivery, click Stop, and assert automatic receipt closure + reward award.
    await nowPlayingBar.getByRole("link", { name: "Open session", exact: true }).click();
    await page.waitForURL("**/session");
    await expect(page.getByText("Playing locally; delivery receipt reconciled.")).toBeVisible();

    const remainingMs = 61_500 - (Date.now() - deliveredWallMs);
    if (remainingMs > 0) {
      await page.waitForTimeout(remainingMs);
    }

    const stoppedRespPromise = page.waitForResponse(
      (res) =>
        res.url().includes(`/api/v1/delivery/receipts/${receiptId}/events`) &&
        res.request().method() === "POST" &&
        (res.request().postData() ?? "").includes('"checkpoint":"stopped"'),
    );
    const awardRespPromise = page.waitForResponse(
      (res) =>
        res.url().endsWith(`/api/v1/gamification/sessions/${historyId}/award`) &&
        res.request().method() === "POST",
    );

    await page.getByRole("button", { name: "Stop", exact: true }).first().click();

    const [stoppedResp, awardResp] = await Promise.all([stoppedRespPromise, awardRespPromise]);
    expect(stoppedResp.status()).toBe(200);
    expect(awardResp.status()).toBe(200);

    const awardBody = (await awardResp.json()) as {
      new_seconds: number;
      xp: number;
      coins: number;
      session_counted: boolean;
      achievements_earned: string[];
    };
    expect(awardBody.new_seconds).toBeGreaterThanOrEqual(60);
    expect(awardBody.session_counted).toBe(true);
    expect(awardBody.xp).toBe(60);
    expect(awardBody.coins).toBe(10);
    expect(awardBody.achievements_earned).toContain("first_session");

    await expect(page.getByText("Stopped locally; receipt updated.")).toBeVisible();
    await expect(
      page.getByText("Session time recorded: 1 min, +60 XP, +10 coins, 1 achievement."),
    ).toBeVisible();

    // Direct delivery.db verification: 3 authenticated events and >= 60 s server-timed interval.
    const receiptRows = queryRows<{ owner_id: string; event_count: number }>(
      state.stores.delivery_db,
      "SELECT owner_id, event_count FROM delivery_receipts WHERE receipt_id = ?",
      receiptId,
    );
    expect(receiptRows).toEqual([{ owner_id: listenerId, event_count: 3 }]);
    const eventRows = queryRows<{ sequence: number; event_json: string; received_at: string | null }>(
      state.stores.delivery_db,
      "SELECT sequence, event_json, received_at FROM delivery_events WHERE receipt_id = ? ORDER BY sequence ASC",
      receiptId,
    );
    expect(eventRows.map((row) => (JSON.parse(row.event_json) as { checkpoint: string }).checkpoint)).toEqual([
      "compiled",
      "delivered",
      "stopped",
    ]);
    const deliveredServerMs = Date.parse(eventRows[1].received_at ?? "");
    const stoppedServerMs = Date.parse(eventRows[2].received_at ?? "");
    expect(stoppedServerMs - deliveredServerMs).toBeGreaterThanOrEqual(60_000);

    // Direct runtime.db (app.db) verification of persisted rewards and session count.
    const storedProgress = assertStoredRewardProgress(
      state.stores.runtime_db,
      listenerId,
      receiptId,
    );
    expect(storedProgress.xp).toBe(60);
    expect(storedProgress.coins).toBe(10);
    expect(storedProgress.sessionsCompleted).toBe(1);
    expect(storedProgress.listeningSeconds).toBeGreaterThanOrEqual(60);
    expect(storedProgress.achievements).toContain("first_session");

    await verifyDeliveryRecord(
      page, receiptId, state.candidate.candidate_id, compiledBody.constraint_sha256,
    );

    // Step 6: Progress overview (/progress) displays the live server-timed session rewards & achievement.
    await page.goto("/progress", { waitUntil: "networkidle" });
    const m = progressMessages("en");
    const rewardsRegion = page.getByRole("region", { name: m.rewards });
    await expect(rewardsRegion).toBeVisible();
    const rewardValue = (label: string) =>
      rewardsRegion
        .locator("div")
        .filter({ has: page.locator("dt").getByText(label, { exact: true }) })
        .locator("dd");
    await expect(rewardValue(m.level)).toHaveText("1");
    await expect(rewardValue(m.xp)).toHaveText("60");
    await expect(rewardValue(m.next)).toHaveText("40");
    await expect(rewardValue(m.coins)).toHaveText("10");
    await expect(rewardValue(m.streak)).toHaveText("1");
    await expect(rewardValue(m.best)).toHaveText("1");

    const achievementsRegion = page.getByRole("region", { name: m.achievements });
    await expect(achievementsRegion.getByText("First Step", { exact: true })).toBeVisible();
    await expect(achievementsRegion.getByText(m.earned, { exact: true })).toBeVisible();
    await expect(achievementsRegion.getByText(m.noEarned, { exact: true })).toHaveCount(0);

    // Step 7: History overview, safe reconstruction and real history export download (/history).
    await page.goto("/history", { waitUntil: "networkidle" });
    await expect(page.getByText("Original record", { exact: true })).toBeVisible();
    await expect(
      page.getByRole("heading", {
        name: `${state.candidate.programme_id} · ${state.candidate.programme_version}`,
      }),
    ).toBeVisible();
    await expect(page.getByText(receiptId, { exact: true })).toBeVisible();
    await expect(page.getByText("Exact reconstruction is currently eligible.")).toBeVisible();

    await page.getByRole("button", { name: "Reconstruct safely", exact: true }).click();
    await expect(
      page.getByRole("heading", { name: "Reconstructed — not replayed through a device" }),
    ).toBeVisible();
    await expect(
      page.getByText(
        `Exact compiler digest match for ${state.candidate.programme_id} ${state.candidate.programme_version}. No playback or physical output started.`,
      ),
    ).toBeVisible();

    const [exportDownload] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: "Export history", exact: true }).click(),
    ]);
    expect(exportDownload.suggestedFilename()).toBe("fluctara-session-history.json");
    const exported = JSON.parse(
      (await readDownloadBytes(exportDownload)).toString("utf8"),
    ) as HistoryExportPayload;
    expect(exported.entries).toHaveLength(1);
    expect(exported.entries[0].history_id).toBe(historyId);
    expect(exported.entries[0].receipt_id).toBe(receiptId);
    expect(exported.entries[0].receipt_status).toBe("complete");
    expect(exported.entries[0].programme_id).toBe(state.candidate.programme_id);
    expect(exported.entries[0].programme_version).toBe(state.candidate.programme_version);
    expect(exported.entries[0].candidate_id).toBe(state.candidate.candidate_id);
    expect(exported.entries[0].constraint_sha256).toBe(compiledBody.constraint_sha256);
    expect(exported.entries[0].ir_sha256).toBe(compiledBody.compilation.ir_sha256);
    expect(exported.entries[0].replay.eligible).toBe(true);

    const historyDbRows = queryRows<{ history_id: string; owner_id: string }>(
      state.stores.runtime_db,
      "SELECT history_id, owner_id FROM session_history_records WHERE owner_id = ?",
      listenerId,
    );
    expect(historyDbRows).toEqual([{ history_id: historyId, owner_id: listenerId }]);

    // Cross-account isolation: bystander sees zero progress, zero history and 404 on receipt.
    const bystanderProgressResp = await page.request.get(
      `${state.api_url}/api/v1/progress/summary`,
      { headers: bystanderAuth },
    );
    expect(bystanderProgressResp.status()).toBe(200);
    const bystanderProgress = (await bystanderProgressResp.json()) as {
      progress: { xp: number; sessions_completed: number; achievements: string[] };
    };
    expect(bystanderProgress.progress.xp).toBe(0);
    expect(bystanderProgress.progress.sessions_completed).toBe(0);
    expect(bystanderProgress.progress.achievements).toEqual([]);

    const bystanderHistoryResp = await page.request.get(
      `${state.api_url}/api/v1/session-history/export`,
      { headers: bystanderAuth },
    );
    expect(bystanderHistoryResp.status()).toBe(200);
    expect(((await bystanderHistoryResp.json()) as HistoryExportPayload).entries).toEqual([]);

    const bystanderReceiptResp = await page.request.get(
      `${state.api_url}/api/v1/delivery/receipts/${receiptId}`,
      { headers: bystanderAuth },
    );
    expect(bystanderReceiptResp.status()).toBe(404);

    // Self-check negative control: broken store assertion fails closed when given wrong receipt.
    expect(() =>
      assertStoredRewardProgress(state.stores.runtime_db, listenerId, "receipt-nonexistent"),
    ).toThrow(/Expected runtime\.db progress/);

    // Sanity check listener token still resolves its own summary cleanly.
    const listenerSummaryFinal = await page.request.get(
      `${state.api_url}/api/v1/progress/summary`,
      { headers: listenerAuth },
    );
    expect(listenerSummaryFinal.status()).toBe(200);
  });
});
