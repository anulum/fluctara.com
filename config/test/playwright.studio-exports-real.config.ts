// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Actual saved audio export UI and native backend qualification
import { projectRoot, testDir } from "./playwright-paths";
import { resolve } from "node:path";
import { defineConfig, devices } from "@playwright/test";
import { HANGING_STEP_MS, HANGING_TEST_MS, SERVER_START_MS, SERVER_STOP_MS } from "./limits";

const state = resolve(process.env.FLUCTARA_STUDIO_E2E_STATE ?? "output/studio-export-real-state.json");
const root = resolve(process.env.FLUCTARA_STUDIO_EXPORT_ROOT ?? "output/studio-export-real-files");

/** Quote an operator-selected path as one shell argument, including apostrophes/spaces. */
function shellPath(value: string): string {
  return "'" + value.replaceAll("'", "'\\''") + "'";
}

export default defineConfig({
  timeout: HANGING_TEST_MS,
  expect: { timeout: HANGING_STEP_MS },
  testDir, testMatch: ["studio-exports.real.spec.ts"],
  fullyParallel: false, workers: 1, forbidOnly: true, retries: 0,
  reporter: "list", outputDir: `${projectRoot}/output/playwright/studio-export-real-results`,
  use: { ...devices["Desktop Chrome"], channel: "chromium", baseURL: "http://127.0.0.1:3101",
    serviceWorkers: "block", acceptDownloads: true, screenshot: "only-on-failure" },
  webServer: [
    { command: `.venv/bin/python tests/e2e/serve_audio_runtime.py --state ${shellPath(state)}`,
      cwd: resolve(process.env.FLUCTARA_E2E_BACKEND_ROOT ?? "../FLUCTARA"),
      env: { FLUCTARA_STUDIO_WRITES_ENABLED: "true", FLUCTARA_STUDIO_EXPORTS_ENABLED: "true",
        // All formats sign in through one disposable loopback client.
        FLUCTARA_AUTH_RATE_LIMIT_WINDOW_SECONDS: "60", FLUCTARA_STUDIO_EXPORT_ROOT: root },
      url: "http://127.0.0.1:8767/health", reuseExistingServer: false,
      gracefulShutdown: { signal: "SIGTERM", timeout: SERVER_STOP_MS }, timeout: SERVER_START_MS },
    { cwd: projectRoot, command: "pnpm dev --webpack --hostname 127.0.0.1 --port 3101",
      url: "http://127.0.0.1:3101/studio", reuseExistingServer: false,
      gracefulShutdown: { signal: "SIGTERM", timeout: SERVER_STOP_MS }, timeout: SERVER_START_MS },
  ],
});
