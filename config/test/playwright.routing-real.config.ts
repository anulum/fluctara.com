// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Actual Next Studio routing map qualification
import { projectRoot } from "./playwright-paths";
import { defineConfig } from "@playwright/test";
import visuals from "./playwright.visuals-real.config";

/** Reuse the real API/account fixture and current Next development entry point. */
export default defineConfig({
  ...visuals,
  use: { ...visuals.use, channel: "chrome", launchOptions: { chromiumSandbox: true, args: ["--mute-audio"] } },
  testMatch: ["signal-routing.real.spec.ts"],
  outputDir: `${projectRoot}/output/playwright/signal-routing-real-results`,
});
