// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Deterministic real-browser and visual-regression configuration.

import { projectRoot, testDir } from "./playwright-paths";
import { defineConfig, devices } from "@playwright/test";
import { HANGING_STEP_MS, HANGING_TEST_MS, SERVER_START_MS } from "./limits";

export default defineConfig({
  timeout: HANGING_TEST_MS,
  expect: { timeout: HANGING_STEP_MS },
  testDir,
  testIgnore: ["**/*.real.spec.ts", "**/*.isolation.spec.ts", "**/*.nightly.spec.ts"],
  fullyParallel: false,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 2 : 0,
  workers: 1,
  reporter: "list",
  outputDir: `${projectRoot}/output/playwright/results`,
  snapshotPathTemplate: "{testDir}/__screenshots__/{arg}-{projectName}-{platform}{ext}",
  use: {
    baseURL: "http://127.0.0.1:3100",
    // Use the full Chromium renderer; headless shell crashes between contexts.
    channel: "chromium",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 1000 } },
    },
    {
      name: "mobile-chromium",
      use: { ...devices["Pixel 7"] },
    },
  ],
  webServer: {
    cwd: projectRoot,
    command: "pnpm serve:export --host 127.0.0.1 --port 3100",
    url: "http://127.0.0.1:3100/cosmos",
    reuseExistingServer: !process.env.CI,
    timeout: SERVER_START_MS,
  },
});
