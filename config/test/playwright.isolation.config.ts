// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Cross-origin isolation of every exported page in Chromium, Firefox and WebKit
import { projectRoot, testDir } from "./playwright-paths";
import { defineConfig, devices } from "@playwright/test";
import { HANGING_STEP_MS, HANGING_TEST_MS, SERVER_START_MS } from "./limits";

const PORT = 3101;

export default defineConfig({
  timeout: HANGING_TEST_MS,
  expect: { timeout: HANGING_STEP_MS },
  testDir,
  testMatch: "**/*.isolation.spec.ts",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 2 : 4,
  reporter: "list",
  outputDir: `${projectRoot}/output/playwright/isolation-results`,
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    trace: "retain-on-failure",
  },
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"], channel: "chromium" } },
    { name: "firefox", use: { ...devices["Desktop Firefox"] } },
    { name: "webkit", use: { ...devices["Desktop Safari"] } },
  ],
  webServer: {
    cwd: projectRoot,
    command: `pnpm serve:export --host 127.0.0.1 --port ${PORT}`,
    url: `http://127.0.0.1:${PORT}/login`,
    reuseExistingServer: !process.env.CI,
    timeout: SERVER_START_MS,
  },
});
