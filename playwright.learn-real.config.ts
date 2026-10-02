// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Actual chart-reading browser/API boundary qualification.
import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./tests/e2e",
  testMatch: "**/learn-readings.real.spec.ts",
  fullyParallel: false,
  workers: 1,
  reporter: "list",
  outputDir: "output/playwright/learn-real-results",
  use: {
    baseURL: "http://127.0.0.1:3101",
    // Static preview CSP normally permits the production API, not this disposable loopback API.
    bypassCSP: true,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    { name: "desktop-real", use: { ...devices["Desktop Chrome"], channel: "chromium" } },
    { name: "mobile-real", use: { ...devices["Pixel 7"], channel: "chromium" } },
  ],
  webServer: [
    {
      command: "../FLUCTARA/.venv/bin/python ../FLUCTARA/tests/e2e/serve_learn_runtime.py --state output/playwright/learn-real-state.json",
      url: "http://127.0.0.1:8767/health",
      reuseExistingServer: false,
      gracefulShutdown: { signal: "SIGTERM", timeout: 15_000 },
      timeout: 120_000,
    },
    {
      command: "node scripts/static-export-server.mjs --host 127.0.0.1 --port 3101",
      url: "http://127.0.0.1:3101/cosmos",
      reuseExistingServer: false,
      timeout: 120_000,
    },
  ],
});
