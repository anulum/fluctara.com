// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Real-browser keyboard, preference, target-size, and reflow matrix.

import { expect, test, type Page, type Route } from "@playwright/test";

const user = { id: "e2e", email: "e2e@fluctara.test", display_name: "E2E" };
const protocol = {
  id: "focus",
  name: "Focus",
  category: "focus",
  difficulty: "beginner",
  total_duration_minutes: 5,
  popularity_score: 100,
  phases: [
    {
      name: "Settle",
      phase_type: "main",
      duration_minutes: 5,
      description: "Settle into the session",
      frequencies: {
        carrier_hz: 200,
        beat_hz: 10,
        modulation_depth: 0.5,
        pan_frequency: 0.1,
        volume: 0.7,
      },
      transition_time_seconds: 10,
    },
  ],
};

async function json(route: Route, value: unknown) {
  await route.fulfill({
    status: 200,
    contentType: "application/json",
    body: JSON.stringify(value),
  });
}

async function installApiContract(page: Page) {
  await page.addInitScript((cachedUser) => {
    window.localStorage.setItem("fluctara_user", JSON.stringify(cachedUser));
    if (!window.sessionStorage.getItem("__e2e_a11y_seeded")) {
      window.sessionStorage.setItem("__e2e_a11y_seeded", "1");
      window.localStorage.setItem(
        "fluctara_accessibility",
        JSON.stringify({
          reducedMotion: true,
          highContrast: true,
          dyslexiaFont: false,
          fontScale: 1.125,
        }),
      );
    }
  }, user);
  await page.route("**/api/v1/**", async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === "/api/v1/auth/me") return json(route, user);
    if (url.pathname === "/api/v1/i18n/profiles") {
      return json(route, {
        reduced_motion: true,
        high_contrast: true,
        dyslexia_friendly: false,
        font_scale: 1.125,
      });
    }
    if (url.pathname === "/api/v1/i18n/languages") {
      return json(route, {
        languages: [
          { code: "en", name: "English", native: "English", dir: "ltr" },
          { code: "sk", name: "Slovak", native: "Slovenčina", dir: "ltr" },
        ],
      });
    }
    if (url.pathname === "/api/v1/protocols/templates") {
      return json(route, { protocols: [protocol], total: 1 });
    }
    if (url.pathname === "/api/v1/personalization/constraint-candidates") {
      return json(route, []);
    }
    if (url.pathname === "/api/v1/capabilities/devices") {
      return json(route, []);
    }
    if (url.pathname === "/api/v1/onboarding/goals") {
      return json(route, { goals: { focus: "focus_attention" } });
    }
    if (url.pathname === "/api/v1/privacy/registry") {
      return json(route, {
        schema_version: "fluctara.rights.registry_projection.v1",
        purpose_registry_version: "2026-07-30.1",
        retention_registry_version: "2026-07-30.1",
        manifest_version: "2026-07-30.1",
        purposes: [
          {
            id: "PUR-PERSONALISE",
            label: "Personalisation",
            grant_mode: "explicit_opt_in",
            allowed_actions: ["profile.write"],
            withdrawal_effect: "stop_future_use",
            retention_profile: "RET-ACCOUNT",
            optional: true,
            recipients: [],
            notice_version: "2026-07-30.1",
          },
        ],
        retention_profiles: [],
      });
    }
    if (url.pathname === "/api/v1/privacy/sovereignty") {
      return json(route, {
        schema_version: "fluctara.user-sovereignty.v1",
        body_and_sensory_profile: null,
        context_profile: null,
        field_deletion_tombstones: [],
        consent_decisions: [],
        derived_data_lineage: [],
        deletion_boundaries: [],
      });
    }
    if (url.pathname === "/api/v1/privacy/consent") {
      return json(route, { purpose_id: "PUR-PERSONALISE", state: "granted" });
    }
    if (url.pathname === "/api/v1/body-profile/revisions") {
      return json(route, {
        profile_id: "profile-e2e",
        revision: 1,
        schema_version: "fluctara.body-sensory-profile.v1",
        notice_version: "2026-07-30.1",
        purpose_id: "PUR-PERSONALISE",
        fields: [
          {
            field_id: "FLD-AUD-BINAURAL",
            path: "auditory.binaural_tolerance",
            state: "unknown",
            value: null,
          },
        ],
        created_at: "2026-08-26T06:00:00Z",
        previous_digest: null,
        digest: "a".repeat(64),
      });
    }
    return route.fulfill({ status: 404, contentType: "application/json", body: "{}" });
  });
}

