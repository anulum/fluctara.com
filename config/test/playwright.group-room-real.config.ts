// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Browser group-room qualification against the real service

import { projectRoot, testDir } from "./playwright-paths";
import { defineConfig, devices } from "@playwright/test";
import { resolve } from "node:path";
import { HANGING_STEP_MS, HANGING_TEST_MS, SERVER_START_MS, SERVER_STOP_MS } from "./limits";

const backendRoot = resolve(process.env.FLUCTARA_E2E_BACKEND_ROOT ?? "../FLUCTARA");
const backend = "http://127.0.0.1:8817";
const frontend = "http://127.0.0.1:3117";

export default defineConfig({
  timeout: HANGING_TEST_MS,
  expect: { timeout: HANGING_STEP_MS },
  testDir,
  testMatch: "group-room.real.spec.ts",
  workers: 1,
  reporter: "list",
  outputDir: `${projectRoot}/output/playwright/group-room-real-results`,
  use: { baseURL: frontend, trace: "retain-on-failure", screenshot: "only-on-failure" },
  projects: [
    { name: "desktop-real", use: { ...devices["Desktop Chrome"], channel: "chromium" } },
    { name: "mobile-real", use: { ...devices["Pixel 7"], channel: "chromium" } },
  ],
  webServer: [
    {
      // This existing fixture serves the full app with three separate real accounts.
      cwd: projectRoot,
      command: '"$FLUCTARA_E2E_BACKEND_ROOT/.venv/bin/python" "$FLUCTARA_E2E_BACKEND_ROOT/tests/e2e/serve_progress_runtime.py" --state output/playwright/group-room-real-state.json',
      env: { FLUCTARA_E2E_BACKEND_ROOT: backendRoot },
      url: `${backend}/ready`,
      reuseExistingServer: false,
      gracefulShutdown: { signal: "SIGTERM", timeout: SERVER_STOP_MS },
      timeout: SERVER_START_MS,
    },
    {
      cwd: projectRoot,
      command: "pnpm dev --webpack --hostname 127.0.0.1 --port 3117",
      env: { NEXT_PUBLIC_API_BASE: backend },
      url: `${frontend}/session/together`,
      reuseExistingServer: false,
      timeout: SERVER_START_MS,
    },
  ],
});
