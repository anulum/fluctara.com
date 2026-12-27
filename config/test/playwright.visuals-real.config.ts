// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Actual Studio signal display qualification
import { projectRoot } from "./playwright-paths";
import { resolve } from "node:path";
import { defineConfig } from "@playwright/test";
import audio from "./playwright.audio-real.config";
import { HANGING_STEP_MS, HANGING_TEST_MS, SERVER_START_MS, SERVER_STOP_MS } from "./limits";

/** Quote an owned runtime path without interpreting spaces or apostrophes. */
function shellPath(value: string): string {
  return "'" + value.replaceAll("'", "'\\''") + "'";
}

const state = resolve(process.env.FLUCTARA_VISUAL_E2E_STATE ?? "output/signal-visual-real-state.json");

/** Exercise the current app, authenticated API and actual native audio. */
export default defineConfig({
  timeout: HANGING_TEST_MS,
  expect: { timeout: HANGING_STEP_MS },
  ...audio,
  use: { ...audio.use, baseURL: "http://127.0.0.1:3101", headless: false },
  testMatch: ["signal-visuals.real.spec.ts"],
  outputDir: `${projectRoot}/output/playwright/signal-visuals-real-results`,
  webServer: [
    {
      command: `.venv/bin/python tests/e2e/serve_audio_runtime.py --state ${shellPath(state)}`,
      cwd: resolve(process.env.FLUCTARA_E2E_BACKEND_ROOT ?? "../FLUCTARA"),
      env: { FLUCTARA_STUDIO_WRITES_ENABLED: "true", FLUCTARA_AUTH_RATE_LIMIT_REQUESTS: "100" },
      url: "http://127.0.0.1:8767/health",
      reuseExistingServer: false,
      gracefulShutdown: { signal: "SIGTERM", timeout: SERVER_STOP_MS },
      timeout: SERVER_START_MS,
    },
    {
      cwd: projectRoot,
      command: "pnpm dev --webpack --hostname 127.0.0.1 --port 3101",
      url: "http://127.0.0.1:3101/studio",
      reuseExistingServer: false,
      gracefulShutdown: { signal: "SIGTERM", timeout: SERVER_STOP_MS },
      timeout: SERVER_START_MS,
    },
  ],
});
