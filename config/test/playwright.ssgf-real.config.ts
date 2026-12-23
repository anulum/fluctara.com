// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Actual static geometry workspace on desktop and mobile
import { projectRoot, testDir } from "./playwright-paths";
import { defineConfig, devices } from "@playwright/test";
import { resolve } from "node:path";

const backendRoot = resolve(process.env.FLUCTARA_E2E_BACKEND_ROOT ?? "../FLUCTARA");
const python = resolve(backendRoot, process.env.FLUCTARA_SSGF_RUNTIME_PYTHON ?? ".venv/bin/python");

export default defineConfig({
  testDir, testMatch: "**/ssgf.real.spec.ts", workers: 1, timeout: 45_000,
  fullyParallel: false, reporter: "list", outputDir: `${projectRoot}/output/playwright/ssgf-real-results`,
  use: { baseURL: "http://127.0.0.1:3117", trace: "retain-on-failure", screenshot: "only-on-failure" },
  projects: [
    { name: "desktop-real", use: { ...devices["Desktop Chrome"], channel: "chromium" } },
    { name: "mobile-real", use: { ...devices["Pixel 7"], channel: "chromium" } },
  ],
  webServer: [
    { cwd: projectRoot, command: '"$FLUCTARA_SSGF_RUNTIME_PYTHON" "$FLUCTARA_E2E_BACKEND_ROOT/tests/e2e/serve_lif_runtime.py" --state output/playwright/ssgf-real-state.json',
      env: { FLUCTARA_E2E_BACKEND_ROOT: backendRoot, FLUCTARA_SSGF_RUNTIME_PYTHON: python },
      url: "http://127.0.0.1:8817/health", reuseExistingServer: false,
      gracefulShutdown: { signal: "SIGTERM", timeout: 15_000 }, timeout: 120_000 },
    { cwd: projectRoot, command: "node tests/e2e/serve-ssgf-runtime.mjs", url: "http://127.0.0.1:3117/ssgf", reuseExistingServer: false, timeout: 120_000 },
  ],
});
