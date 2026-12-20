// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Chain C4 real purchase-to-download end-to-end action chain

import { expect, test, type Download, type Page } from "@playwright/test";
import { spawnSync } from "node:child_process";
import { createHash, createHmac } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";

interface SeededAccount {
  id: string;
  email: string;
  password: string;
}

interface C4RuntimeState {
  api_url: string;
  app_origin: string;
  public_site_url: string;
  polar_sandbox_url: string;
  merchant_id: string;
  polar_webhook_secret: string;
  polar_product_id: string;
  programme_id: string;
  programme_slug: string;
  programme_version: string;
  sku_id: string;
  asset_id: string;
  asset_media_type: string;
  asset_sha256: string;
  asset_byte_length: number;
  asset_path: string;
  currency: string;
  unit_amount_minor: number;
  buyer: SeededAccount;
  bystander: SeededAccount;
  operator: SeededAccount;
  stores: {
    auth_db: string;
    runtime_db: string;
    billing_db: string;
    webhook_replay_db: string;
    mail_db: string;
    rights_db: string;
    delivery_db: string;
    asset_root: string;
  };
}

interface DeliveryTicketPayload {
  ticket: {
    delivery_id: string;
    entitlement_id: string;
    state: string;
    asset: {
      asset_id: string;
      artifact_sha256: string;
      byte_length: number;
    };
  };
  token: string;
  download_path: string;
}

interface PurchaseExportFile {
  export: {
    schema_name: string;
    subject_user_id: string;
    exported_at: string;
    orders: Array<{
      order: { order_id: string; sku_id: string; state: string };
      entitlements: Array<{ entitlement_id: string; state: string }>;
    }>;
    assets: Array<{ asset_id: string; artifact_sha256: string; byte_length: number }>;
  };
  export_sha256: string;
}

const STATE_PATH = resolve(process.cwd(), "output/playwright/chains-c4-state.json");
const BACKEND_ROOT = resolve(process.env.FLUCTARA_E2E_BACKEND_ROOT ?? "../FLUCTARA");
const PYTHON_BIN = resolve(
  BACKEND_ROOT,
  process.env.FLUCTARA_TEST_RUNTIME_PYTHON ?? ".venv/bin/python",
);

/** Load the live Chain C4 disposable backend state file written before startup. */
function readState(): C4RuntimeState {
  return JSON.parse(readFileSync(STATE_PATH, "utf8")) as C4RuntimeState;
}

/** Execute a read-only SQLite inspection query against one isolated store. */
function withSqliteReadonly<T>(dbPath: string, fn: (db: DatabaseSync) => T): T {
  const db = new DatabaseSync(dbPath, { readOnly: true });
  try {
    return fn(db);
  } finally {
    db.close();
  }
}

/** Return lowercase hex SHA-256 of raw bytes. */
function sha256Hex(bytes: Buffer | Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}

