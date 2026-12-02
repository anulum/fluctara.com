// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Passkey-first signup, discoverable sign-in, and recovery E2E

import { test, expect } from "@playwright/test";

const SAMPLE_USER = {
  id: "user-passkey-1",
  email: "nova@fluctara.test",
  display_name: "Nova",
  has_password: false,
};

const B64_CHALLENGE = "cGFzc2tleS1maXJzdC1jaGFsbGVuZ2UtMzItYnl0ZXM";
const B64_USER_ID = "dXNlci1wYXNza2V5LTE";

test("passkey-only signup, discoverable sign-in without email, and recovery run over WebAuthn", async ({
  page,
  baseURL,
}) => {
  const parsedBase = new URL(baseURL ?? "http://localhost:3100");
  if (parsedBase.hostname === "127.0.0.1") parsedBase.hostname = "localhost";
  const webauthnBase = parsedBase.toString().replace(/\/$/, "");
  const seenRequests: { url: string; body: Record<string, unknown> | null }[] = [];
  let signedIn = false;

  await page.route("**/api/**", async (route) => {
    const req = route.request();
    const url = req.url();
    const body = req.postData() ? (JSON.parse(req.postData()!) as Record<string, unknown>) : null;
    seenRequests.push({ url, body });

    if (url.endsWith("/api/v1/auth/me")) {
      return signedIn
        ? route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(SAMPLE_USER) })
        : route.fulfill({ status: 401, contentType: "application/json", body: JSON.stringify({ detail: "Not authenticated" }) });
    }
    if (url.endsWith("/api/v1/auth/passkeys/signup/options")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          ceremony_token: "signup-ceremony-1",
          options: {
            rp: { id: "localhost", name: "Fluctara" },
            user: { id: B64_USER_ID, name: "nova@fluctara.test", displayName: "Nova" },
            challenge: B64_CHALLENGE,
            pubKeyCredParams: [{ type: "public-key", alg: -7 }],
            authenticatorSelection: {
              residentKey: "required",
              requireResidentKey: true,
              userVerification: "required",
            },
            attestation: "none",
          },
        }),
      });
    }
    if (url.endsWith("/api/v1/auth/passkeys/signup/verify")) {
      return route.fulfill({
        status: 201,
        contentType: "application/json",
        body: JSON.stringify({
          verification_required: true,
          registered: true,
          credential_id: String((body?.credential as { id?: string } | undefined)?.id ?? "cred"),
          user: SAMPLE_USER,
        }),
      });
    }
    if (url.endsWith("/api/v1/auth/passkeys/authentication/options")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          ceremony_token: "auth-ceremony-1",
          options: {
            challenge: B64_CHALLENGE,
            rpId: "localhost",
            allowCredentials: [],
            userVerification: "required",
          },
        }),
      });
    }
    if (url.endsWith("/api/v1/auth/passkeys/authentication/verify")) {
      signedIn = true;
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ token: "access-tok", csrf: "csrf-tok", user: SAMPLE_USER }),
      });
    }
    if (url.endsWith("/api/v1/auth/passkeys/recovery/options")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          ceremony_token: "recovery-ceremony-1",
          options: {
            rp: { id: "localhost", name: "Fluctara" },
            user: { id: B64_USER_ID, name: "nova@fluctara.test", displayName: "Nova" },
            challenge: B64_CHALLENGE,
            pubKeyCredParams: [{ type: "public-key", alg: -7 }],
            authenticatorSelection: {
              residentKey: "required",
              requireResidentKey: true,
              userVerification: "required",
            },
            attestation: "none",
          },
        }),
      });
    }
    if (url.endsWith("/api/v1/auth/passkeys/recovery/verify")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ recovered: true, credential_id: "recovered-cred" }),
      });
    }
    return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({}) });
  });

  const cdp = await page.context().newCDPSession(page);
  await cdp.send("WebAuthn.enable");
  await cdp.send("WebAuthn.addVirtualAuthenticator", {
    options: {
      protocol: "ctap2",
      transport: "internal",
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
      automaticPresenceSimulation: true,
    },
  });

  await page.goto(`${webauthnBase}/login`);
  await expect(page.getByPlaceholder("Email")).toHaveAttribute("autocomplete", "username webauthn");
  await page.getByRole("button", { name: "Create one" }).click();
  await page.getByPlaceholder("Display name").fill("Nova");
  await page.getByPlaceholder("Email").fill("nova@fluctara.test");
  await page.getByRole("button", { name: "Create account with a passkey" }).click();
  await expect(
    page.getByText("Check your email to verify this account, then sign in with your passkey."),
  ).toBeVisible();

  await page.getByPlaceholder("Email").fill("");
  await page.getByRole("button", { name: "Sign in with a passkey", exact: true }).click();
  await expect(page).toHaveURL(/\/session$/);
  const authReq = seenRequests.find((entry) =>
    entry.url.endsWith("/api/v1/auth/passkeys/authentication/options"),
  );
  expect(authReq?.body).toEqual({});

  await page.goto(`${webauthnBase}/reset-password?mode=passkey&email=nova%40fluctara.test&token=recovery-token-123456`);
  await page.getByLabel("Name your replacement passkey").fill("Backup laptop");
  await page.getByRole("button", { name: "Register replacement passkey" }).click();
  await expect(page.getByRole("heading", { name: "Passkey recovered" })).toBeVisible();
});