/** Every visible interactive element smaller than the 44 px target in either direction. */
async function undersizedTargets(page: Page) {
  return page.locator("a[href], button, select, input").evaluateAll((elements) =>
    elements.flatMap((element) => {
      const rect = element.getBoundingClientRect();
      const style = getComputedStyle(element);
      if (style.display === "none" || style.visibility === "hidden" || rect.width === 0) return [];
      if (rect.width >= 44 && rect.height >= 44) return [];
      return [
        {
          name: element.getAttribute("aria-label") || element.textContent?.trim() || element.tagName,
          width: rect.width,
          height: rect.height,
        },
      ];
    }),
  );
}

/** The contrast of accent-control text on each accent token in every supported palette. */
async function accentContrasts(page: Page) {
  return page.evaluate(() => {
    const luminance = (hex: string) => {
      const expanded =
        hex.length === 4
          ? `#${hex
              .slice(1)
              .split("")
              .map((value) => value.repeat(2))
              .join("")}`
          : hex;
      const channels = expanded
        .match(/[a-f\d]{2}/gi)
        ?.map((value) => parseInt(value, 16) / 255);
      if (!channels || channels.length !== 3) throw new Error(`Invalid colour: ${hex}`);
      const linear = channels.map((value) =>
        value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4,
      );
      return linear[0] * 0.2126 + linear[1] * 0.7152 + linear[2] * 0.0722;
    };
    const contrast = (foreground: string, background: string) => {
      const first = luminance(foreground);
      const second = luminance(background);
      return (Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05);
    };
    const root = document.documentElement;
    return [
      { theme: "dark", highContrast: false },
      { theme: "light", highContrast: false },
      { theme: "dark", highContrast: true },
      { theme: "light", highContrast: true },
    ].flatMap(({ theme, highContrast }) => {
      root.dataset.theme = theme;
      root.dataset.highContrast = highContrast ? "true" : "false";
      const style = getComputedStyle(root);
      const foreground = style.getPropertyValue("--accent-foreground").trim();
      return ["--accent", "--accent-2"].map((token) => ({
        palette: `${theme}${highContrast ? " high contrast" : ""} ${token}`,
        ratio: contrast(foreground, style.getPropertyValue(token).trim()),
      }));
    });
  });
}

/** Page-level horizontal overflow at 200 % text, with every element that leaves the viewport. */
async function horizontalOverflow(page: Page) {
  return page.evaluate(() => {
    document.documentElement.style.fontSize = "200%";
    const viewportWidth = document.documentElement.clientWidth;
    const offenders = Array.from(document.body.querySelectorAll("*")).flatMap((element) => {
      const rect = element.getBoundingClientRect();
      if (rect.right <= viewportWidth + 1 && rect.left >= -1) return [];
      return [{
        element: element.tagName,
        name: element.getAttribute("aria-label") || element.textContent?.trim().slice(0, 80),
        left: Math.round(rect.left),
        right: Math.round(rect.right),
      }];
    });
    return {
      overflow: document.documentElement.scrollWidth - viewportWidth,
      offenders,
    };
  });
}

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await installApiContract(page);
});

