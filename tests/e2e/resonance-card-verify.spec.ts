// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Real-Chromium WebCrypto Ed25519 Resonance Card verifier E2E tests
import { generateKeyPairSync, sign } from "node:crypto";
import { expect, test } from "@playwright/test";

function makeSignedTestVector(revoked: boolean) {
  const { publicKey, privateKey } = generateKeyPairSync("ed25519");
  const spki = publicKey.export({ type: "spki", format: "der" });
  const rawPub = spki.subarray(spki.length - 32);
  const payload = {
    v: 1,
    id: "0123456789abcdef",
    kid: "e2e-k1",
    p: "Solfeggio 528 Hz Chladni Study",
    ev: "artistic",
    d: 900,
    k: "scpn",
    pal: "scpn",
    at: "2026-11-27T09:00:00Z",
    note: "Browser WebCrypto Ed25519 check",
  };
  const payloadBytes = Buffer.from(JSON.stringify(payload), "utf8");
  const sig = sign(null, payloadBytes, privateKey);
  const token = `FLC1.${payloadBytes.toString("base64url")}.${sig.toString("base64url")}`;
  const keySet = {
    schema_version: "fluctara.resonance-card-keys.v1",
    keys: [{ key_id: "e2e-k1", public_key_base64url: rawPub.toString("base64url") }],
    revoked_key_ids: revoked ? ["e2e-k1"] : [],
  };
  return { token, keySet };
}

test("verifies a real Ed25519-signed #c= fragment locally in Chromium with zero console errors and zero auth probes", async ({ page }) => {
  const { token, keySet } = makeSignedTestVector(false);
  const errors: string[] = [];
  const apiRequests: string[] = [];
  page.on("pageerror", (err) => errors.push(err.message));
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  page.on("request", (req) => {
    const url = req.url();
    if (url.includes("/api/")) apiRequests.push(url);
  });

  await page.route("**/api/v1/cymatics/cards/keys", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(keySet),
    });
  });

  await page.goto(`/verify/card#c=${token}`);
  const status = page.getByTestId("card-verification-result");
  await expect(status).toHaveAttribute("data-valid", "true");
  await expect(status).toContainText("Signature Verified Against Published Key Set");
  await expect(page.getByTestId("card-verification-scope")).toContainText(
    /published server key set and revocation list/i,
  );
  await expect(status).toContainText("Solfeggio 528 Hz Chladni Study");
  expect(errors).toEqual([]);
  expect(apiRequests).toHaveLength(1);
  expect(apiRequests[0]).toContain("/api/v1/cymatics/cards/keys");
  expect(apiRequests[0]).not.toContain(token);
});

test("fails closed in Chromium when the signing key id is revoked", async ({ page }) => {
  const { token, keySet } = makeSignedTestVector(true);
  await page.route("**/api/v1/cymatics/cards/keys", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(keySet),
    });
  });

  await page.goto(`/verify/card#c=${token}`);
  const status = page.getByTestId("card-verification-result");
  await expect(status).toHaveAttribute("data-valid", "false");
  await expect(status).toContainText("Verification Failed");
  await expect(status).toContainText(/revoked/i);
});

test("distinguishes offline imported key verification with explicit revocation-unavailable warning", async ({ page }) => {
  const { token, keySet } = makeSignedTestVector(false);
  await page.route("**/api/v1/cymatics/cards/keys", async (route) => {
    await route.abort("failed");
  });

  await page.goto("/verify/card");
  await page.locator("details summary").click();
  await page.getByLabel("Offline key set JSON").fill(JSON.stringify(keySet));
  await page.getByLabel("Verification token or URL").fill(token);
  await page.getByRole("button", { name: "Verify token" }).click();

  const status = page.getByTestId("card-verification-result");
  await expect(status).toHaveAttribute("data-valid", "true");
  await expect(status).toContainText("Signature Verified Against Imported Key Set (Offline)");
  await expect(page.getByTestId("card-verification-scope")).toContainText(
    /current online key revocation status is unavailable/i,
  );
});
