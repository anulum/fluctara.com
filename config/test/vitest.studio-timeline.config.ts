// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Studio DOM and actual PCM source coverage
import { defineConfig } from "vitest/config";
import { playwright } from "@vitest/browser-playwright";
import config from "./vitest.config";
import { signalPlayerProject } from "../../tests/signal-visual-browser-project";
import { signalRoutingProject } from "../../tests/signal-routing-browser-project";
import { HANGING_STEP_MS, HANGING_TEST_MS } from "./limits";

export default defineConfig({
  ...config,
  test: {
    ...config.test,
    include: ["src/lib/studio-{timeline,automation,projects}.test.ts", "src/components/studio/*.test.tsx", "tests/studio-timeline.browser.test.ts"],
    projects: [
      signalPlayerProject(config),
      signalRoutingProject(config),
      { test: { name: "studio-jsdom", include: ["src/lib/studio-{timeline,automation,projects}.test.ts", "src/components/studio/*.test.tsx"], exclude: ["**/*.browser.test.{ts,tsx}"] } },
      {
        extends: false, resolve: config.resolve, oxc: config.oxc,
        define: { "process.env.NEXT_PUBLIC_API_BASE": JSON.stringify("") },
        test: {
          name: "studio-pcm", include: ["tests/studio-timeline.browser.test.ts"],
          setupFiles: ["./vitest.setup.ts"], testTimeout: HANGING_TEST_MS, hookTimeout: HANGING_TEST_MS, expect: { poll: { timeout: HANGING_STEP_MS } }, fileParallelism: false,
          browser: { enabled: true, headless: true,
            provider: playwright({ launchOptions: { channel: "chromium" }, actionTimeout: HANGING_STEP_MS }),
            instances: [{ browser: "chromium" }],
          },
        },
      },
    ],
    maxWorkers: 2,
    coverage: {
      ...config.test?.coverage,
      include: ["src/lib/studio-{timeline,automation,projects}.ts", "src/components/studio/Timeline*.tsx", "src/components/studio/StudioProjectLibrary.tsx", "src/components/studio/useStudioProject.ts"],
      reporter: ["text", "text-summary", "json", "json-summary"], reportsDirectory: "output/coverage/studio-timeline",
      thresholds: { statements: 100, branches: 100, functions: 100, lines: 100 },
    },
  },
});
