// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Exercise hydrated account pages without submitting a form
import { expect, test } from "@playwright/test";

test("open registration and switch recovery methods over HTTPS", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const response = await page.goto("/login");
  expect(response?.status()).toBe(200);
  expect(new URL(page.url()).protocol).toBe("https:");
  expect(await page.evaluate(() => window.isSecureContext)).toBe(true);

  const access = page.getByRole("region", { name: "Account access" });
  await access.getByRole("button", { name: "Create one" }).click();
  await expect(access.getByPlaceholder("Display name")).toBeVisible();
  await access.getByRole("button", { name: "Sign in", exact: true }).click();
  await access.getByRole("link", { name: "Recover passkey" }).click();
  await expect(page.getByRole("heading", { name: "Recover passkey" })).toBeVisible();
  await page.getByRole("tab", { name: "Password reset" }).click();
  await expect(page.getByRole("heading", { name: "Reset password" })).toBeVisible();
  await page.getByRole("link", { name: "Back to sign in" }).click();
  await expect(access.getByRole("heading", { name: "Sign in" })).toBeVisible();
  expect(errors).toEqual([]);
});