/** Canonical JSON serialisation matching the backend purchase-export digest contract. */
function stableJson(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stableJson).join(",")}]`;
  const record = value as Record<string, unknown>;
  return `{${Object.keys(record)
    .sort()
    .map((key) => `${JSON.stringify(key)}:${stableJson(record[key])}`)
    .join(",")}}`;
}

/** Sign a payload using the Standard Webhooks v1 HMAC-SHA256 header format. */
function signStandardWebhook(
  whsec: string,
  messageId: string,
  timestampSeconds: number,
  rawBody: string,
): Record<string, string> {
  const encodedSecret = whsec.startsWith("whsec_") ? whsec.slice("whsec_".length) : whsec;
  const key = Buffer.from(encodedSecret, "base64");
  const signature = createHmac("sha256", key)
    .update(`${messageId}.${timestampSeconds}.${rawBody}`, "utf8")
    .digest("base64");
  return {
    "Content-Type": "application/json",
    "webhook-id": messageId,
    "webhook-timestamp": String(timestampSeconds),
    "webhook-signature": `v1,${signature}`,
  };
}

/** Refuse any browser network request leaving loopback during the action chain. */
async function enforceLoopbackOnly(page: Page): Promise<string[]> {
  const external: string[] = [];
  await page.route("**/*", async (route) => {
    const rawUrl = route.request().url();
    if (rawUrl.startsWith("data:") || rawUrl.startsWith("blob:")) {
      await route.continue();
      return;
    }
    const parsed = new URL(rawUrl);
    if (parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1") {
      await route.continue();
      return;
    }
    external.push(rawUrl);
    await route.abort("blockedbyclient");
  });
  return external;
}

/** Read raw bytes from a Playwright Download artifact cleanly. */
async function readDownloadBytes(download: Download): Promise<Buffer> {
  const filePath = await download.path();
  if (!filePath) {
    throw new Error(`Playwright download had no local path: ${download.suggestedFilename()}`);
  }
  return readFileSync(filePath);
}

/** Decode a stereo PCM16 WAV file and compute channel RMS energy. */
function decodePcm16Wav(wav: Buffer): {
  sampleRate: number;
  channels: number;
  frames: number;
  rmsLeft: number;
  rmsRight: number;
} {
  if (wav.subarray(0, 4).toString("ascii") !== "RIFF" || wav.subarray(8, 12).toString("ascii") !== "WAVE") {
    throw new Error("Downloaded audio is not a RIFF/WAVE file");
  }
  let offset = 12;
  let sampleRate = 0;
  let channels = 0;
  let bitsPerSample = 0;
  let dataStart = -1;
  let dataLength = 0;
  while (offset + 8 <= wav.byteLength) {
    const id = wav.subarray(offset, offset + 4).toString("ascii");
    const size = wav.readUInt32LE(offset + 4);
    const bodyStart = offset + 8;
    if (id === "fmt ") {
      channels = wav.readUInt16LE(bodyStart + 2);
      sampleRate = wav.readUInt32LE(bodyStart + 4);
      bitsPerSample = wav.readUInt16LE(bodyStart + 14);
    } else if (id === "data") {
      dataStart = bodyStart;
      dataLength = size;
      break;
    }
    offset = bodyStart + size + (size % 2);
  }
  if (dataStart < 0 || channels !== 2 || bitsPerSample !== 16) {
    throw new Error(
      `Unexpected WAV structure: channels=${channels}, bits=${bitsPerSample}, dataStart=${dataStart}`,
    );
  }
  const frames = Math.floor(dataLength / 4);
  let sumSqLeft = 0;
  let sumSqRight = 0;
  for (let i = 0; i < frames; i += 1) {
    const left = wav.readInt16LE(dataStart + i * 4) / 32_768;
    const right = wav.readInt16LE(dataStart + i * 4 + 2) / 32_768;
    sumSqLeft += left * left;
    sumSqRight += right * right;
  }
  return {
    sampleRate,
    channels,
    frames,
    rmsLeft: Math.sqrt(sumSqLeft / Math.max(1, frames)),
    rmsRight: Math.sqrt(sumSqRight / Math.max(1, frames)),
  };
}

/** Read the current `fl_csrf` cookie value for mutating same-origin browser API calls. */
async function readCsrfCookie(page: Page): Promise<string> {
  const cookies = await page.context().cookies("http://localhost:3121");
  const csrf = cookies.find((cookie) => cookie.name === "fl_csrf")?.value ?? "";
  expect(csrf.length).toBeGreaterThan(10);
  return csrf;
}

/** Sign in via the real `/login` form and confirm session cookies are issued. */
async function signInViaUi(page: Page, account: SeededAccount): Promise<void> {
  await page.goto("http://localhost:3121/login");
  await page.locator('input[type="email"]').fill(account.email);
  await page.locator('input[type="password"]').fill(account.password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).not.toHaveURL(/\/login$/);
  await readCsrfCookie(page);
}

test.describe("Chain C4 — Real purchase to download", () => {
  test("negative control: leftover runtime state file is refused without overwriting", async () => {
    const tempDir = mkdtempSync(join(tmpdir(), "fluctara-c4-leftover-"));
    const stateFile = join(tempDir, "leftover-state.json");
    const sentinel = "leftover-c4-sentinel-bytes\n";
    writeFileSync(stateFile, sentinel, "utf8");
    try {
      const result = spawnSync(
        PYTHON_BIN,
        [
          resolve(BACKEND_ROOT, "tests/e2e/serve_purchase_to_download_runtime.py"),
          "--state",
          stateFile,
          "--port",
          "8829",
          "--app-origin",
          "http://localhost:3121",
        ],
        {
          encoding: "utf8",
          env: {
            ...process.env,
            PYTHONPATH: resolve(BACKEND_ROOT, "src"),
          },
          timeout: 30_000,
        },
      );
      expect(result.status).toBe(2);
      expect(result.stderr).toContain(stateFile);
      expect(readFileSync(stateFile, "utf8")).toBe(sentinel);
    } finally {
      rmSync(tempDir, { recursive: true, force: true });
    }
  });

  test("catalogue, sandbox checkout, signed webhook, entitlement, grant, verified download, G9/G11 replay refusal and guest recovery", async ({
    page,
    playwright,
  }) => {
    const state = readState();
    const externalRequests = await enforceLoopbackOnly(page);
    const consoleErrors: string[] = [];
    page.on("pageerror", (error) => consoleErrors.push(error.message));

    // Step 1 — Built public storefront catalogue & live Catalogue API (public site <-> API).
    await page.goto(`${state.public_site_url}/programmes/`);
    const instantCalmLink = page.locator('a[href="/programmes/instant-calm/"]').first();
    await expect(instantCalmLink).toBeVisible();
    await instantCalmLink.click();
    await expect(page).toHaveURL(new RegExp("/programmes/instant-calm/$"));
    await expect(page.getByRole("heading", { level: 1, name: "Instant Calm" })).toBeVisible();

    const audioForm = page
      .locator("form.purchase-form")
      .filter({ has: page.locator('input[name="sku_id"][value="instant-calm-audio"]') });
    await expect(audioForm).toHaveCount(1);
    const offerSkuId = await audioForm.locator('input[name="sku_id"]').inputValue();
    const offerLocale = await audioForm.locator('input[name="locale"]').inputValue();
    const termsVersion = await audioForm.locator('input[name="terms_version"]').inputValue();
    const licenceVersion = await audioForm.locator('input[name="media_licence_version"]').inputValue();
    const statutoryVersion = await audioForm
      .locator('input[name="statutory_rights_notice_version"]')
      .inputValue();

    expect(offerSkuId).toBe(state.sku_id);
    expect(offerLocale).toBe("en-GB");
    expect(termsVersion).toBeTruthy();
    expect(licenceVersion).toBeTruthy();
    expect(statutoryVersion).toBeTruthy();

    const catalogueResp = await page.request.get(
      `http://localhost:3121/api/v1/catalogue?locale=${encodeURIComponent(offerLocale)}&currency=${state.currency}`,
    );
    expect(catalogueResp.status()).toBe(200);
    const catalogueEtag = catalogueResp.headers()["etag"];
    expect(catalogueEtag).toBeTruthy();
    const catalogueJson = (await catalogueResp.json()) as {
      products: Array<{
        programme_id: string;
        slug: string;
        availability: string;
        price: { currency: string; unit_amount_minor: number };
        assets: Array<{ asset_id: string; artifact_sha256: string; byte_length: number }>;
      }>;
    };
    expect(catalogueJson.products).toHaveLength(1);
    expect(catalogueJson.products[0].programme_id).toBe(state.programme_id);
    expect(catalogueJson.products[0].slug).toBe(state.programme_slug);
    expect(catalogueJson.products[0].availability).toBe("available");
    expect(catalogueJson.products[0].price.currency).toBe(state.currency);
    expect(catalogueJson.products[0].price.unit_amount_minor).toBe(state.unit_amount_minor);
    expect(catalogueJson.products[0].assets[0].asset_id).toBe(state.asset_id);
    expect(catalogueJson.products[0].assets[0].artifact_sha256).toBe(state.asset_sha256);

    const notModifiedResp = await page.request.get(
      `http://localhost:3121/api/v1/catalogue?locale=${encodeURIComponent(offerLocale)}&currency=${state.currency}`,
      { headers: { "If-None-Match": catalogueEtag } },
    );
    expect(notModifiedResp.status()).toBe(304);

    // Step 2 — Sign in, confirm clean baseline stores, create order & Polar sandbox checkout.
    await signInViaUi(page, state.buyer);
    const csrf = await readCsrfCookie(page);
    await page.goto("http://localhost:3121/library");
    await expect(page.getByText("No active one-time purchase assets are available.")).toBeVisible();

    const bystanderApi = await playwright.request.newContext({ baseURL: "http://localhost:3121" });
    try {
      const bystanderLogin = await bystanderApi.post("/api/v1/auth/login", {
        data: { email: state.bystander.email, password: state.bystander.password },
      });
      expect(bystanderLogin.status()).toBe(200);
      const bystanderSession = (await bystanderLogin.json()) as { token: string; csrf: string };
      const bystanderToken = bystanderSession.token;
      const bystanderCsrf = bystanderSession.csrf;

    const orderResp = await page.request.post("http://localhost:3121/api/v1/orders", {
      headers: { "X-CSRF-Token": csrf },
      data: {
        idempotency_key: "c4-account-order-1",
        sku_id: offerSkuId,
      },
    });
    expect(orderResp.status()).toBe(201);
    const orderCreated = (await orderResp.json()) as {
      order: { order_id: string; sku_id: string; state: string; unit_amount_minor: number };
    };
    const orderId = orderCreated.order.order_id;
    expect(orderCreated.order.sku_id).toBe(state.sku_id);
    expect(orderCreated.order.state).toBe("created");
    expect(orderCreated.order.unit_amount_minor).toBe(state.unit_amount_minor);

    const checkoutResp = await page.request.post(
      `http://localhost:3121/api/v1/order-checkout/${encodeURIComponent(orderId)}`,
      {
        headers: { "X-CSRF-Token": csrf },
        data: { idempotency_key: "c4-account-checkout-1" },
      },
    );
    expect(checkoutResp.status()).toBe(201);
    const checkout = (await checkoutResp.json()) as {
      environment: string;
      checkout_id: string;
      order_id: string;
      attempt_id: string;
      provider_checkout_id: string;
      provider_product_id: string;
      redirect_url: string;
      state: string;
    };
    expect(checkout.environment).toBe("sandbox");
    expect(checkout.state).toBe("open");
    expect(checkout.provider_product_id).toBe(state.polar_product_id);
    expect(checkout.redirect_url).toMatch(/^https:\/\/sandbox\.polar\.sh\/checkout\/polar_c_/);

    withSqliteReadonly(state.stores.runtime_db, (db) => {
      const entCount = (
        db.prepare("SELECT COUNT(*) AS c FROM commerce_entitlements").get() as { c: number }
      ).c;
      expect(entCount).toBe(0);
      const chkRow = db
        .prepare("SELECT provider, provider_checkout_id FROM commerce_checkouts WHERE checkout_id = ?")
        .get(checkout.checkout_id) as { provider: string; provider_checkout_id: string } | undefined;
      expect(chkRow?.provider).toBe("polar");
      expect(chkRow?.provider_checkout_id).toBe(checkout.provider_checkout_id);
    });

    // Step 3 — Signed Polar webhook fulfilment, forged-signature refusal & replay refusal.
    const nowEpoch = Math.floor(Date.now() / 1000);
    const orderPaidEvent = {
      id: "polar-evt-c4-account-paid-1",
      type: "order.paid",
      timestamp: new Date(nowEpoch * 1000).toISOString(),
      data: {
        id: "polar-order-c4-account-1",
        paid: true,
        currency: state.currency.toLowerCase(),
        subtotal_amount: state.unit_amount_minor,
        tax_amount: 0,
        total_amount: state.unit_amount_minor,
        refunded_amount: 0,
        refunded_tax_amount: 0,
        invoice_number: "INV-C4-0001",
        is_invoice_generated: true,
        checkout_id: checkout.provider_checkout_id,
        product_id: state.polar_product_id,
        metadata: {
          fluctara_order_id: orderId,
          fluctara_attempt_id: checkout.attempt_id,
        },
        customer: {
          email: state.buyer.email,
          email_verified: true,
        },
      },
    };
    const orderPaidRaw = JSON.stringify(orderPaidEvent);

    // Negative control: invalid Standard Webhooks signature is refused fail-closed.
    const badSigResp = await page.request.post(
      "http://localhost:3121/api/v1/order-checkout/webhooks/polar",
      {
        headers: {
          "Content-Type": "application/json",
          "webhook-id": "msg-c4-forged-1",
          "webhook-timestamp": String(nowEpoch),
          "webhook-signature": "v1,AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=",
        },
        data: orderPaidRaw,
      },
    );
    expect(badSigResp.status()).toBe(400);
    withSqliteReadonly(state.stores.runtime_db, (db) => {
      const entCount = (
        db.prepare("SELECT COUNT(*) AS c FROM commerce_entitlements").get() as { c: number }
      ).c;
      expect(entCount).toBe(0);
    });

    // Real signed delivery grants the account entitlement.
    const signedOrderHeaders = signStandardWebhook(
      state.polar_webhook_secret,
      "msg-c4-account-paid-1",
      nowEpoch,
      orderPaidRaw,
    );
    const webhookResp = await page.request.post(
      "http://localhost:3121/api/v1/order-checkout/webhooks/polar",
      { headers: signedOrderHeaders, data: orderPaidRaw },
    );
    expect(webhookResp.status()).toBe(200);
    const webhookBody = (await webhookResp.json()) as {
      event_id: string;
      state: string;
      duplicate: boolean;
    };
    expect(webhookBody.event_id).toBe("polar-evt-c4-account-paid-1");
    expect(webhookBody.state).toBe("processed");
    expect(webhookBody.duplicate).toBe(false);

    // Exact replay of the same signed commerce webhook is deduplicated with zero duplicate side effect.
    const replayCommerceResp = await page.request.post(
      "http://localhost:3121/api/v1/order-checkout/webhooks/polar",
      { headers: signedOrderHeaders, data: orderPaidRaw },
    );
    expect(replayCommerceResp.status()).toBe(200);
    const replayCommerceBody = (await replayCommerceResp.json()) as {
      event_id: string;
      state: string;
      duplicate: boolean;
    };
    expect(replayCommerceBody.duplicate).toBe(true);

    // Reusing the same event_id with altered payload bytes is refused with 409 Conflict.
    const alteredEventRaw = JSON.stringify({
      ...orderPaidEvent,
      data: { ...orderPaidEvent.data, invoice_number: "INV-C4-TAMPERED" },
    });
    const alteredHeaders = signStandardWebhook(
      state.polar_webhook_secret,
      "msg-c4-account-paid-1-altered",
      nowEpoch,
      alteredEventRaw,
    );
    const conflictCommerceResp = await page.request.post(
      "http://localhost:3121/api/v1/order-checkout/webhooks/polar",
      { headers: alteredHeaders, data: alteredEventRaw },
    );
    expect(conflictCommerceResp.status()).toBe(409);

    let entitlementId = "";
    withSqliteReadonly(state.stores.runtime_db, (db) => {
      const eventRows = db
        .prepare("SELECT event_id, state FROM commerce_provider_events")
        .all() as Array<{ event_id: string; state: string }>;
      expect(eventRows).toHaveLength(1);
      expect(eventRows[0].state).toBe("processed");

      const entRows = db
        .prepare("SELECT entitlement_id, subject_user_id, snapshot_json FROM commerce_entitlements")
        .all() as Array<{ entitlement_id: string; subject_user_id: string; snapshot_json: string }>;
      expect(entRows).toHaveLength(1);
      expect(entRows[0].subject_user_id).toBe(state.buyer.id);
      const entSnap = JSON.parse(entRows[0].snapshot_json) as { state: string };
      expect(entSnap.state).toBe("active");
      entitlementId = entRows[0].entitlement_id;
    });

    // Step 4 — Explicit bounded download grant, single-use redemption & exhausted-grant refusal.
    const grantExpiry = new Date(Date.now() + 15 * 60 * 1000).toISOString();
    const grantResp = await page.request.post("http://localhost:3121/api/v1/orders/grants", {
      headers: { "X-CSRF-Token": csrf },
      data: {
        idempotency_key: "c4-explicit-grant-1",
        entitlement_id: entitlementId,
        asset_ids: [state.asset_id],
        expires_at: grantExpiry,
        max_uses: 1,
      },
    });
    expect(grantResp.status()).toBe(201);
    const issuedGrant = (await grantResp.json()) as {
      grant: { grant_id: string; max_uses: number; used_count: number; state: string };
      secret: string;
    };
    expect(issuedGrant.grant.max_uses).toBe(1);
    expect(issuedGrant.secret.length).toBeGreaterThan(20);

    // Bystander cannot redeem the buyer's download grant.
    const bystanderGrantResp = await bystanderApi.post("/api/v1/orders/grants/redeem", {
      headers: {
        Authorization: `Bearer ${bystanderToken}`,
        "X-CSRF-Token": bystanderCsrf,
      },
      data: { idempotency_key: "c4-bystander-redeem-1", secret: issuedGrant.secret },
    });
    expect(bystanderGrantResp.status()).toBe(404);

    // Buyer consumes the single allowed use.
    const redeemResp = await page.request.post(
      "http://localhost:3121/api/v1/orders/grants/redeem",
      {
        headers: { "X-CSRF-Token": csrf },
        data: { idempotency_key: "c4-buyer-redeem-1", secret: issuedGrant.secret },
      },
    );
    expect(redeemResp.status()).toBe(200);
    const redeemed = (await redeemResp.json()) as {
      grant_id: string;
      asset_ids: string[];
      use_number: number;
      remaining_uses: number;
    };
    expect(redeemed.grant_id).toBe(issuedGrant.grant.grant_id);
    expect(redeemed.asset_ids).toEqual([state.asset_id]);
    expect(redeemed.use_number).toBe(1);
    expect(redeemed.remaining_uses).toBe(0);

    // Replaying the exhausted single-use grant with a fresh request is refused (422).
    const replayGrantResp = await page.request.post(
      "http://localhost:3121/api/v1/orders/grants/redeem",
      {
        headers: { "X-CSRF-Token": csrf },
        data: { idempotency_key: "c4-buyer-redeem-replay-2", secret: issuedGrant.secret },
      },
    );
    expect(replayGrantResp.status()).toBe(422);

    // Step 5 — Real browser /library download, SHA-256 integrity, vault decrypt, export & delivery replay refusal.
    await page.goto("http://localhost:3121/library");
    await expect(page.getByText(state.asset_id)).toBeVisible();
    await expect(page.getByText(`SHA-256 ${state.asset_sha256}`)).toBeVisible();

    const ticketResponsePromise = page.waitForResponse(
      (resp) =>
        resp.url().endsWith("/api/v1/order-delivery/tickets") &&
        resp.request().method() === "POST",
    );
    const deliveryStreamPromise = page.waitForResponse(
      (resp) =>
        /\/api\/v1\/order-delivery\/delivery-[0-9a-f]+$/.test(resp.url()) &&
        resp.request().method() === "GET",
    );

    await page
      .getByRole("textbox", { name: "Offline vault passphrase" })
      .fill("c4-vault-passphrase-2026!");
    await page.getByRole("button", { name: "Save encrypted offline" }).click();
    await expect(
      page.getByText(`${state.asset_id} verified and encrypted for offline custody.`),
    ).toBeVisible();

    const ticketResp = await ticketResponsePromise;
    expect(ticketResp.status()).toBe(201);
    const issuedTicket = (await ticketResp.json()) as DeliveryTicketPayload;
    expect(issuedTicket.ticket.asset.artifact_sha256).toBe(state.asset_sha256);

    const streamResp = await deliveryStreamPromise;
    expect(streamResp.status()).toBe(206);
    const expectedDigestHeader = `sha-256=:${Buffer.from(state.asset_sha256, "hex").toString("base64")}:`;
    expect(streamResp.headers()["content-digest"]).toBe(expectedDigestHeader);
    expect(streamResp.headers()["etag"]).toBe(`"${state.asset_sha256}"`);
    expect(streamResp.headers()["cache-control"]).toBe("private, no-store");

    // Verify completed delivery receipt row in runtime.db.
    withSqliteReadonly(state.stores.runtime_db, (db) => {
      const deliveryRow = db
        .prepare(
          "SELECT state, asset_sha256, request_count, completed_at FROM commerce_deliveries WHERE delivery_id = ?",
        )
        .get(issuedTicket.ticket.delivery_id) as
        | { state: string; asset_sha256: string; request_count: number; completed_at: string | null }
        | undefined;
      expect(deliveryRow).toBeDefined();
      expect(deliveryRow?.state).toBe("completed");
      expect(deliveryRow?.asset_sha256).toBe(state.asset_sha256);
      expect(deliveryRow?.request_count).toBeGreaterThanOrEqual(1);
      expect(deliveryRow?.completed_at).toBeTruthy();
    });

    // Decrypt from browser vault and verify downloaded WAV bytes & PCM signal integrity.
    const decryptDownloadPromise = page.waitForEvent("download");
    await page.getByRole("button", { name: "Decrypt and save" }).click();
    const decryptedDownload = await decryptDownloadPromise;
    expect(decryptedDownload.suggestedFilename()).toBe(`${state.asset_id}.wav`);
    const decryptedBytes = await readDownloadBytes(decryptedDownload);
    expect(decryptedBytes.byteLength).toBe(state.asset_byte_length);
    expect(sha256Hex(decryptedBytes)).toBe(state.asset_sha256);
    expect(decryptedBytes.equals(readFileSync(state.asset_path))).toBe(true);

    const wav = decodePcm16Wav(decryptedBytes);
    expect(wav.sampleRate).toBe(44_100);
    expect(wav.channels).toBe(2);
    expect(wav.frames).toBe(44_100);
    expect(wav.rmsLeft).toBeGreaterThan(0.1);
    expect(wav.rmsRight).toBeGreaterThan(0.1);

    // Export provider-independent purchase record and verify its canonical SHA-256 digest.
    const exportDownloadPromise = page.waitForEvent("download");
    await page.getByRole("button", { name: "Export purchase record" }).click();
    const exportDownload = await exportDownloadPromise;
    expect(exportDownload.suggestedFilename()).toMatch(/^fluctara-purchase-export-\d{4}-\d{2}-\d{2}\.json$/);
    const purchaseExport = JSON.parse(
      (await readDownloadBytes(exportDownload)).toString("utf8"),
    ) as PurchaseExportFile;
    expect(purchaseExport.export.subject_user_id).toBe(state.buyer.id);
    expect(purchaseExport.export.orders).toHaveLength(1);
    expect(purchaseExport.export.orders[0].order.order_id).toBe(orderId);
    expect(purchaseExport.export.orders[0].order.state).toBe("fulfilled");
    expect(purchaseExport.export.assets).toHaveLength(1);
    expect(purchaseExport.export.assets[0].artifact_sha256).toBe(state.asset_sha256);
    expect(sha256Hex(Buffer.from(stableJson(purchaseExport.export), "utf8"))).toBe(
      purchaseExport.export_sha256,
    );

    // Same completed delivery ticket replayed must be refused (410 Gone).
    const replayDeliveryResp = await page.request.get(
      `http://localhost:3121${issuedTicket.download_path}`,
      {
        headers: { "X-Fluctara-Delivery-Token": issuedTicket.token },
      },
    );
    expect(replayDeliveryResp.status()).toBe(410);

    // Bystander presenting the buyer's delivery token receives 404.
    const bystanderDeliveryResp = await bystanderApi.get(issuedTicket.download_path, {
      headers: {
        Authorization: `Bearer ${bystanderToken}`,
        "X-Fluctara-Delivery-Token": issuedTicket.token,
      },
    });
    expect(bystanderDeliveryResp.status()).toBe(404);

    // Step 6 — Shared SQLite G9/G11 webhook replay store & billing.db enforcement.
    const modeResp = await page.request.get("http://localhost:3121/api/v1/billing/mode");
    expect(modeResp.status()).toBe(200);
    const modeJson = (await modeResp.json()) as { live: boolean; mode: string; provider: string };
    expect(modeJson.live).toBe(true);
    expect(modeJson.provider).toBe("polar");

    const billingEvent = {
      type: "order.paid",
      data: {
        id: "polar-billing-order-c4-1",
        total_amount: state.unit_amount_minor,
        currency: state.currency.toLowerCase(),
        subscription_id: "",
        metadata: { user_id: state.buyer.id },
      },
    };
    const billingEventRaw = JSON.stringify(billingEvent);
    const billingMessageId = "msg-c4-g9-g11-polar-1";

    // Negative control: forged signature on /api/v1/billing/webhook is refused with 400 and leaves zero rows.
    const forgedBillingResp = await page.request.post(
      "http://localhost:3121/api/v1/billing/webhook",
      {
        headers: {
          "Content-Type": "application/json",
          "webhook-id": "msg-c4-g9-g11-forged",
          "webhook-timestamp": String(nowEpoch),
          "webhook-signature": "v1,AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=",
        },
        data: billingEventRaw,
      },
    );
    expect(forgedBillingResp.status()).toBe(400);
    withSqliteReadonly(state.stores.billing_db, (db) => {
      const count = (db.prepare("SELECT COUNT(*) AS c FROM webhook_events").get() as { c: number }).c;
      expect(count).toBe(0);
    });

    const buyerMailCountBeforeBilling = withSqliteReadonly(state.stores.mail_db, (db) => {
      return (
        db
          .prepare("SELECT COUNT(*) AS c FROM mail_outbox WHERE to_email = ?")
          .get(state.buyer.email) as { c: number }
      ).c;
    });
    const buyerBillingMailBefore = withSqliteReadonly(state.stores.mail_db, (db) => {
      return (
        db
          .prepare("SELECT COUNT(*) AS c FROM mail_outbox WHERE to_email = ? AND class = 'billing'")
          .get(state.buyer.email) as { c: number }
      ).c;
    });
    expect(buyerBillingMailBefore).toBe(0);

    // First valid signed Polar billing webhook is processed once, recorded in webhook_replay + billing.db + mail.db.
    const signedBillingHeaders = signStandardWebhook(
      state.polar_webhook_secret,
      billingMessageId,
      nowEpoch,
      billingEventRaw,
    );
    const firstBillingResp = await page.request.post(
      "http://localhost:3121/api/v1/billing/webhook",
      { headers: signedBillingHeaders, data: billingEventRaw },
    );
    expect(firstBillingResp.status()).toBe(200);
    const firstBillingJson = (await firstBillingResp.json()) as {
      ok: boolean;
      provider: string;
      action: string;
    };
    expect(firstBillingJson.ok).toBe(true);
    expect(firstBillingJson.provider).toBe("polar");
    expect(firstBillingJson.action).toBe("invoice_available_notified");

    withSqliteReadonly(state.stores.webhook_replay_db, (db) => {
      const replayRow = db
        .prepare(
          "SELECT namespace, dedupe_key, state, expires_at FROM webhook_replay WHERE namespace = 'polar' AND dedupe_key = ?",
        )
        .get(billingMessageId) as
        | { namespace: string; dedupe_key: string; state: string; expires_at: number }
        | undefined;
      expect(replayRow).toBeDefined();
      expect(replayRow?.state).toBe("processed");
      expect(replayRow?.expires_at).toBeGreaterThan(Date.now() / 1000);
    });
    withSqliteReadonly(state.stores.billing_db, (db) => {
      const auditCount = (
        db.prepare("SELECT COUNT(*) AS c FROM webhook_events").get() as { c: number }
      ).c;
      expect(auditCount).toBe(1);
    });
    const buyerMailCountAfterFirst = withSqliteReadonly(state.stores.mail_db, (db) => {
      return (
        db
          .prepare("SELECT COUNT(*) AS c FROM mail_outbox WHERE to_email = ?")
          .get(state.buyer.email) as { c: number }
      ).c;
    });
    const buyerBillingMailAfterFirst = withSqliteReadonly(state.stores.mail_db, (db) => {
      return (
        db
          .prepare("SELECT COUNT(*) AS c FROM mail_outbox WHERE to_email = ? AND class = 'billing'")
          .get(state.buyer.email) as { c: number }
      ).c;
    });
    expect(buyerMailCountAfterFirst).toBe(buyerMailCountBeforeBilling + 1);
    expect(buyerBillingMailAfterFirst).toBe(1);

    // G9/G11 replay refusal: replaying the exact signed delivery is short-circuited with zero duplicate audit or mail.
    const replayBillingResp = await page.request.post(
      "http://localhost:3121/api/v1/billing/webhook",
      { headers: signedBillingHeaders, data: billingEventRaw },
    );
    expect(replayBillingResp.status()).toBe(200);
    const replayBillingJson = (await replayBillingResp.json()) as {
      detail: string;
      ok: boolean;
      provider: string;
    };
    expect(replayBillingJson.detail).toBe("already processed");
    expect(replayBillingJson.ok).toBe(true);
    expect(replayBillingJson.provider).toBe("polar");

    withSqliteReadonly(state.stores.billing_db, (db) => {
      const auditCount = (
        db.prepare("SELECT COUNT(*) AS c FROM webhook_events").get() as { c: number }
      ).c;
      expect(auditCount).toBe(1);
    });
    withSqliteReadonly(state.stores.mail_db, (db) => {
      const mailCount = (
        db
          .prepare("SELECT COUNT(*) AS c FROM mail_outbox WHERE to_email = ?")
          .get(state.buyer.email) as { c: number }
      ).c;
      const billingMailCount = (
        db
          .prepare("SELECT COUNT(*) AS c FROM mail_outbox WHERE to_email = ? AND class = 'billing'")
          .get(state.buyer.email) as { c: number }
      ).c;
      expect(mailCount).toBe(buyerMailCountAfterFirst);
      expect(billingMailCount).toBe(1);
    });

    // Step 7 — Public passwordless purchase using the storefront form contract, mail access & one-use replay refusal.
    const guestEmail = "c4-guest@fluctara.test";
    const guestPurchaseResp = await page.request.post(
      "http://localhost:3121/api/v1/public-purchases",
      {
        data: {
          idempotency_key: "c4-guest-purchase-1",
          sku_id: offerSkuId,
          email: guestEmail,
          locale: offerLocale,
          terms_version: termsVersion,
          media_licence_version: licenceVersion,
          statutory_rights_notice_version: statutoryVersion,
          immediate_digital_delivery_requested: true,
          statutory_rights_notice_acknowledged: true,
        },
      },
    );
    expect(guestPurchaseResp.status()).toBe(201);
    const guestCheckout = (await guestPurchaseResp.json()) as {
      purchase_id: string;
      checkout_id: string;
      redirect_url: string;
      environment: string;
    };
    expect(guestCheckout.environment).toBe("sandbox");
    expect(guestCheckout.redirect_url).toMatch(/^https:\/\/sandbox\.polar\.sh\/checkout\/polar_c_/);

    const guestRow = withSqliteReadonly(state.stores.runtime_db, (db) => {
      return db
        .prepare(
          "SELECT order_id, attempt_id, provider_checkout_id FROM commerce_checkouts WHERE checkout_id = ?",
        )
        .get(guestCheckout.checkout_id) as {
        order_id: string;
        attempt_id: string;
        provider_checkout_id: string;
      };
    });
    expect(guestRow.order_id).toBeTruthy();

    const guestPaidRaw = JSON.stringify({
      id: "polar-evt-c4-guest-paid-1",
      type: "order.paid",
      timestamp: new Date(nowEpoch * 1000).toISOString(),
      data: {
        id: "polar-order-c4-guest-1",
        paid: true,
        currency: state.currency.toLowerCase(),
        subtotal_amount: state.unit_amount_minor,
        tax_amount: 0,
        total_amount: state.unit_amount_minor,
        refunded_amount: 0,
        refunded_tax_amount: 0,
        invoice_number: "INV-C4-GUEST-1",
        is_invoice_generated: true,
        checkout_id: guestRow.provider_checkout_id,
        product_id: state.polar_product_id,
        metadata: {
          fluctara_order_id: guestRow.order_id,
          fluctara_attempt_id: guestRow.attempt_id,
        },
        customer: {
          email: guestEmail,
          email_verified: true,
        },
      },
    });
    const guestPaidResp = await page.request.post(
      "http://localhost:3121/api/v1/order-checkout/webhooks/polar",
      {
        headers: signStandardWebhook(
          state.polar_webhook_secret,
          "msg-c4-guest-paid-1",
          nowEpoch,
          guestPaidRaw,
        ),
        data: guestPaidRaw,
      },
    );
    expect(guestPaidResp.status()).toBe(200);

    const guestMailText = withSqliteReadonly(state.stores.mail_db, (db) => {
      const row = db
        .prepare(
          "SELECT text_body FROM mail_outbox WHERE to_email = ? ORDER BY created_at DESC LIMIT 1",
        )
        .get(guestEmail) as { text_body: string } | undefined;
      return row?.text_body ?? "";
    });
    const accessMatch = guestMailText.match(
      /http:\/\/localhost:3121\/purchase\/access\/([A-Za-z0-9_.-]+)/,
    );
    expect(accessMatch?.[1]).toBeTruthy();
    const guestOneUseToken = accessMatch![1].replace(/\.+$/, "");

    const exchangeResp = await page.request.post(
      "http://localhost:3121/api/v1/public-purchases/access",
      { data: { token: guestOneUseToken } },
    );
    expect(exchangeResp.status()).toBe(200);
    const guestSession = (await exchangeResp.json()) as {
      session_token: string;
      assets: Array<{ asset_id: string; artifact_sha256: string }>;
    };
    expect(guestSession.assets).toHaveLength(1);
    expect(guestSession.assets[0].artifact_sha256).toBe(state.asset_sha256);

    // Replaying the consumed one-use emailed access token must be refused.
    const replayGuestTokenResp = await page.request.post(
      "http://localhost:3121/api/v1/public-purchases/access",
      { data: { token: guestOneUseToken } },
    );
    expect([404, 410]).toContain(replayGuestTokenResp.status());

    // Authorise and download the protected guest file and verify digest integrity.
    const guestAuthzResp = await page.request.post(
      `http://localhost:3121/api/v1/public-purchases/access/assets/${encodeURIComponent(state.asset_id)}/download`,
      { headers: { "X-Fluctara-Purchase-Session": guestSession.session_token } },
    );
    expect(guestAuthzResp.status()).toBe(200);
    const guestAuthz = (await guestAuthzResp.json()) as { download_url: string };
    expect(guestAuthz.download_url).toContain("/api/v1/public-purchases/downloads/");

    const guestFileResp = await page.request.get(guestAuthz.download_url);
    expect(guestFileResp.status()).toBe(200);
    expect(guestFileResp.headers()["content-digest"]).toBe(expectedDigestHeader);
    expect(guestFileResp.headers()["etag"]).toBe(`"${state.asset_sha256}"`);
    const guestBytes = await guestFileResp.body();
    expect(guestBytes.byteLength).toBe(state.asset_byte_length);
    expect(sha256Hex(guestBytes)).toBe(state.asset_sha256);

    // Bystander sees zero orders and zero exported purchase assets.
    const bystanderOrders = await bystanderApi.get("/api/v1/orders", {
      headers: { Authorization: `Bearer ${bystanderToken}` },
    });
    expect(bystanderOrders.status()).toBe(200);
    expect(await bystanderOrders.json()).toEqual([]);

    const bystanderExport = await bystanderApi.get("/api/v1/order-delivery/export", {
      headers: { Authorization: `Bearer ${bystanderToken}` },
    });
    expect(bystanderExport.status()).toBe(200);
    const bystanderExportJson = (await bystanderExport.json()) as PurchaseExportFile;
    expect(bystanderExportJson.export.orders).toEqual([]);
    expect(bystanderExportJson.export.assets).toEqual([]);

    // A second sign-in must retire the buyer's open library, including the secret input.
    const phrase = page.getByRole("textbox", { name: "Offline vault passphrase" });
    await expect(phrase).not.toHaveValue("");
    await expect(page.getByRole("button", { name: "Decrypt and save" })).toBeEnabled();
    const otherTab = await page.context().newPage();
    try {
      const otherRequests = await enforceLoopbackOnly(otherTab);
      await signInViaUi(otherTab, state.bystander);
      await expect(page.getByText("No active one-time purchase assets are available.")).toBeVisible();
      await expect(page.getByText("No encrypted offline assets are stored here.")).toBeVisible();
      await expect(page.getByRole("button", { name: "Decrypt and save" })).toHaveCount(0);
      await expect(page.getByText(state.asset_id, { exact: true })).toHaveCount(0);
      await expect.poll(async () => (await phrase.inputValue()).length).toBe(0);
      expect(otherRequests).toEqual([]);
    } finally {
      await otherTab.close();
    }

    expect(externalRequests).toEqual([]);
    expect(consoleErrors).toEqual([]);
    } finally {
      await bystanderApi.dispose();
    }
  });
});
