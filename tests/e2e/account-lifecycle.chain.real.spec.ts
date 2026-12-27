// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Chain C1: real end-to-end account lifecycle across browser, API and SQLite stores

import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { expect, test, type CDPSession, type Download, type Page, type Route } from "@playwright/test";

import { installSyntheticHeartRateStrap, readSyntheticStrap } from "./synthetic-ble-heart-rate";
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
  stores: {
    auth_db: string;
    runtime_db: string;
    rights_db: string;
    mail_db: string;
    billing_db: string;
  };
  operator: SeededAccount;
  bystander: SeededAccount;
}

interface ExportArtifact {
  job: { job_id: string; operation: string; status: string };
  receipt: {
    status: string;
    receipt_digest: string;
    components: Array<{
      component_id: string;
      component_status: string;
      action_code: string;
      record_count: number;
    }>;
  };
  artifacts: Record<string, unknown>;
}

const STATE_PATH = "output/playwright/chains-c1-state.json";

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

function queryScalarCount(
  dbPath: string,
  sql: string,
  ...params: Array<string | number | null>
): number {
  const rows = queryRows<{ total: number }>(dbPath, sql, ...params);
  return Number(rows[0]?.total ?? 0);
}

/** Assert the exact stored email for a user directly in auth.db (fails closed on mismatch). */
function assertStoredUserEmail(authDb: string, userId: string, expectedEmail: string): void {
  const rows = queryRows<{ email: string }>(
    authDb,
    "SELECT email FROM users WHERE id = ?",
    userId,
  );
  if (rows.length !== 1 || rows[0]?.email !== expectedEmail) {
    throw new Error(
      `Expected auth.db user ${userId} to have email ${expectedEmail}, found ${JSON.stringify(rows)}`,
    );
  }
}

/** Attach a real Chromium CDP CTAP2 virtual authenticator with resident-key UV support. */
async function attachVirtualAuthenticator(page: Page): Promise<{
  cdp: CDPSession;
  authenticatorId: string;
}> {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("WebAuthn.enable", { enableUI: false });
  const { authenticatorId } = await cdp.send("WebAuthn.addVirtualAuthenticator", {
    options: {
      protocol: "ctap2",
      transport: "internal",
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
      automaticPresenceSimulation: false,
    },
  });
  return { cdp, authenticatorId };
}

/** Ignore closed-target errors when tearing down CDP sessions after a failure or timeout. */
function isClosedTargetError(error: unknown): boolean {
  return error instanceof Error && /Target page, context or browser has been closed|Session closed/i.test(error.message);
}

/** Tear down a virtual authenticator without masking an earlier test failure. */
async function detachVirtualAuthenticator(
  cdp: CDPSession,
  authenticatorId: string,
): Promise<void> {
  try {
    await cdp.send("WebAuthn.removeVirtualAuthenticator", { authenticatorId });
  } catch (error) {
    if (!isClosedTargetError(error)) throw error;
  }
  try {
    await cdp.detach();
  } catch (error) {
    if (!isClosedTargetError(error)) throw error;
  }
}

/** Enable simulated user presence strictly for one explicit WebAuthn ceremony. */
async function withPasskeyPresence<T>(
  cdp: CDPSession,
  authenticatorId: string,
  action: () => Promise<T>,
): Promise<T> {
  await cdp.send("WebAuthn.setAutomaticPresenceSimulation", {
    authenticatorId,
    enabled: true,
  });
  try {
    return await action();
  } finally {
    try {
      await cdp.send("WebAuthn.setAutomaticPresenceSimulation", {
        authenticatorId,
        enabled: false,
      });
    } catch (error) {
      if (!isClosedTargetError(error)) throw error;
    }
  }
}

/**
 * Click "Sign in with a passkey" on `/login` without racing mount-time conditional mediation.
 *
 * `LoginPage` starts a background `mediation: "conditional"` WebAuthn request on mount.
 * Enabling `automaticPresenceSimulation` before clicking causes Chromium's virtual
 * authenticator to auto-complete that background ceremony and navigate to `/session`,
 * detaching the button mid-click. Instead, keep presence simulation disabled until the
 * click has run `abortBackgroundConditional()` and issued the explicit options request,
 * then arm presence immediately before forwarding that request to the real backend.
 */
async function clickPasskeySignIn(
  page: Page,
  cdp: CDPSession,
  authenticatorId: string,
  afterClick: () => Promise<void>,
): Promise<void> {
  const button = page.getByRole("button", { name: "Sign in with a passkey" });
  await expect(button).toBeVisible();
  let releaseClick!: () => void;
  const clickDone = new Promise<void>((resolve) => {
    releaseClick = resolve;
  });
  let clicking = false;
  let armPresencePromise: Promise<void> | null = null;
  const routePattern = "**/api/v1/auth/passkeys/authentication/options";
  const handler = async (route: Route) => {
    if (!clicking) {
      await route.fallback();
      return;
    }
    await clickDone;
    armPresencePromise ??= cdp
      .send("WebAuthn.setAutomaticPresenceSimulation", {
        authenticatorId,
        enabled: true,
      })
      .then(() => undefined);
    try {
      await armPresencePromise;
      await route.fallback();
    } catch (error) {
      if (
        error instanceof Error &&
        /Target page, context or browser has been closed|Invalid InterceptionId|Request is already handled/i.test(
          error.message,
        )
      ) {
        return;
      }
      throw error;
    }
  };
  await page.route(routePattern, handler);
  try {
    clicking = true;
    await button.click();
    releaseClick();
    await afterClick();
  } finally {
    releaseClick();
    await page.unroute(routePattern, handler).catch(() => undefined);
    try {
      await cdp.send("WebAuthn.setAutomaticPresenceSimulation", {
        authenticatorId,
        enabled: false,
      });
    } catch (error) {
      if (!isClosedTargetError(error)) throw error;
    }
  }
}

/** Extract the first absolute localhost URL matching a path prefix from an outbox body. */
function extractOutboxUrl(textBody: string, pathPrefix: string): URL {
  const escaped = pathPrefix.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = textBody.match(new RegExp(`http://localhost:\\d+${escaped}\\?[^\\s"']+`));
  if (!match) {
    throw new Error(`No ${pathPrefix} URL found in outbox text body: ${textBody}`);
  }
  return new URL(match[0]);
}

