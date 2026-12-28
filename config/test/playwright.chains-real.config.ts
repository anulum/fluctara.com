// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Real end-to-end action chains against disposable backend runtimes

import { projectRoot, testDir } from "./playwright-paths";
import { defineConfig, devices } from "@playwright/test";
import { resolve } from "node:path";
import { HANGING_STEP_MS, HANGING_TEST_MS, SERVER_START_MS, SERVER_STOP_MS } from "./limits";

const backendRoot = resolve(process.env.FLUCTARA_E2E_BACKEND_ROOT ?? "../FLUCTARA");
const python = resolve(
  backendRoot,
  process.env.FLUCTARA_TEST_RUNTIME_PYTHON ?? ".venv/bin/python",
);
const pythonPath = process.env.PYTHONPATH
  ? `${resolve(backendRoot, "src")}:${process.env.PYTHONPATH}`
  : resolve(backendRoot, "src");

/** Serial real-browser action chains against the disposable backend and static export. */
export default defineConfig({
  timeout: HANGING_TEST_MS,
  expect: { timeout: HANGING_STEP_MS },
  testDir,
  testMatch: "**/*.chain.real.spec.ts",
  workers: 1,
  fullyParallel: false,
  retries: 0,
  reporter: "list",
  outputDir: `${projectRoot}/output/playwright/chains-real-results`,
  use: {
    baseURL: "http://localhost:3118",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    {
      name: "c1-account-lifecycle",
      testMatch: "**/account-lifecycle.chain.real.spec.ts",
      use: {
        ...devices["Desktop Chrome"],
        channel: "chromium",
        baseURL: "http://localhost:3118",
      },
    },
    {
      name: "c2-listening-session",
      testMatch: ["**/listening-session.chain.real.spec.ts", "**/session-records.chain.real.spec.ts"],
      use: {
        ...devices["Desktop Chrome"],
        channel: "chromium",
        baseURL: "http://localhost:3119",
      },
    },
    {
      name: "c3-biometric-consent",
      testMatch: ["**/biometric-consent.chain.real.spec.ts","**/contemplative.chain.real.spec.ts"],
      use: {
        ...devices["Desktop Chrome"],
        channel: "chromium",
        baseURL: "http://localhost:3120",
      },
    },
    {
      name: "c4-purchase-to-download",
      testMatch: "**/purchase-to-download.chain.real.spec.ts",
      use: {
        ...devices["Desktop Chrome"],
        channel: "chromium",
        baseURL: "http://localhost:3121",
      },
    },
    {
      // Use the C1 test accounts to check catalogue parity and cross-tab isolation.
      name: "c5-sensory-catalogue",
      testMatch: "**/sensory-catalogue.chain.real.spec.ts",
      use: { ...devices["Desktop Chrome"], channel: "chromium" },
    },
    {
      name: "c5-demo-membership",
      testMatch: "**/membership.chain.real.spec.ts",
      use: {
        ...devices["Desktop Chrome"],
        channel: "chromium",
        baseURL: "http://localhost:3118",
      },
    },
  ],
  webServer: [
    {
      cwd: projectRoot,
      command:
        '"$FLUCTARA_CHAINS_RUNTIME_PYTHON" "$FLUCTARA_E2E_BACKEND_ROOT/tests/e2e/serve_account_lifecycle_runtime.py" --state output/playwright/chains-c1-state.json --port 8818 --app-origin http://localhost:3118',
      env: {
        FLUCTARA_E2E_BACKEND_ROOT: backendRoot,
        FLUCTARA_CHAINS_RUNTIME_PYTHON: python,
        PYTHONPATH: pythonPath,
      },
      url: "http://127.0.0.1:8818/health",
      reuseExistingServer: false,
      gracefulShutdown: { signal: "SIGTERM", timeout: SERVER_STOP_MS },
      timeout: SERVER_START_MS,
    },
    {
      cwd: projectRoot,
      command: "node tests/e2e/serve-chains-runtime.mjs",
      env: {
        FLUCTARA_CHAINS_FE_PORT: "3118",
        FLUCTARA_CHAINS_API_PORT: "8818",
      },
      url: "http://localhost:3118/login",
      reuseExistingServer: false,
      gracefulShutdown: { signal: "SIGTERM", timeout: SERVER_STOP_MS },
      timeout: SERVER_START_MS,
    },
    {
      cwd: projectRoot,
      command:
        '"$FLUCTARA_CHAINS_RUNTIME_PYTHON" "$FLUCTARA_E2E_BACKEND_ROOT/tests/e2e/serve_listening_session_runtime.py" --state output/playwright/chains-c2-state.json --port 8819 --app-origin http://localhost:3119',
      env: {
        FLUCTARA_E2E_BACKEND_ROOT: backendRoot,
        FLUCTARA_CHAINS_RUNTIME_PYTHON: python,
        PYTHONPATH: pythonPath,
      },
      url: "http://127.0.0.1:8819/health",
      reuseExistingServer: false,
      gracefulShutdown: { signal: "SIGTERM", timeout: SERVER_STOP_MS },
      timeout: SERVER_START_MS,
    },
    {
      cwd: projectRoot,
      command: "node tests/e2e/serve-chains-runtime.mjs",
      env: {
        FLUCTARA_CHAINS_FE_PORT: "3119",
        FLUCTARA_CHAINS_API_PORT: "8819",
      },
      url: "http://localhost:3119/login",
      reuseExistingServer: false,
      gracefulShutdown: { signal: "SIGTERM", timeout: SERVER_STOP_MS },
      timeout: SERVER_START_MS,
    },
    {
      cwd: projectRoot,
      command:
        '"$FLUCTARA_CHAINS_RUNTIME_PYTHON" "$FLUCTARA_E2E_BACKEND_ROOT/tests/e2e/serve_biometric_consent_runtime.py" --state output/playwright/chains-c3-state.json --port 8820 --app-origin http://localhost:3120',
      env: {
        FLUCTARA_E2E_BACKEND_ROOT: backendRoot,
        FLUCTARA_CHAINS_RUNTIME_PYTHON: python,
        PYTHONPATH: pythonPath,
      },
      url: "http://127.0.0.1:8820/health",
      reuseExistingServer: false,
      gracefulShutdown: { signal: "SIGTERM", timeout: SERVER_STOP_MS },
      timeout: SERVER_START_MS,
    },
    {
      cwd: projectRoot,
      command: "node tests/e2e/serve-chains-runtime.mjs",
      env: {
        FLUCTARA_CHAINS_FE_PORT: "3120",
        FLUCTARA_CHAINS_API_PORT: "8820",
      },
      url: "http://localhost:3120/login",
      reuseExistingServer: false,
      gracefulShutdown: { signal: "SIGTERM", timeout: SERVER_STOP_MS },
      timeout: SERVER_START_MS,
    },
    {
      cwd: projectRoot,
      command:
        '"$FLUCTARA_CHAINS_RUNTIME_PYTHON" "$FLUCTARA_E2E_BACKEND_ROOT/tests/e2e/serve_purchase_to_download_runtime.py" --state output/playwright/chains-c4-state.json --port 8821 --app-origin http://localhost:3121',
      env: {
        FLUCTARA_E2E_BACKEND_ROOT: backendRoot,
        FLUCTARA_CHAINS_RUNTIME_PYTHON: python,
        PYTHONPATH: pythonPath,
      },
      url: "http://127.0.0.1:8821/health",
      reuseExistingServer: false,
      gracefulShutdown: { signal: "SIGTERM", timeout: SERVER_STOP_MS },
      timeout: SERVER_START_MS,
    },
    {
      cwd: projectRoot,
      command: "node tests/e2e/serve-chains-runtime.mjs",
      env: {
        FLUCTARA_CHAINS_FE_PORT: "3121",
        FLUCTARA_CHAINS_API_PORT: "8821",
      },
      url: "http://localhost:3121/login",
      reuseExistingServer: false,
      gracefulShutdown: { signal: "SIGTERM", timeout: SERVER_STOP_MS },
      timeout: SERVER_START_MS,
    },
  ],
});
