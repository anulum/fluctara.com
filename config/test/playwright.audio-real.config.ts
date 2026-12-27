// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Real native audio browser integration configuration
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
  testMatch: ["audio-generation.real.spec.ts", "audio-resources.real.spec.ts", "AudioResources.real.spec.ts", "audio-queue.real.spec.ts", "protocol-audio.real.spec.ts"],
  fullyParallel: false, workers: 1, forbidOnly: true, retries: 0,
  reporter: "list", outputDir: `${projectRoot}/output/playwright/audio-real-results`,
  use: { ...devices["Desktop Chrome"], channel: "chromium", baseURL: "https://app.fluctara.com",
    serviceWorkers: "block", acceptDownloads: true, screenshot: "only-on-failure" },
  webServer: [
    {
      cwd: projectRoot,
      command: `"${backendRoot}/.venv/bin/python" "${backendRoot}/tests/e2e/serve_audio_runtime.py" --state $PWD/output/audio-real-state.json`,
      // Disposable accounts share one loopback client. Keep the request cap and pace the
      // authentication window to match this audio suite's one-minute traffic cadence.
      env: { FLUCTARA_AUTH_RATE_LIMIT_WINDOW_SECONDS: "60", FLUCTARA_AUTH_RATE_LIMIT_REQUESTS: "100" },
      url: "http://127.0.0.1:8767/health",
      reuseExistingServer: false,
      gracefulShutdown: { signal: "SIGTERM", timeout: SERVER_STOP_MS },
      timeout: SERVER_START_MS,
    },
    { cwd: projectRoot, command: "pnpm build && pnpm serve:export --host 127.0.0.1 --port 3101",
      url: "http://127.0.0.1:3101/studio", reuseExistingServer: false, gracefulShutdown: { signal: "SIGTERM", timeout: SERVER_STOP_MS }, timeout: SERVER_START_MS },
  ],
});