/** Read the full UTF-8 contents of a Playwright browser download from disk. */
async function readDownloadText(download: Download): Promise<string> {
  const filePath = await download.path();
  if (!filePath) throw new Error(`Download ${download.suggestedFilename()} produced no file path`);
  return readFileSync(filePath, "utf8");
}

/** Enforce strict loopback isolation on every browser page in this suite. */
async function guardLoopbackOnly(page: Page): Promise<void> {
  await page.route("**/*", (route) => {
    const target = new URL(route.request().url());
    if (target.hostname !== "localhost" && target.hostname !== "127.0.0.1") {
      throw new Error(`Chain C1 attempted an external request to ${target.href}`);
    }
    return route.continue();
  });
}

test.describe("Chain C1 — Real Account Lifecycle", () => {
  test.beforeEach(async ({ page }) => {
    await guardLoopbackOnly(page);
  });

  test("passkey registration, sign-in, profile and preferences, email-change approval, access export, erasure, refusal and bystander isolation", async ({
    page,
    browser,
  }) => {
    const state = readState();
    const { auth_db: authDb, runtime_db: runtimeDb, rights_db: rightsDb, mail_db: mailDb } =
      state.stores;

    const initialEmail = "alice-c1@fluctara.test";
    const renamedEmail = "alice-c1-renamed@fluctara.test";
    const displayName = "Alice Chain C1";
    const password = "C1-Account-Lifecycle-2026!#9z";

    // ── 1. Registration + mail outbox verification + unverified negative control ──
    await page.goto("/login");
    await page.getByRole("button", { name: "Create one" }).click();
    await page.getByPlaceholder("Display name").fill(displayName);
    await page.getByPlaceholder("Email").fill(initialEmail);
    await page.getByPlaceholder("Password (min 8 characters)").fill(password);
    await page.getByRole("button", { name: "Create account", exact: true }).click();
    await expect(
      page.getByText("Check your email to verify this account, then sign in."),
    ).toBeVisible();

    const createdUsers = queryRows<{
      id: string;
      email: string;
      email_verified_at: string | null;
    }>(authDb, "SELECT id, email, email_verified_at FROM users WHERE email = ?", initialEmail);
    expect(createdUsers).toHaveLength(1);
    const aliceId = createdUsers[0].id;
    expect(createdUsers[0].email_verified_at).toBeNull();

    // Direct mail outbox (SQLite file) check for the real registration verification email.
    const verificationRows = queryRows<{
      to_email: string;
      template_key: string;
      text_body: string;
    }>(
      mailDb,
      "SELECT to_email, template_key, text_body FROM mail_outbox WHERE user_id = ? AND template_key = ?",
      aliceId,
      "account.email_verification",
    );
    expect(verificationRows).toHaveLength(1);
    expect(verificationRows[0].to_email).toBe(initialEmail);
    const verifyUrl = extractOutboxUrl(verificationRows[0].text_body, "/verify-email");

    // Negative control #1: signing in before email verification is refused (403).
    const unverifiedResponse = await page.request.post("/api/v1/auth/login", {
      data: { email: initialEmail, password },
    });
    expect(unverifiedResponse.status()).toBe(403);

    // Visit the real verification link from the mail outbox.
    await page.goto(verifyUrl.href);
    await expect(page.getByRole("heading", { name: "Email verified" })).toBeVisible();
    const verifiedUsers = queryRows<{ email_verified_at: string | null }>(
      authDb,
      "SELECT email_verified_at FROM users WHERE id = ?",
      aliceId,
    );
    expect(verifiedUsers[0]?.email_verified_at).not.toBeNull();

    // ── 2. Sign-in + Virtual Authenticator Passkey Registration + Passkey Sign-in ──
    await page.goto("/login");
    await page.getByPlaceholder("Email").fill(initialEmail);
    await page.getByPlaceholder("Password (min 8 characters)").fill(password);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(page).toHaveURL(/\/session\/?$/);

    const { cdp, authenticatorId } = await attachVirtualAuthenticator(page);
    try {
      await page.goto("/security");
      await page.getByRole("button", { name: "Add a passkey" }).click();
      await page.getByLabel("Name this passkey").fill("Chain C1 authenticator");
      await page.getByLabel("Confirm your password").fill(password);
      await withPasskeyPresence(cdp, authenticatorId, async () => {
        await page.getByRole("button", { name: "Create passkey" }).click();
        await expect(page.getByText("Chain C1 authenticator")).toBeVisible();
      });

      const registeredPasskeys = queryRows<{
        label: string;
        public_key: Uint8Array;
        last_used_at: number | null;
      }>(
        authDb,
        "SELECT label, public_key, last_used_at FROM passkey_credentials WHERE user_id = ?",
        aliceId,
      );
      expect(registeredPasskeys).toHaveLength(1);
      expect(registeredPasskeys[0].label).toBe("Chain C1 authenticator");
      expect(registeredPasskeys[0].public_key.byteLength).toBeGreaterThan(0);
      expect(registeredPasskeys[0].last_used_at).toBeNull();

      // Sign out and sign back in strictly with the virtual-authenticator passkey.
      await page.getByRole("button", { name: "Sign out", exact: true }).click();
      await expect(page).toHaveURL(/\/login\/?$/);

      await clickPasskeySignIn(page, cdp, authenticatorId, async () => {
        await expect(page).toHaveURL(/\/session\/?$/);
      });

      const usedPasskeys = queryRows<{ last_used_at: number | null }>(
        authDb,
        "SELECT last_used_at FROM passkey_credentials WHERE user_id = ?",
        aliceId,
      );
      expect(usedPasskeys[0]?.last_used_at).not.toBeNull();
      expect(
        queryScalarCount(
          authDb,
          "SELECT COUNT(*) AS total FROM auth_audit_events WHERE user_id = ? AND event_type = ? AND outcome = ?",
          aliceId,
          "passkey_authenticated",
          "success",
        ),
      ).toBeGreaterThanOrEqual(1);

      // ── 3. Profile (onboarding) and Preferences (language/time zone + mail) ──
      await page.goto("/onboarding");
      await expect(page.getByRole("heading", { name: "Your setup, at your pace" })).toBeVisible();
      await page.getByRole("button", { name: "Continue" }).click();
      await page.getByRole("radio", { name: "Low" }).check();
      await page.getByRole("button", { name: "Continue" }).click();
      await page.getByRole("radio", { name: "Reduce motion" }).check();
      await page.getByRole("button", { name: "Continue" }).click();
      await page.getByRole("radio", { name: "Available — keep it disabled" }).check();
      await page.getByRole("button", { name: "Continue" }).click();
      await page.getByRole("radio", { name: "Headphones" }).check();
      await page.getByRole("button", { name: "Continue" }).click();
      await page.getByRole("button", { name: "Continue" }).click();
      await page.getByRole("button", { name: "Continue" }).click();
      await page.getByLabel("Save personalisation choices").check();
      await page.getByRole("button", { name: "Save calibration" }).click();
      await expect(page.getByText("Calibration saved")).toBeVisible();
      await expect(page.getByText("Calibration receipt · revision 1")).toBeVisible();

      const profileRows = queryRows<{ current_revision: number }>(
        runtimeDb,
        "SELECT current_revision FROM body_profiles WHERE owner_id = ?",
        aliceId,
      );
      expect(profileRows).toEqual([{ current_revision: 1 }]);
      const revisionRows = queryRows<{ field_ids_json: string; fields_ciphertext: string }>(
        runtimeDb,
        "SELECT field_ids_json, fields_ciphertext FROM body_profile_revisions WHERE owner_id = ?",
        aliceId,
      );
      expect(revisionRows).toHaveLength(1);
      expect(revisionRows[0].field_ids_json).toContain("FLD-AUD-BINAURAL");
      expect(revisionRows[0].field_ids_json).toContain("FLD-VIS-MOTION");
      expect(revisionRows[0].fields_ciphertext).not.toContain('"low"');
      expect(
        queryScalarCount(
          rightsDb,
          "SELECT COUNT(*) AS total FROM rights_grants WHERE subject_id = ? AND purpose_id = ? AND granted = 1",
          aliceId,
          "PUR-PERSONALISE",
        ),
      ).toBe(1);

      // Account time-zone and accessibility preferences.
      await page.goto("/language");
      await page.getByLabel("Time zone").selectOption("Europe/Zurich");
      await page.getByRole("button", { name: "Apply time zone" }).click();
      await expect(page.getByText("Time zone saved")).toBeVisible();
      await page.getByRole("button", { name: "Save preferences" }).click();
      await expect(page.getByText("Saved", { exact: true })).toBeVisible();

      const prefRows = queryRows<{ preferences_json: string }>(
        authDb,
        "SELECT preferences_json FROM users WHERE id = ?",
        aliceId,
      );
      expect(JSON.parse(prefRows[0].preferences_json)).toMatchObject({
        time_zone: "Europe/Zurich",
      });

      // Mail preferences.
      await page.goto("/mail/preferences");
      await page.getByLabel("Digest summaries").check();
      await page.getByLabel("Preferred language for email").selectOption("sk");
      await page.getByRole("button", { name: "Save mail preferences" }).click();
      await expect(page.getByText("Mail preferences saved.")).toBeVisible();

      const mailPrefRows = queryRows<{ digest_enabled: number; preferred_locale: string }>(
        mailDb,
        "SELECT digest_enabled, preferred_locale FROM mail_preferences WHERE user_id = ?",
        aliceId,
      );
      expect(mailPrefRows).toEqual([{ digest_enabled: 1, preferred_locale: "sk" }]);
      expect(
        queryScalarCount(
          mailDb,
          "SELECT COUNT(*) AS total FROM mail_consents WHERE user_id = ? AND purpose = ? AND granted = 1",
          aliceId,
          "digest",
        ),
      ).toBe(1);

      // ── 4. E-mail Change + Real Mail Outbox + Negative Controls + Operator Approval ──
      await page.goto("/account/email-change");
      await page.getByLabel("New email").fill(renamedEmail);
      await page.getByLabel("Current password").fill(password);
      await page.getByRole("button", { name: "Send confirmation link" }).click();
      await expect(
        page.getByText(
          "If the address is available, a confirmation link has been sent. Check the old inbox for a security notice too.",
        ),
      ).toBeVisible();

      const pendingRequests = queryRows<{
        old_email: string;
        new_email: string;
        consumed_at: string | null;
      }>(
        authDb,
        "SELECT old_email, new_email, consumed_at FROM email_change_requests WHERE user_id = ?",
        aliceId,
      );
      expect(pendingRequests).toEqual([
        { old_email: initialEmail, new_email: renamedEmail, consumed_at: null },
      ]);

      const changeConfirmMail = queryRows<{ to_email: string; text_body: string }>(
        mailDb,
        "SELECT to_email, text_body FROM mail_outbox WHERE user_id = ? AND template_key = ?",
        aliceId,
        "account.email_change_confirmation",
      );
      expect(changeConfirmMail).toHaveLength(1);
      expect(changeConfirmMail[0].to_email).toBe(renamedEmail);
      const confirmUrl = extractOutboxUrl(changeConfirmMail[0].text_body, "/account/email-change");
      const rawChangeToken = confirmUrl.searchParams.get("token") ?? "";
      expect(rawChangeToken.length).toBeGreaterThanOrEqual(16);

      // Security invariant: old-address notice must NEVER carry the confirmation token.
      const oldNoticeMail = queryRows<{ to_email: string; text_body: string }>(
        mailDb,
        "SELECT to_email, text_body FROM mail_outbox WHERE user_id = ? AND template_key = ?",
        aliceId,
        "account.email_change_notice",
      );
      expect(oldNoticeMail).toHaveLength(1);
      expect(oldNoticeMail[0].to_email).toBe(initialEmail);
      expect(oldNoticeMail[0].text_body).not.toContain(rawChangeToken);

      // Negative control #2: a tampered email-change token is refused (400) and changes nothing.
      const cookiesBeforeConfirm = await page.context().cookies();
      const csrfBeforeConfirm =
        cookiesBeforeConfirm.find((cookie) => cookie.name === "fl_csrf")?.value ?? "";
      const tamperedConfirm = await page.request.post("/api/v1/auth/email/change/confirm", {
        headers: { "X-CSRF-Token": csrfBeforeConfirm },
        data: { new_email: renamedEmail, token: `${rawChangeToken.slice(0, -4)}XXXX` },
      });
      expect(tamperedConfirm.status()).toBe(400);
      assertStoredUserEmail(authDb, aliceId, initialEmail);

      // Confirm email change via the real browser link extracted from mail.db.
      await page.goto(confirmUrl.href);
      await expect(page.getByRole("heading", { name: "Confirm your new address" })).toBeVisible();
      await page.getByRole("button", { name: "Confirm email change" }).click();
      await expect(
        page.getByText(/Your email is verified and your previous sessions are closed\./),
      ).toBeVisible();

      assertStoredUserEmail(authDb, aliceId, renamedEmail);
      const suspendedRows = queryRows<{
        security_epoch: number;
        grant_suspended: number;
        operator_suspended: number;
      }>(
        authDb,
        "SELECT security_epoch, grant_suspended, operator_suspended FROM users WHERE id = ?",
        aliceId,
      );
      expect(suspendedRows[0].security_epoch).toBeGreaterThanOrEqual(1);
      expect(suspendedRows[0].grant_suspended).toBe(1);
      expect(suspendedRows[0].operator_suspended).toBe(1);
      expect(
        queryScalarCount(
          authDb,
          "SELECT COUNT(*) AS total FROM email_change_reservations WHERE user_id = ? AND email = ? AND released_at IS NULL",
          aliceId,
          initialEmail,
        ),
      ).toBe(1);
      expect(
        queryScalarCount(
          authDb,
          "SELECT COUNT(*) AS total FROM refresh_tokens WHERE user_id = ? AND revoked = 0",
          aliceId,
        ),
      ).toBe(0);

      // Sign back in with the passkey after sessions were closed by the email change.
      await page.goto("/login");
      await clickPasskeySignIn(page, cdp, authenticatorId, async () => {
        await expect(page).toHaveURL(/\/session\/?$/);
      });
      const meAfterRename = await page.request.get("/api/v1/auth/me");
      expect(meAfterRename.status()).toBe(200);
      expect((await meAfterRename.json()) as { email: string }).toMatchObject({
        email: renamedEmail,
      });

      // Negative control #3: self-approval of email-change holds is refused (403).
      const cookiesAfterRename = await page.context().cookies();
      const aliceCsrf = cookiesAfterRename.find((cookie) => cookie.name === "fl_csrf")?.value ?? "";
      const aliceAccessToken =
        cookiesAfterRename.find((cookie) => cookie.name === "fl_access")?.value ?? "";
      expect(aliceAccessToken.length).toBeGreaterThan(20);

      const selfGrantApproval = await page.request.post("/api/v1/auth/email/change/approve-grant", {
        headers: { "X-CSRF-Token": aliceCsrf },
        data: { target_user_id: aliceId },
      });
      expect(selfGrantApproval.status()).toBe(403);
      const selfRoleApproval = await page.request.post("/api/v1/auth/email/change/approve-role", {
        headers: { "X-CSRF-Token": aliceCsrf },
        data: { target_user_id: aliceId },
      });
      expect(selfRoleApproval.status()).toBe(403);

      // Independent operator approves both holds.
      const grantApproval = await page.request.post("/api/v1/auth/email/change/approve-grant", {
        headers: { Authorization: `Bearer ${state.operator.token}` },
        data: { target_user_id: aliceId },
      });
      expect(grantApproval.status()).toBe(200);
      expect(await grantApproval.json()).toEqual({
        grant_approved: true,
        grant_transferred: false,
      });

      const roleApproval = await page.request.post("/api/v1/auth/email/change/approve-role", {
        headers: { Authorization: `Bearer ${state.operator.token}` },
        data: { target_user_id: aliceId },
      });
      expect(roleApproval.status()).toBe(200);
      expect(await roleApproval.json()).toEqual({
        operator_approved: true,
        operator_reinstated: false,
      });

      const approvedState = queryRows<{
        grant_suspended: number;
        operator_suspended: number;
      }>(authDb, "SELECT grant_suspended, operator_suspended FROM users WHERE id = ?", aliceId);
      expect(approvedState).toEqual([{ grant_suspended: 0, operator_suspended: 0 }]);
      const approvalRows = queryRows<{ authority: string; approver_user_id: string }>(
        authDb,
        "SELECT a.authority, a.approver_user_id FROM email_change_approvals a JOIN email_change_requests r ON a.change_id = r.id WHERE r.user_id = ? ORDER BY a.authority",
        aliceId,
      );
      expect(approvalRows).toEqual([
        { authority: "grant", approver_user_id: state.operator.user.id },
        { authority: "operator", approver_user_id: state.operator.user.id },
      ]);

      // ── 5. Access Export (Alice machine JSON + readable TXT, plus Bystander baseline) ──
      await page.goto("/privacy");
      await expect(page.getByRole("heading", { name: "Your profile and context data" })).toBeVisible();
      await expect(
        page.getByRole("heading", { name: "auditory.raw_binaural_tolerance" }),
      ).toBeVisible();

      const jsonDownloadPromise = page.waitForEvent("download");
      await page.getByRole("button", { name: "Download machine JSON" }).click();
      const jsonDownload = await jsonDownloadPromise;
      expect(jsonDownload.suggestedFilename()).toBe("fluctara-personal-data.json");
      const aliceExportRaw = await readDownloadText(jsonDownload);
      const aliceExport = JSON.parse(aliceExportRaw) as ExportArtifact;

      expect(aliceExport.receipt.status).toBe("completed");
      expect(aliceExport.receipt.receipt_digest).toMatch(/^[0-9a-f]{64}$/);
      expect(aliceExportRaw).not.toContain(state.bystander.user.id);
      expect(aliceExportRaw).not.toContain(state.bystander.user.email);

      const cmpAuth = aliceExport.artifacts["CMP-AUTH"] as {
        users: Array<Record<string, unknown>>;
        passkey_credentials: Array<Record<string, unknown>>;
        email_change_approvals: Array<Record<string, unknown>>;
      };
      expect(cmpAuth.users).toHaveLength(1);
      expect(cmpAuth.users[0].email).toBe(renamedEmail);
      expect(cmpAuth.users[0]).not.toHaveProperty("password_hash");
      expect(cmpAuth.passkey_credentials).toHaveLength(1);
      expect(cmpAuth.passkey_credentials[0].label).toBe("Chain C1 authenticator");
      expect(cmpAuth.passkey_credentials[0]).not.toHaveProperty("public_key");
      expect(cmpAuth.email_change_approvals).toHaveLength(2);

      const cmpOrm = aliceExport.artifacts["CMP-ORM"] as {
        personal_profiles: Array<{
          body_and_sensory_profile: {
            revisions: Array<{ fields: Array<{ field_id: string; value: unknown }> }>;
          };
        }>;
      };
      const exportedFields =
        cmpOrm.personal_profiles[0].body_and_sensory_profile.revisions[0].fields;
      expect(exportedFields).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ field_id: "FLD-AUD-BINAURAL", value: "low" }),
          expect.objectContaining({ field_id: "FLD-VIS-MOTION", value: "reduce" }),
        ]),
      );

      const cmpMail = aliceExport.artifacts["CMP-MAIL"] as {
        mail_preferences: Array<{ digest_enabled: number; preferred_locale: string }>;
      };
      expect(cmpMail.mail_preferences[0]).toMatchObject({
        digest_enabled: 1,
        preferred_locale: "sk",
      });

      const txtDownloadPromise = page.waitForEvent("download");
      await page.getByRole("button", { name: "Download readable text" }).click();
      const txtDownload = await txtDownloadPromise;
      expect(txtDownload.suggestedFilename()).toBe("fluctara-personal-data.txt");
      const aliceTxt = await readDownloadText(txtDownload);
      expect(aliceTxt).toContain("FLUCTARA PERSONAL DATA EXPORT");
      expect(aliceTxt).toContain(renamedEmail);
      expect(aliceTxt).toContain("CMP-AUTH");

      expect(
        queryScalarCount(
          rightsDb,
          "SELECT COUNT(*) AS total FROM rights_jobs WHERE subject_id = ? AND operation = ? AND status = ?",
          aliceId,
          "portability",
          "completed",
        ),
      ).toBeGreaterThanOrEqual(2);

      // Capture Bystander Bob's baseline export in a separate isolated browser context.
      const bobContext = await browser.newContext({ baseURL: state.app_origin });
      const bobPage = await bobContext.newPage();
      await guardLoopbackOnly(bobPage);
      try {
        await bobPage.goto("/login");
        await bobPage.getByPlaceholder("Email").fill(state.bystander.user.email);
        await bobPage.getByPlaceholder("Password (min 8 characters)").fill(state.bystander.password);
        await bobPage.getByRole("button", { name: "Sign in", exact: true }).click();
        await expect(bobPage).toHaveURL(/\/session\/?$/);

        await bobPage.goto("/privacy");
        await expect(
          bobPage.getByRole("heading", { name: "Your profile and context data" }),
        ).toBeVisible();
        const bobBeforePromise = bobPage.waitForEvent("download");
        await bobPage.getByRole("button", { name: "Download machine JSON" }).click();
        const bobBeforeRaw = await readDownloadText(await bobBeforePromise);
        const bobBefore = JSON.parse(bobBeforeRaw) as ExportArtifact;
        expect(bobBefore.receipt.status).toBe("completed");
        expect(bobBeforeRaw).not.toContain(aliceId);
        expect(bobBeforeRaw).not.toContain(renamedEmail);

        // ── 6. Account Erasure + Real Store Purge + Refused Sign-in + Export Gone ──
        const eraseResponsePromise = page.waitForResponse(
          (response) =>
            new URL(response.url()).pathname === "/api/v1/privacy/data" &&
            response.request().method() === "DELETE",
        );
        await page.getByLabel(/Type DELETE MY ACCOUNT/).fill("DELETE MY ACCOUNT");
        await page.getByRole("button", { name: "Delete account from active stores" }).click();
        const eraseResponse = await eraseResponsePromise;
        expect(eraseResponse.status()).toBe(200);
        const eraseBody = (await eraseResponse.json()) as ExportArtifact;
        expect(eraseBody.receipt.status).toBe("completed");
        const eraseComponents = new Map(
          eraseBody.receipt.components.map((item) => [item.component_id, item]),
        );
        expect(eraseComponents.get("CMP-AUTH")).toBeDefined();
        expect(eraseComponents.get("CMP-ORM")).toBeDefined();
        expect(eraseComponents.get("CMP-MAIL")).toBeDefined();
        expect(eraseComponents.get("CMP-BACKUP")).toMatchObject({
          component_status: "delayed",
          action_code: "backup.tombstone_recorded",
        });

        // A completed erasure ends the live session but keeps its receipt on /privacy
        // until the person chooses Finish, which returns the browser to /login.
        await expect(page.getByText("Receipt status: completed")).toBeVisible();
        await expect(page).toHaveURL(/\/privacy\/?$/);
        const postEraseCookies = await page.context().cookies();
        expect(postEraseCookies.find((cookie) => cookie.name === "fl_access")).toBeUndefined();
        await page.getByRole("button", { name: "Finish: return to sign in" }).click();
        await expect(page).toHaveURL(/\/login\/?$/);

        // Direct store assertions across auth.db, runtime.db, mail.db and rights.db.
        expect(queryScalarCount(authDb, "SELECT COUNT(*) AS total FROM users WHERE id = ?", aliceId)).toBe(0);
        expect(queryScalarCount(authDb, "SELECT COUNT(*) AS total FROM passkey_credentials WHERE user_id = ?", aliceId)).toBe(0);
        expect(queryScalarCount(authDb, "SELECT COUNT(*) AS total FROM refresh_tokens WHERE user_id = ?", aliceId)).toBe(0);
        expect(queryScalarCount(authDb, "SELECT COUNT(*) AS total FROM email_change_requests WHERE user_id = ?", aliceId)).toBe(0);
        expect(queryScalarCount(authDb, "SELECT COUNT(*) AS total FROM email_change_reservations WHERE user_id = ?", aliceId)).toBe(0);
        expect(queryScalarCount(authDb, "SELECT COUNT(*) AS total FROM erased_accounts WHERE user_id = ?", aliceId)).toBe(1);

        expect(queryScalarCount(runtimeDb, "SELECT COUNT(*) AS total FROM body_profiles WHERE owner_id = ?", aliceId)).toBe(0);
        expect(queryScalarCount(runtimeDb, "SELECT COUNT(*) AS total FROM body_profile_revisions WHERE owner_id = ?", aliceId)).toBe(0);
        expect(queryScalarCount(runtimeDb, "SELECT COUNT(*) AS total FROM generic_store WHERE user_id = ?", aliceId)).toBe(0);

        expect(queryScalarCount(mailDb, "SELECT COUNT(*) AS total FROM mail_preferences WHERE user_id = ?", aliceId)).toBe(0);
        expect(queryScalarCount(mailDb, "SELECT COUNT(*) AS total FROM mail_consents WHERE user_id = ?", aliceId)).toBe(0);
        expect(queryScalarCount(mailDb, "SELECT COUNT(*) AS total FROM mail_outbox WHERE user_id = ?", aliceId)).toBe(0);

        expect(queryScalarCount(rightsDb, "SELECT COUNT(*) AS total FROM rights_grants WHERE subject_id = ?", aliceId)).toBe(0);
        expect(
          queryScalarCount(
            rightsDb,
            "SELECT COUNT(*) AS total FROM rights_jobs WHERE subject_id = ? AND operation = ?",
            aliceId,
            "erasure",
          ),
        ).toBe(1);
        expect(
          queryScalarCount(
            rightsDb,
            "SELECT COUNT(*) AS total FROM rights_tombstones WHERE source_job_id = ? AND component_id = ? AND status = ?",
            eraseBody.job.job_id,
            "CMP-BACKUP",
            "pending_restore_reconciliation",
          ),
        ).toBe(1);

        // Post-erasure sign-in refused: virtual-authenticator passkey still exists on the client,
        // so clicking "Sign in with a passkey" sends a real assertion that the server refuses (401).
        const passkeyVerifyResponsePromise = page.waitForResponse(
          (response) =>
            response.url().endsWith("/api/v1/auth/passkeys/authentication/verify") &&
            response.request().method() === "POST",
        );
        await clickPasskeySignIn(page, cdp, authenticatorId, async () => {
          const passkeyVerifyResponse = await passkeyVerifyResponsePromise;
          expect(passkeyVerifyResponse.status()).toBe(401);
        });
        await expect(page).toHaveURL(/\/login\/?$/);

        // Password sign-in refused for both renamed and original addresses.
        const renamedPwLogin = await page.request.post("/api/v1/auth/login", {
          data: { email: renamedEmail, password },
        });
        expect(renamedPwLogin.status()).toBe(401);
        const originalPwLogin = await page.request.post("/api/v1/auth/login", {
          data: { email: initialEmail, password },
        });
        expect(originalPwLogin.status()).toBe(401);

        // Export gone / refused: replaying Alice's pre-erasure access token is blocked by tombstone epoch.
        const postEraseSovereigntyExport = await page.request.get(
          "/api/v1/privacy/sovereignty/export?format=machine",
          { headers: { Authorization: `Bearer ${aliceAccessToken}` } },
        );
        expect(postEraseSovereigntyExport.status()).toBe(401);
        const postEraseAccessExport = await page.request.get("/api/v1/privacy/export", {
          headers: { Authorization: `Bearer ${aliceAccessToken}` },
        });
        expect(postEraseAccessExport.status()).toBe(401);

        // ── 7. Bystander Bob's account, stores and access export remain unaffected ──
        await bobPage.reload();
        await expect(
          bobPage.getByRole("heading", { name: "Your profile and context data" }),
        ).toBeVisible();
        const bobAfterPromise = bobPage.waitForEvent("download");
        await bobPage.getByRole("button", { name: "Download machine JSON" }).click();
        const bobAfterRaw = await readDownloadText(await bobAfterPromise);
        const bobAfter = JSON.parse(bobAfterRaw) as ExportArtifact;

        expect(bobAfter.receipt.status).toBe("completed");
        expect(bobAfter.artifacts["CMP-ORM"]).toEqual(bobBefore.artifacts["CMP-ORM"]);
        expect(bobAfter.artifacts["CMP-MAIL"]).toEqual(bobBefore.artifacts["CMP-MAIL"]);
        const bobAuthAfter = bobAfter.artifacts["CMP-AUTH"] as {
          users: Array<{ email: string }>;
        };
        expect(bobAuthAfter.users[0]?.email).toBe(state.bystander.user.email);
        assertStoredUserEmail(authDb, state.bystander.user.id, state.bystander.user.email);
        expect(
          queryScalarCount(
            runtimeDb,
            "SELECT COUNT(*) AS total FROM body_profiles WHERE owner_id = ?",
            state.bystander.user.id,
          ),
        ).toBe(1);
        expect(
          queryScalarCount(
            mailDb,
            "SELECT COUNT(*) AS total FROM mail_preferences WHERE user_id = ?",
            state.bystander.user.id,
          ),
        ).toBe(1);
      } finally {
        await bobContext.close();
      }
    } finally {
      await detachVirtualAuthenticator(cdp, authenticatorId);
    }
  });

  test("passwordless passkey signup creates a resident credential, signs in, erases cleanly and refuses replay", async ({
    page,
  }) => {
    const state = readState();
    const { auth_db: authDb, mail_db: mailDb } = state.stores;
    const passkeyOnlyEmail = "passkey-only-c1@fluctara.test";

    const { cdp, authenticatorId } = await attachVirtualAuthenticator(page);
    try {
      await page.goto("/login");
      await page.getByRole("button", { name: "Create one" }).click();
      await page.getByPlaceholder("Display name").fill("Passkey Only C1");
      await page.getByPlaceholder("Email").fill(passkeyOnlyEmail);
      await withPasskeyPresence(cdp, authenticatorId, async () => {
        await page.getByRole("button", { name: "Create account with a passkey" }).click();
        await expect(
          page.getByText("Check your email to verify this account, then sign in with your passkey."),
        ).toBeVisible();
      });

      const rows = queryRows<{ id: string; password_hash: string; email_verified_at: string | null }>(
        authDb,
        "SELECT id, password_hash, email_verified_at FROM users WHERE email = ?",
        passkeyOnlyEmail,
      );
      expect(rows).toHaveLength(1);
      const userId = rows[0].id;
      expect(rows[0].password_hash).toBe("!passkey-only");
      expect(rows[0].email_verified_at).toBeNull();
      expect(
        queryScalarCount(
          authDb,
          "SELECT COUNT(*) AS total FROM passkey_credentials WHERE user_id = ?",
          userId,
        ),
      ).toBe(1);

      const mailRows = queryRows<{ text_body: string }>(
        mailDb,
        "SELECT text_body FROM mail_outbox WHERE user_id = ? AND template_key = ?",
        userId,
        "account.email_verification",
      );
      expect(mailRows).toHaveLength(1);
      const verifyUrl = extractOutboxUrl(mailRows[0].text_body, "/verify-email");

      await page.goto(verifyUrl.href);
      await expect(page.getByRole("heading", { name: "Email verified" })).toBeVisible();

      await page.goto("/login");
      await clickPasskeySignIn(page, cdp, authenticatorId, async () => {
        await expect(page).toHaveURL(/\/session\/?$/);
      });

      await page.goto("/privacy");
      const eraseResponsePromise = page.waitForResponse(
        (response) =>
          new URL(response.url()).pathname === "/api/v1/privacy/data" &&
          response.request().method() === "DELETE",
      );
      await page.getByLabel(/Type DELETE MY ACCOUNT/).fill("DELETE MY ACCOUNT");
      await page.getByRole("button", { name: "Delete account from active stores" }).click();
      expect((await eraseResponsePromise).status()).toBe(200);
      await expect(page.getByText("Receipt status: completed")).toBeVisible();
      await page.getByRole("button", { name: "Finish: return to sign in" }).click();
      await expect(page).toHaveURL(/\/login\/?$/);
      expect(queryScalarCount(authDb, "SELECT COUNT(*) AS total FROM users WHERE id = ?", userId)).toBe(0);
      expect(queryScalarCount(authDb, "SELECT COUNT(*) AS total FROM passkey_credentials WHERE user_id = ?", userId)).toBe(0);

      const refusedPromise = page.waitForResponse(
        (response) =>
          response.url().endsWith("/api/v1/auth/passkeys/authentication/verify") &&
          response.request().method() === "POST",
      );
      await clickPasskeySignIn(page, cdp, authenticatorId, async () => {
        expect((await refusedPromise).status()).toBe(401);
      });
    } finally {
      await detachVirtualAuthenticator(cdp, authenticatorId);
    }
  });

  test("negative controls: leftover runtime state file is refused and broken store assertion fails closed", async () => {
    const state = readState();
    const backendRoot = resolve(process.env.FLUCTARA_E2E_BACKEND_ROOT ?? "../FLUCTARA");
    const python = resolve(
      backendRoot,
      process.env.FLUCTARA_TEST_RUNTIME_PYTHON ?? ".venv/bin/python",
    );
    const script = resolve(backendRoot, "tests/e2e/serve_account_lifecycle_runtime.py");

    const scratch = mkdtempSync(join(tmpdir(), "fluctara-c1-leftover-"));
    try {
      const leftoverPath = join(scratch, "leftover-state.json");
      const sentinel = '{"leftover": "do-not-overwrite"}\n';
      writeFileSync(leftoverPath, sentinel, "utf8");

      const run = spawnSync(
        python,
        [script, "--state", leftoverPath, "--port", "0"],
        {
          cwd: backendRoot,
          env: {
            ...process.env,
            PYTHONPATH: process.env.PYTHONPATH
              ? `${resolve(backendRoot, "src")}:${process.env.PYTHONPATH}`
              : resolve(backendRoot, "src"),
          },
          encoding: "utf8",
          timeout: HANGING_STEP_MS,
        },
      );
      expect(run.status).toBe(2);
      expect(run.stderr).toContain("state file already exists");
      expect(run.stderr).toContain(leftoverPath);
      expect(readFileSync(leftoverPath, "utf8")).toBe(sentinel);
    } finally {
      rmSync(scratch, { recursive: true, force: true });
    }

    // Broken-step negative control: asserting the wrong stored email for the bystander fails closed.
    expect(() =>
      assertStoredUserEmail(
        state.stores.auth_db,
        state.bystander.user.id,
        "wrong-address@fluctara.test",
      ),
    ).toThrow(/Expected auth\.db user/);
  });

  test("device permission stays with the selected descriptor and synthetic rates are checked", async ({ page }) => {
    const { operator } = readState();
    const backend = resolve(process.env.FLUCTARA_E2E_BACKEND_ROOT ?? "../FLUCTARA");
    const fixture = resolve(backend, "tests/fixtures/capability_descriptor_v1_examples.json");
    const { unknown } = JSON.parse(readFileSync(fixture, "utf8"));
    for (const id of ["device_one", "device_two"]) {
      const response = await page.request.post("/api/v1/capabilities/devices", {
        headers: { Authorization: `Bearer ${operator.token}` },
        data: {
          ...unknown,
          descriptor_id: id,
          identity: { ...unknown.identity, runtime_device_id: id, model_name: id },
        },
      });
      expect(response.status()).toBe(200);
    }
    await page.goto("/login");
    await page.getByPlaceholder("Email").fill(operator.user.email);
    await page.getByPlaceholder("Password (min 8 characters)").fill(operator.password);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(page).toHaveURL(/\/session\/?$/);
    await page.goto("/devices");
    await page.getByRole("button", { name: /^Muse 2/ }).first().click();
    const devices = page.getByLabel("Discovered device", { exact: true });
    const permission = page.getByLabel("Use this unrecognised device without qualification");
    await devices.selectOption("device_one");
    await permission.check();
    await devices.selectOption("device_two");
    await expect.soft(permission).not.toBeChecked();
    await page.getByRole("button", { name: /^Synthetic Heart Rate/ }).first().click();
    const bpm = page.getByLabel("Heart rate", { exact: true });
    const connect = page.getByRole("button", { name: "Connect Synthetic Heart Rate" });
    await bpm.fill("0");
    await expect.soft(connect).toBeDisabled();
    await bpm.fill("72");
    await connect.click();
    const disconnect = page.getByRole("button", { name: "Disconnect", exact: true });
    await disconnect.click();
    await expect(disconnect).toHaveCount(0);
  });

  test("browser sensor bus stops on server refusal and cross-tab biometric withdrawal", async ({ page }) => {
    const { operator } = readState();
    await installSyntheticHeartRateStrap(page.context());
    await page.goto("/login");
    await page.getByPlaceholder("Email").fill(operator.user.email);
    await page.getByPlaceholder("Password (min 8 characters)").fill(operator.password);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(page).toHaveURL(/\/session\/?$/);

    let refused = false;
    let admitted = false;
    let detached = false;
    let reconfigured = false;
    page.on("websocket", (socket) => {
      if (new URL(socket.url()).pathname !== "/ws/devices") return;
      socket.on("framereceived", ({ payload }) => {
        const frame = JSON.parse(String(payload));
        if (frame.code === "privacy_choice_required" && frame.purpose === "PUR-BIOMETRIC") refused = true;
        if (frame.stream_id !== "ble.hr") return;
        if (frame.type === "sensor_bus_configured" && detached) reconfigured = true;
        if (frame.type === "frame_ingested" && frame.admitted) admitted = true;
        if (frame.type === "sensor_stream_unplugged") detached = true;
      });
    });
    await page.goto("/devices");
    const bus = page.getByRole("region", { name: "Browser sensor bus" });
    const pair = bus.getByRole("button", { name: /Pair BLE Heart Rate & RR/ });
    const stopped = async () => {
      const strap = await readSyntheticStrap(page);
      return !strap.notifying && !strap.connected;
    };
    await pair.click();
    await expect.poll(() => refused).toBe(true);
    await expect.poll(stopped).toBe(true);
    await expect(bus.getByText(/Biometric consent is required/)).toBeVisible();

    const privacy = await page.context().newPage();
    await guardLoopbackOnly(privacy);
    try {
      await privacy.goto("/privacy");
      const card = privacy.locator("article").filter({
        has: privacy.getByRole("heading", { name: "Optional biometric and sensor processing" }),
      });
      await card.getByRole("button", { name: "Allow", exact: true }).click();
      await expect(card.getByText("Allowed", { exact: true })).toBeVisible();
      await pair.click();
      await expect.poll(() => admitted).toBe(true);
      const projected = bus.getByText(/· φ .* rad · q/);
      await expect(projected).toBeVisible();
      const map = page.getByRole("region", { name: "Sensory body map" });
      const marker = map.locator('g[data-site-id="chest-hr"]');
      const ring = map.getByTestId("pulse-ring-chest-hr");
      const expectReading = async (state: "live" | "idle") => {
        await expect(marker).toHaveAttribute("data-live-state", state);
        await expect(marker).toHaveAccessibleName(new RegExp(`— ${state}$`, "i"));
        await expect(ring).toHaveCount(state === "live" ? 1 : 0);
      };
      await expectReading("live");
      // Pause only the BLE source. A silent paired strap must lose its live marker.
      await page.evaluate(() => document.documentElement.setAttribute("data-c1-hold-notifications", ""));
      const silent = await readSyntheticStrap(page);
      expect(silent).toMatchObject({ connected: true, notifying: true });
      await expect(projected).toHaveCount(0);
      await expectReading("idle");
      expect(await readSyntheticStrap(page)).toEqual(silent);
      expect(detached).toBe(false);
      await page.evaluate(() => document.documentElement.removeAttribute("data-c1-hold-notifications"));
      await expectReading("live");
      expect((await readSyntheticStrap(page)).notifications).toBeGreaterThan(silent.notifications);
      await bus.getByRole("button", { name: "Unplug stream" }).click();
      await expect.poll(stopped).toBe(true);
      await expect.poll(() => detached).toBe(true);
      await expect(projected).toHaveCount(0);
      const previous = await readSyntheticStrap(page);
      await page.evaluate(() => document.documentElement.setAttribute("data-c1-hold-notifications", ""));
      admitted = false;
      await pair.click();
      await expect.poll(() => reconfigured).toBe(true);
      await expect(bus.getByText(/Awaiting first admitted SignalFrame/)).toBeVisible();
      await expect(projected).toHaveCount(0);
      expect((await readSyntheticStrap(page)).notifications).toBe(previous.notifications);
      expect(admitted).toBe(false);
      await expectReading("idle");
      await page.evaluate(() => document.documentElement.removeAttribute("data-c1-hold-notifications"));
      await expect.poll(() => admitted).toBe(true);
      expect((await readSyntheticStrap(page)).notifications).toBeGreaterThan(previous.notifications);
      await expect(projected).toBeVisible();
      await expectReading("live");
      await expect(bus.getByRole("button", { name: "Unplug stream" })).toBeVisible();
      await card.getByRole("button", { name: "Withdraw", exact: true }).click();
      await expect(card.getByText("Not allowed", { exact: true })).toBeVisible();
      await expect.poll(stopped).toBe(true);
      await expect(bus.getByRole("button", { name: "Unplug stream" })).toHaveCount(0);
      await expect(pair).toBeEnabled();
      await expect(ring).toHaveCount(0);
    } finally {
      await privacy.close();
    }
  });
});
