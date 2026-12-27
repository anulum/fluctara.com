// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Dedicated Studio audio export source coverage
import { defineConfig } from "vitest/config";
import config from "./vitest.config";
import { playwright } from "@vitest/browser-playwright";
import { cymaticsBrowserCommands } from "../../tests/cymatics-browser-runtime";
import { studioExportBrowserCommands } from "../../tests/studio-export-browser-commands";
import { HANGING_STEP_MS, HANGING_TEST_MS } from "./limits";

export default defineConfig({
  resolve: config.resolve, oxc: config.oxc,
  test: {
    environment: "jsdom", setupFiles: ["./vitest.setup.ts"],
    include: ["tests/studio-export*.test.{ts,tsx}"], maxWorkers: 1,
    projects: [
      { test: { name: "studio-export-contract", environment: "jsdom",
        setupFiles: ["./vitest.setup.ts"], include: ["tests/studio-export*.test.{ts,tsx}", "src/lib/studio-automation.test.ts"],
        exclude: ["**/*.browser.test.{ts,tsx}"] } },
      { extends: false, resolve: config.resolve, oxc: config.oxc,
        define: { "process.env.NEXT_PUBLIC_API_BASE": JSON.stringify("") },
        server: { proxy: { "/api/": "http://127.0.0.1:8817" } },
        test: { name: "studio-export-browser", include: ["tests/studio-export*.browser.test.{ts,tsx}"],
          globalSetup: ["./tests/studio-export-browser-runtime.ts"], setupFiles: ["./vitest.setup.ts"],
          fileParallelism: false, testTimeout: HANGING_TEST_MS, hookTimeout: HANGING_TEST_MS, expect: { poll: { timeout: HANGING_STEP_MS } },
          browser: { enabled: true, headless: true,
            provider: playwright({ launchOptions: { channel: "chromium" }, actionTimeout: HANGING_STEP_MS }),
            instances: [{ browser: "chromium" }], commands: { ...cymaticsBrowserCommands, ...studioExportBrowserCommands } },
        },
      },
    ],
    coverage: {
      provider: "v8", include: ["src/lib/studio-export*.ts", "src/lib/studio-automation.ts", "src/components/studio/StudioExport{Panel,History,VideoControls,VideoPreview}.tsx"],
      reporter: ["text", "text-summary", "json", "json-summary"],
      reportsDirectory: "output/coverage/studio-exports",
      thresholds: { statements: 100, branches: 100, functions: 100, lines: 100 },
    },
  },
});
