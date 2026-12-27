// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Cross-repository real-stack visual runtime evidence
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
  testMatch: "**/visual-dose.real.spec.ts",
  fullyParallel: false,
  workers: 1,
  reporter: "list",
  outputDir: `${projectRoot}/output/playwright/visual-real-results`,
  use: {
    baseURL: "http://127.0.0.1:3100",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    {
      name: "chromium-real-stack",
      use: {
        ...devices["Desktop Chrome"],
        bypassCSP: true,
        viewport: { width: 1440, height: 1000 },
      },
    },
  ],
  webServer: [
    {
      cwd: projectRoot,
      command:
        `"${backendRoot}/.venv/bin/python" "${backendRoot}/tests/e2e/serve_visual_runtime.py" --state $PWD/output/visual-real-state.json`,
      url: "http://127.0.0.1:8766/health",
      reuseExistingServer: false,
      gracefulShutdown: { signal: "SIGTERM", timeout: SERVER_STOP_MS },
      timeout: SERVER_START_MS,
    },
    {
      cwd: projectRoot,
      command:
        "NEXT_PUBLIC_API_BASE=http://127.0.0.1:8766 npm run build && npm run serve:export -- --host 127.0.0.1 --port 3100",
      url: "http://127.0.0.1:3100/session",
      reuseExistingServer: false,
      timeout: SERVER_START_MS,
    },
  ],
});
