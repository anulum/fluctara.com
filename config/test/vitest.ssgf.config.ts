// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — DOM and native browser geometry qualification
import { defineConfig } from "vitest/config";
import config from "./vitest.config";
import { ssgfBrowserCommands, ssgfBrowserProvider } from "../../tests/ssgf-browser-runtime";
import { HANGING_STEP_MS, HANGING_TEST_MS } from "./limits";

export default defineConfig({
  ...config,
  test: {
    ...config.test,
    maxWorkers: 1,
    projects: [
      { test: { name: "jsdom", include: ["src/{lib/ssgf,components/ssgf}/**/*.test.{ts,tsx}", "src/app/ssgf/page.test.tsx", "src/lib/{features,i18n}.test.ts", "src/lib/i18n.node.test.ts", "src/components/AppHeader.ssgf.test.tsx"],
        exclude: ["**/*.browser.test.{ts,tsx}"] } },
      {
        extends: false,
        define: { "process.env.NEXT_PUBLIC_API_BASE": JSON.stringify("") },
        resolve: config.resolve,
        oxc: config.oxc,
        server: { proxy: { "/api/": "http://127.0.0.1:8817", "/ws/ssgf": { target: "ws://127.0.0.1:8817", ws: true } } },
        test: {
          name: "ssgf-browser",
          // Vitest 5.1 moved defaultBrowserPort from 63315 to 23315; keep 63315 so
          // the browser page origin matches the pinned backend's WebSocket CORS list.
          api: { port: 63315, strictPort: true },
          include: ["src/components/ssgf/Workspace.browser.test.tsx", "src/lib/ssgf/stream.browser.test.ts"],
          globalSetup: ["./tests/ssgf-browser-runtime.ts"], setupFiles: ["./vitest.setup.ts"],
          testTimeout: HANGING_TEST_MS, hookTimeout: HANGING_TEST_MS, expect: { poll: { timeout: HANGING_STEP_MS } }, fileParallelism: false,
          browser: { enabled: true, headless: true, provider: ssgfBrowserProvider(),
            instances: [{ browser: "chromium" }], commands: ssgfBrowserCommands },
        },
      },
    ],
    coverage: {
      ...config.test?.coverage,
      provider: "istanbul",
      reportOnFailure: true,
      include: ["src/{lib/ssgf/*.ts,components/ssgf/*.tsx,app/ssgf/page.tsx,lib/features.ts,lib/i18n.ts,components/AppHeader.tsx}"],
      reporter: ["text", "text-summary", "json", "json-summary"], reportsDirectory: "coverage/ssgf",
      thresholds: { statements: 100, branches: 100, functions: 100, lines: 100 },
    },
  },
});
