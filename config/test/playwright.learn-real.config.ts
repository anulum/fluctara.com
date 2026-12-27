// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Actual chart-reading browser/API boundary qualification.
import { projectRoot, testDir } from "./playwright-paths";
import { defineConfig, devices } from "@playwright/test";
import { resolve } from "node:path";
import { HANGING_STEP_MS, HANGING_TEST_MS, SERVER_START_MS, SERVER_STOP_MS } from "./limits";

// The backend checkout that serves the disposable runtime; CI sets the commit it pins.
const backendRoot = resolve(process.env.FLUCTARA_E2E_BACKEND_ROOT ?? "../FLUCTARA");

export default defineConfig({
  timeout: HANGING_TEST_MS,
  expect: { timeout: HANGING_STEP_MS },
  testDir,
  testMatch: "**/learn-readings.real.spec.ts",
  fullyParallel: false,
  workers: 1,
  reporter: "list",
  outputDir: `${projectRoot}/output/playwright/learn-real-results`,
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
      cwd: projectRoot,
      command: `"${backendRoot}/.venv/bin/python" "${backendRoot}/tests/e2e/serve_learn_runtime.py" --state output/playwright/learn-real-state.json`,
      url: "http://127.0.0.1:8767/health",
      reuseExistingServer: false,
      gracefulShutdown: { signal: "SIGTERM", timeout: SERVER_STOP_MS },
      timeout: SERVER_START_MS,
    },
    {
      // The export must call the disposable API, so this suite builds its own.
      cwd: projectRoot,
      command:
        "NEXT_PUBLIC_API_BASE=http://127.0.0.1:8767 pnpm build && node scripts/static-export-server.mjs --host 127.0.0.1 --port 3101",
      url: "http://127.0.0.1:3101/cosmos",
      reuseExistingServer: false,
      timeout: SERVER_START_MS,
    },
  ],
});
