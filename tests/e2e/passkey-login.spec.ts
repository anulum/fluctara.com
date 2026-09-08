// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Account-bound passkey login validation

import { test, expect } from "@playwright/test";

/** The real login page must reject an empty account before requesting a ceremony. */
test("passkey login requires an email before contacting the server", async ({ page }) => {
  const ceremonies: string[] = [];
  await page.route("https://api.fluctara.com/**", async (route) => {
    if (route.request().url().includes("/passkeys/")) ceremonies.push(route.request().url());
    await route.abort();
  });
  const authenticator = await page.context().newCDPSession(page);
  await authenticator.send("WebAuthn.enable");
  await authenticator.send("WebAuthn.addVirtualAuthenticator", { options: {
    protocol: "ctap2", transport: "internal", hasResidentKey: true,
    hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true,
  } });
  await page.goto("/login");
  await page.getByRole("button", { name: "Sign in with a passkey", exact: true }).click();
  await expect(page.getByText("Enter your email to sign in with a passkey.", { exact: true })).toBeVisible();
  expect(ceremonies).toEqual([]);
  await expect(page).toHaveURL(/\/login$/);
});
