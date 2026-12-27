// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — HTTPS smoke for the two nightly browser engines
import { projectRoot, testDir } from "./playwright-paths";
import { defineConfig, devices } from "@playwright/test";
import { HANGING_STEP_MS, HANGING_TEST_MS, SERVER_START_MS } from "./limits";

const baseURL = "https://127.0.0.1:3102";

export default defineConfig({
  timeout: HANGING_TEST_MS,
  expect: { timeout: HANGING_STEP_MS },
  testDir,
  testMatch: "**/*.nightly.spec.ts",
  forbidOnly: true,
  workers: 1,
  reporter: "list",
  outputDir: `${projectRoot}/output/playwright/nightly-results`,
  // The export server generates a new self-signed loopback certificate on every start.
  use: { baseURL, ignoreHTTPSErrors: true },
  projects: [
    { name: "firefox", use: { ...devices["Desktop Firefox"] } },
    { name: "webkit", use: { ...devices["Desktop Safari"] } },
  ],
  webServer: {
    cwd: projectRoot,
    command: "node scripts/static-export-server.mjs --https --port 3102",
    url: baseURL + "/login",
    ignoreHTTPSErrors: true,
    reuseExistingServer: false,
    timeout: SERVER_START_MS,
  },
});
