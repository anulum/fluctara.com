// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Combined actual HTTP and native-browser editorial coverage
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";
import { playwright } from "@vitest/browser-playwright";
import config from "./vitest.config";
import { arsisBrowserCommands } from "../../tests/arsis-browser-runtime";
import { HANGING_STEP_MS, HANGING_TEST_MS } from "./limits";

export default defineConfig({
  ...config,
  test: {
    ...config.test,
    maxWorkers: 1,
    projects: [
      { test: { name: "jsdom", include: ["src/{lib/arsis,components/arsis}/**/*.test.{ts,tsx}", "src/app/arsis/page.test.tsx", "src/lib/features.test.ts"], exclude: ["**/*.browser.test.{ts,tsx}"] } },
      {
        extends: false,
        define: { "process.env.NEXT_PUBLIC_API_BASE": JSON.stringify("") },
        resolve: { alias: { "@": fileURLToPath(new URL("../../src", import.meta.url)) } },
        oxc: config.oxc,
        server: { proxy: { "/api/": "http://127.0.0.1:8817" } },
        test: {
          name: "arsis-browser", include: ["src/{lib/arsis,components/arsis,app/arsis}/**/*.browser.test.{ts,tsx}"],
          globalSetup: ["./tests/cymatics-browser-runtime.ts"], setupFiles: ["./vitest.setup.ts"],
          testTimeout: HANGING_TEST_MS, hookTimeout: HANGING_TEST_MS, expect: { poll: { timeout: HANGING_STEP_MS } }, fileParallelism: false,
          browser: { enabled: true, headless: true,
            provider: playwright({ launchOptions: { channel: "chromium" }, actionTimeout: HANGING_STEP_MS }),
            instances: [{ browser: "chromium" }], commands: arsisBrowserCommands },
        },
      },
    ],
    coverage: {
      ...config.test?.coverage,
      include: ["src/{lib/arsis/*.ts,components/arsis/*.tsx,app/arsis/page.tsx}"],
      reporter: ["text", "text-summary", "json", "json-summary"], reportsDirectory: "output/coverage/arsis",
      thresholds: { statements: 100, branches: 100, functions: 100, lines: 100 },
    },
  },
});
