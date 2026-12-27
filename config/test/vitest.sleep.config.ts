// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Reported journal

import { defineConfig } from "vitest/config";
import config from "./vitest.config";
import { ssgfBrowserCommands, ssgfBrowserProvider } from "../../tests/ssgf-browser-runtime";
import { HANGING_STEP_MS, HANGING_TEST_MS } from "./limits";

/** Actual HTTP, account controls and native Blob/download coverage for every journal owner. */
export default defineConfig({
  ...config,
  test: {
    ...config.test, maxWorkers: 1,
    projects: [
      { test: { name: "sleep-journal", include: ["src/{lib/sleep,components/sleep}/**/*.test.{ts,tsx}", "src/app/sleep/page.test.tsx", "src/lib/features.test.ts", "src/lib/i18n.test.ts", "src/lib/i18n.node.test.ts", "src/components/AppHeader.ssgf.test.tsx"],
        exclude: ["**/*.browser.test.{ts,tsx}"] } },
      { extends: false, define: { "process.env.NEXT_PUBLIC_API_BASE": JSON.stringify("") }, resolve: config.resolve, oxc: config.oxc,
        server: { proxy: { "/api/": "http://127.0.0.1:8817" } },
        test: { name: "sleep-browser", include: ["src/components/sleep/Workspace.browser.test.tsx"],
          globalSetup: ["./tests/cymatics-browser-runtime.ts"], setupFiles: ["./vitest.setup.ts"],
          testTimeout: HANGING_TEST_MS, hookTimeout: HANGING_TEST_MS, expect: { poll: { timeout: HANGING_STEP_MS } }, fileParallelism: false,
          browser: { enabled: true, headless: true, provider: ssgfBrowserProvider(), instances: [{ browser: "chromium" }], commands: ssgfBrowserCommands } } },
    ],
    coverage: { ...config.test?.coverage, provider: "istanbul", reportOnFailure: true,
      include: ["src/{lib/sleep/*.ts,components/sleep/*.{ts,tsx},app/sleep/page.tsx,components/AppHeader.tsx,lib/features.ts,lib/i18n.ts}"],
      reporter: ["text", "text-summary", "json", "json-summary"], reportsDirectory: "coverage/sleep",
      thresholds: { statements: 100, branches: 100, functions: 100, lines: 100 } },
  },
});
