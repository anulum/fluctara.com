// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Real-Chromium RTL layout audit and unmirrored anatomical L/R invariant test.

import { expect, test, type Page, type Route } from "@playwright/test";

const USER = { id: "e2e-rtl", email: "rtl@fluctara.test", display_name: "RTL Auditor" };

async function json(route: Route, body: unknown) {
  await route.fulfill({
    status: 200,
    contentType: "application/json",
    body: JSON.stringify(body),
  });
}

async function setupRtlPage(page: Page) {
  await page.addInitScript((cachedUser) => {
    window.localStorage.setItem("fluctara_user", JSON.stringify(cachedUser));
    window.localStorage.setItem("fluctara_language", "qps-rtl");
    window.localStorage.setItem(
      "fluctara_accessibility",
      JSON.stringify({
        reducedMotion: false,
        tactileOutput: true,
        hapticCues: true,
        highContrast: false,
        dyslexiaFont: false,
        fontScale: 1,
        cvdPalette: "deuteranopia",
      }),
    );
  }, USER);

  await page.route("**/api/v1/**", async (route) => {
    const { pathname } = new URL(route.request().url());
    if (pathname === "/api/v1/auth/me") return json(route, USER);
    if (pathname === "/api/v1/i18n/languages") {
      return json(route, {
        languages: [
          { code: "en", name: "English", native: "English", dir: "ltr" },
          { code: "sk", name: "Slovak", native: "Slovenčina", dir: "ltr" },
          { code: "qps-rtl", name: "Pseudo RTL", native: "Pseudo RTL", dir: "rtl" },
        ],
      });
    }
    if (pathname === "/api/v1/i18n/profiles") {
      return json(route, {
        language: "qps-rtl",
        reduced_motion: false,
        high_contrast: false,
        dyslexia_friendly: false,
        font_scale: 1,
      });
    }
    if (pathname === "/api/v1/personalization/calibration-passport") {
      return json(route, {
        schema_version: "fluctara.calibration-passport.v1",
        passport_id: "rtl-audit",
        created_at: "2026-11-27T00:00:00Z",
        updated_at: "2026-11-27T00:00:00Z",
        components: {},
      });
    }
    if (pathname === "/api/v1/membership/access") {
      return json(route, { tier: "free", features: {} });
    }
    return json(route, {});
  });
}

test.describe("RTL layout parity and unmirrored anatomical L/R indicators", () => {
  test("applies dir=rtl pre-paint, keeps zero horizontal overflow at desktop and mobile, and preserves physical L-left-of-R on calibration", async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (err) => errors.push(err.message));
    page.on("console", (msg) => {
      if (msg.type() === "error" && !msg.text().includes("Failed to load resource")) {
        errors.push(msg.text());
      }
    });

    await setupRtlPage(page);

    for (const viewport of [
      { width: 1280, height: 800 },
      { width: 390, height: 844 },
    ]) {
      await page.setViewportSize(viewport);
      await page.goto("/language", { waitUntil: "domcontentloaded" });
      await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
      await expect(page.locator("html")).toHaveAttribute("data-cvd-palette", "deuteranopia");

      const langOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(langOverflow).toBeLessThanOrEqual(1);

      await page.goto("/calibration", { waitUntil: "domcontentloaded" });
      await expect(page.locator("html")).toHaveAttribute("dir", "rtl");

      const lrBar = page.getByTestId("headphone-anatomical-lr");
      await expect(lrBar).toBeVisible();
      await expect(lrBar).toHaveAttribute("dir", "ltr");

      const leftBox = await page.getByTestId("headphone-anatomical-left").boundingBox();
      const rightBox = await page.getByTestId("headphone-anatomical-right").boundingBox();
      expect(leftBox).not.toBeNull();
      expect(rightBox).not.toBeNull();
      expect(leftBox!.x + leftBox!.width).toBeLessThanOrEqual(rightBox!.x);

      const calOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(calOverflow).toBeLessThanOrEqual(1);
    }

    expect(errors).toEqual([]);
  });
});