test("skip navigation, landmarks, and controls remain keyboard accessible", async ({ page }) => {
  await page.goto("/session");
  await expect(
    page.getByRole("heading", { level: 1, name: "Compiled session cockpit" }),
  ).toBeVisible();
  await expect(page.getByRole("heading", { level: 2, name: "No-device mode" })).toBeVisible();
  const main = page.getByRole("main");
  await expect(main).toHaveAttribute("id", "main-content");

  const skipLink = page.getByRole("link", { name: "Skip to main content" });
  await skipLink.focus();
  await page.keyboard.press("Enter");
  await expect(main).toBeFocused();
  await expect(page.getByRole("navigation", { name: "Primary" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();

  expect(await undersizedTargets(page)).toEqual([]);
});

test("the target-size check reports a control shrunk below 44 px", async ({ page }) => {
  await page.goto("/session");
  const signOut = page.getByRole("button", { name: "Sign out" });
  await expect(signOut).toBeVisible();
  await signOut.evaluate((button) =>
    button.setAttribute(
      "style",
      "width:20px!important;min-width:0!important;height:20px!important;min-height:0!important;padding:0!important;overflow:hidden!important",
    ),
  );
  const undersized = await undersizedTargets(page);
  expect(undersized.map((target) => target.name)).toContain("Sign out");
  expect(undersized.find((target) => target.name === "Sign out")?.width).toBeLessThan(44);
});

test("saved accessibility preferences apply before route interaction", async ({ page }) => {
  await page.goto("/language");
  await expect(page.getByRole("heading", { level: 1, name: "Language & accessibility" })).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("data-reduce-motion", "true");
  await expect(page.locator("html")).toHaveAttribute("data-high-contrast", "true");
  expect(await page.locator("html").evaluate((root) => getComputedStyle(root).fontSize)).toBe("18px");
  await expect(page.getByRole("checkbox", { name: "Reduce motion" })).toBeChecked();
  await expect(page.getByRole("checkbox", { name: "High contrast" })).toBeChecked();
});

test("corrupt accessibility storage does not block the persisted theme", async ({ page }) => {
  await page.goto("/language");
  await page.evaluate(() => {
    window.localStorage.setItem("fluctara-theme", "light");
    window.localStorage.setItem("fluctara_accessibility", "not-json");
  });
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
});

test("accent control text meets AA contrast in every supported palette", async ({ page }) => {
  await page.goto("/session");
  for (const result of await accentContrasts(page)) {
    expect(result.ratio, `${result.palette} contrast`).toBeGreaterThanOrEqual(4.5);
  }
});

test("the contrast check reports accent text that matches its background", async ({ page }) => {
  await page.goto("/session");
  await page.evaluate(() => {
    document.documentElement.style.setProperty("--accent", "#777777");
    document.documentElement.style.setProperty("--accent-foreground", "#787878");
  });
  const accent = (await accentContrasts(page)).filter((result) => result.palette.endsWith(" --accent"));
  expect(accent).toHaveLength(4);
  for (const result of accent) {
    expect(result.ratio, `${result.palette} contrast`).toBeLessThan(4.5);
  }
});

test("session and language routes reflow without page-level horizontal overflow", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  for (const path of ["/session", "/language"]) {
    await page.goto(path);
    await page.locator("main").waitFor();
    const { overflow, offenders } = await horizontalOverflow(page);
    expect(overflow, `${path} page overflow: ${JSON.stringify(offenders)}`).toBeLessThanOrEqual(1);
  }
});

test("the reflow check reports content wider than the viewport", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto("/session");
  await page.locator("main").waitFor();
  await page.evaluate(() => {
    const wide = document.createElement("div");
    wide.setAttribute("aria-label", "forced overflow");
    wide.style.width = "1000px";
    wide.style.height = "1px";
    document.body.append(wide);
  });
  const { overflow, offenders } = await horizontalOverflow(page);
  expect(overflow).toBeGreaterThan(1);
  expect(offenders.map((offender) => offender.name)).toContain("forced overflow");
});

test("calibration onboarding remains optional, keyboard operable, and mobile-safe", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto("/onboarding");
  await expect(page.getByRole("heading", { name: "Your setup, at your pace" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Skip onboarding" })).toBeVisible();
  await expect(page.getByText(/not a hearing, vision, neurological, or medical test/i)).toBeVisible();

  for (let step = 0; step < 7; step += 1) {
    const next = page.getByRole("button", { name: "Continue" });
    await next.focus();
    await page.keyboard.press("Enter");
  }
  await expect(page.getByRole("heading", { name: "Review before saving" })).toBeVisible();
  await expect(page.getByText(/current device answer.*not added/i)).toBeVisible();
  const save = page.getByRole("button", { name: "Save calibration" });
  await expect(save).toBeDisabled();
  await page.getByLabel("Save personalisation choices").check();
  await save.click();
  await expect(page.getByText("Calibration saved")).toBeVisible();
  await expect(page.getByText("Calibration receipt · revision 1")).toBeVisible();

  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(1);
});


test("Calm Chrome and gentle sensory-load governor operate by keyboard, persist pre-paint, keep AA contrast, and suppress animations and surprise popups", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.addInitScript(() => {
    if (!window.sessionStorage.getItem("__calm_chrome_e2e_seeded")) {
      window.sessionStorage.setItem("__calm_chrome_e2e_seeded", "1");
      window.localStorage.setItem(
        "fluctara_accessibility",
        JSON.stringify({
          reducedMotion: false,
          highContrast: false,
          dyslexiaFont: false,
          fontScale: 1,
          calmChrome: false,
          sensoryLoadMode: "standard",
        }),
      );
    }
  });
  await page.route("**/api/v1/i18n/profiles", async (route) => {
    if (route.request().method() === "PUT" || route.request().method() === "POST") {
      return json(route, { ok: true });
    }
    return json(route, {
      reduced_motion: false,
      high_contrast: false,
      dyslexia_friendly: false,
      font_scale: 1,
    });
  });

  await page.goto("/language");
  await expect(page.getByRole("heading", { level: 1, name: "Language & accessibility" })).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("data-calm-chrome", "false");
  await expect(page.locator("html")).toHaveAttribute("data-sensory-load", "standard");

  // Toggle both controls purely via keyboard focus + Space
  const calmCheckbox = page.getByRole("checkbox", { name: "Calm Chrome" });
  await calmCheckbox.focus();
  await page.keyboard.press("Space");
  await expect(calmCheckbox).toBeChecked();
  await expect(page.locator("html")).toHaveAttribute("data-calm-chrome", "true");

  const gentleCheckbox = page.getByRole("checkbox", { name: "Gentle sensory-load governor" });
  await gentleCheckbox.focus();
  await page.keyboard.press("Space");
  await expect(gentleCheckbox).toBeChecked();
  await expect(page.locator("html")).toHaveAttribute("data-sensory-load", "gentle");

  // Save via keyboard and reload to verify pre-paint /ui-init.js restoration
  const saveButton = page.getByRole("button", { name: "Save preferences" });
  await saveButton.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("main").getByRole("status")).toContainText("Saved");

  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-calm-chrome", "true");
  await expect(page.locator("html")).toHaveAttribute("data-sensory-load", "gentle");

  // Verify 44px minimum target sizes in Calm Chrome
  expect(await undersizedTargets(page)).toEqual([]);

  // Verify warm low-contrast palette tokens meet WCAG AA (>= 4.5:1) in both dark & light Calm Chrome,
  // zero radial glare, predictable 0.01ms linear transitions, zero running animations, and suppressed surprise toasts
  const calmCheck = await page.evaluate(() => {
    const luminance = (hex: string) => {
      const channels = hex.match(/[a-f\d]{2}/gi)?.map((v) => parseInt(v, 16) / 255);
      if (!channels || channels.length !== 3) throw new Error(`Invalid colour: ${hex}`);
      const linear = channels.map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
      return linear[0] * 0.2126 + linear[1] * 0.7152 + linear[2] * 0.0722;
    };
    const contrast = (fg: string, bg: string) => {
      const a = luminance(fg);
      const b = luminance(bg);
      return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    };

    // Inject a probe surprise-toast element to confirm Calm Chrome hides it cleanly
    const toast = document.createElement("div");
    toast.setAttribute("data-surprise-toast", "true");
    toast.textContent = "Unexpected promo popup";
    document.body.appendChild(toast);
    const toastDisplay = getComputedStyle(toast).display;
    toast.remove();

    const root = document.documentElement;
    const bodyStyle = getComputedStyle(document.body);
    const mainEl = document.querySelector("main")!;
    const mainStyle = getComputedStyle(mainEl);

    const palettes = ["dark", "light"].map((theme) => {
      root.dataset.theme = theme;
      root.dataset.highContrast = "false";
      root.dataset.calmChrome = "true";
      const s = getComputedStyle(root);
      const bg = s.getPropertyValue("--background").trim();
      const fg = s.getPropertyValue("--foreground").trim();
      const accent = s.getPropertyValue("--accent").trim();
      const accentFg = s.getPropertyValue("--accent-foreground").trim();
      return {
        theme,
        bg,
        textContrast: contrast(fg, bg),
        accentContrast: contrast(accentFg, accent),
      };
    });

    return {
      toastDisplay,
      bodyBackgroundImage: bodyStyle.backgroundImage,
      animationDuration: mainStyle.animationDuration,
      transitionDuration: mainStyle.transitionDuration,
      runningAnimations: document.getAnimations().length,
      palettes,
    };
  });

  expect(calmCheck.toastDisplay).toBe("none");
  expect(calmCheck.bodyBackgroundImage).toBe("none");
  expect(calmCheck.runningAnimations).toBe(0);
  expect(parseFloat(calmCheck.animationDuration)).toBeLessThanOrEqual(0.001);
  expect(parseFloat(calmCheck.transitionDuration)).toBeLessThanOrEqual(0.001);
  for (const palette of calmCheck.palettes) {
    expect(palette.textContrast, `${palette.theme} Calm Chrome text contrast`).toBeGreaterThanOrEqual(4.5);
    expect(palette.accentContrast, `${palette.theme} Calm Chrome accent contrast`).toBeGreaterThanOrEqual(4.5);
  }
});

test("Gentle mode suppresses /breathe pulsing visual animation in Chromium even with Calm Chrome and Reduced Motion off", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await installApiContract(page);
  await page.route("**/api/v1/i18n/profiles", async (route) =>
    json(route, {
      reduced_motion: false,
      high_contrast: false,
      dyslexia_friendly: false,
      font_scale: 1,
    }),
  );
  await page.addInitScript(() => {
    window.localStorage.setItem(
      "fluctara_accessibility",
      JSON.stringify({
        reducedMotion: false,
        highContrast: false,
        dyslexiaFont: false,
        fontScale: 1,
        calmChrome: false,
        sensoryLoadMode: "gentle",
      }),
    );
  });
  await page.route("**/api/v2/breath-pacer/patterns", async (route) =>
    json(route, {
      patterns: {
        coherence: {
          id: "coherence",
          name: "Heart Coherence",
          description: "Slow coherent breathing",
          inhale: 5,
          hold_in: 0,
          exhale: 5,
          hold_out: 0,
          frequency_hz: 0.1,
          breaths_per_min: 6,
          benefits: ["Heart-brain sync"],
          recommended_for: [],
        },
      },
    }),
  );

  await page.goto("/breathe");
  await expect(page.locator("html")).toHaveAttribute("data-sensory-load", "gentle");
  await expect(page.locator("html")).toHaveAttribute("data-calm-chrome", "false");
  await expect(page.locator("html")).toHaveAttribute("data-reduce-motion", "false");
  await page.getByRole("button", { name: "Start" }).click();
  const circle = page.getByTestId("pacer-circle");
  await expect(circle).toHaveAttribute("data-sensory-mode", "gentle");
  await expect(circle).toHaveAttribute("data-sensory-visual-suppressed", "true");
  const styles = await circle.evaluate((el) => ({
    transform: (el as HTMLElement).style.transform,
    transition: (el as HTMLElement).style.transition,
  }));
  expect(styles.transform).toBe("scale(1)");
  expect(styles.transition).toBe("none");
});
