// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Actual saved timeline UI and backend qualification
import { projectRoot } from "./playwright-paths";
import { resolve } from "node:path";
import { defineConfig } from "@playwright/test";
import audio from "./playwright.audio-real.config";

export default defineConfig({
  ...audio,
  use: { ...audio.use, baseURL: "http://127.0.0.1:3101" },
  testMatch: ["studio-timeline.real.spec.ts"], timeout: 180000,
  outputDir: `${projectRoot}/output/playwright/studio-timeline-real-results`,
  webServer: [
    { command: `.venv/bin/python tests/e2e/serve_audio_runtime.py --state ${resolve("output/audio-real-state.json")}`,
      cwd: resolve(process.env.FLUCTARA_E2E_BACKEND_ROOT ?? "../FLUCTARA"), env: { FLUCTARA_STUDIO_WRITES_ENABLED: "true", FLUCTARA_AUTH_RATE_LIMIT_REQUESTS: "100" },
      url: "http://127.0.0.1:8767/health", reuseExistingServer: false, gracefulShutdown: { signal: "SIGTERM", timeout: 10000 }, timeout: 120000 },
    { cwd: projectRoot, command: "pnpm build && pnpm serve:export --host 127.0.0.1 --port 3101", url: "http://127.0.0.1:3101/studio",
      reuseExistingServer: false, gracefulShutdown: { signal: "SIGTERM", timeout: 10000 }, timeout: 180000 },
  ],
});
