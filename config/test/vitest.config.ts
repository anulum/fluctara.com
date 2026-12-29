// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Vitest configuration
import { fileURLToPath } from "node:url";
import { playwright } from "@vitest/browser-playwright";
import { configDefaults, defineConfig } from "vitest/config";
import { writeModuleIntegrity } from "../../scripts/write-module-integrity.mjs";
import { arsisBrowserCommands } from "../../tests/arsis-browser-runtime";
import { ssgfBrowserCommands, ssgfBrowserProvider } from "../../tests/ssgf-browser-runtime";
import { signalBrowserProject, signalPlayerProject } from "../../tests/signal-visual-browser-project";
import { signalRoutingProject } from "../../tests/signal-routing-browser-project";
import { HANGING_STEP_MS, HANGING_TEST_MS } from "./limits";

// The browser projects serve public/ through Vite and never run Next's predev hook.
writeModuleIntegrity(fileURLToPath(new URL("../../public", import.meta.url)), { dev: true });

// Shared Oxc React automatic JSX transform configuration for Vite 8 test projects.
const reactOxc = {
  jsx: {
    runtime: "automatic",
    importSource: "react",
  },
} as const;

export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL("../../src", import.meta.url)) },
  },
  oxc: reactOxc,
  test: {
    environment: "jsdom",
    exclude: [...configDefaults.exclude, "tests/e2e/**", "tests/deploy-source-guard.test.mjs", "tests/licence-delivery-guard.test.mjs", "tests/osv-acceptances.test.mjs", "tests/spelling-gate.test.mjs", "tests/config-lint-gate.test.mjs", "tests/devcontainer-ci-job.test.mjs", "tests/repository-metadata.test.mjs"],
    globals: true,
    setupFiles: ["./vitest.setup.ts"],
    testTimeout: HANGING_TEST_MS, hookTimeout: HANGING_TEST_MS, expect: { poll: { timeout: HANGING_STEP_MS } },
    // Real backend fixtures share the host; bound fanout without relaxing any test budget.
    maxWorkers: 1,
    attachmentsDir: "output/playwright/cymatics-source-attachments",
    projects: [
      {
        test: {
          name: "jsdom",
          // Random test order in every file; a failure prints the seed that repeats it
          // (vitest run --sequence.seed=<seed>). The runner exempts files that start a backend.
          runner: "./tests/backend-order-runner.ts",
          sequence: { groupOrder: 2, shuffle: { tests: true } },
          exclude: ["**/*.browser.test.{ts,tsx}"],
          setupFiles: ["./vitest.setup.ts", "./tests/fail-on-console.ts"],
        },
      },
      {
        extends: false,
        define: { "process.env.NEXT_PUBLIC_API_BASE": JSON.stringify("") },
        resolve: { alias: { "@": fileURLToPath(new URL("../../src", import.meta.url)) } },
        oxc: reactOxc,
        server: { proxy: { "/api/": "http://127.0.0.1:8817", "/ws/lazarus": { target: "ws://127.0.0.1:8817", ws: true }, "/ws/vibrana": { target: "ws://127.0.0.1:8817", ws: true }, "/ws/ssgf": { target: "ws://127.0.0.1:8817", ws: true }, "/ws/cymatics": { target: "ws://127.0.0.1:8817", ws: true } } },
        test: {
          name: "cymatics-browser",
          // Vitest 5.1 moved defaultBrowserPort from 63315 to 23315; keep 63315 so
          // the browser page origin matches the pinned backend's WebSocket CORS list.
          api: { port: 63315, strictPort: true },
          sequence: { groupOrder: 1 },
          include: ["src/components/sacred-geometry/**/*.browser.test.{ts,tsx}", "src/{lib/cymatics,components/cymatics}/**/*.browser.test.{ts,tsx}", "src/components/AudioPlayer.browser.test.tsx", "src/{lib/arsis,components/arsis,app/arsis}/**/*.browser.test.{ts,tsx}", "src/{lib/ssgf,components/ssgf}/**/*.browser.test.{ts,tsx}", "src/lib/auth.browser.test.ts", "tests/studio-timeline.browser.test.ts"],
          globalSetup: ["./tests/cymatics-browser-runtime.ts"],
          setupFiles: ["./vitest.setup.ts"],
          testTimeout: HANGING_TEST_MS, hookTimeout: HANGING_TEST_MS, expect: { poll: { timeout: HANGING_STEP_MS } },
          fileParallelism: false,
          browser: {
            enabled: true,
            headless: true,
            provider: ssgfBrowserProvider(),
            instances: [{ browser: "chromium" }],
            commands: { ...arsisBrowserCommands, ...ssgfBrowserCommands },
          },
        },
      },
      {
        extends: false,
        resolve: { alias: { "@": fileURLToPath(new URL("../../src", import.meta.url)) } },
        oxc: reactOxc,
        define: { "process.env.NEXT_PUBLIC_API_BASE": JSON.stringify("") },
        test: {
          name: "sensory-browser",
          include: [
            "src/components/devices/SensoryVolume{,.offline}.browser.test.tsx",
            "src/components/devices/SensoryPathway.browser.test.tsx",
            "src/lib/outputCapability.browser.test.ts",
            "src/lib/offline-copy.browser.test.ts",
            "src/lib/midi-audio-target.browser.test.ts",
            "src/components/ConsumerOutputPanel.browser.test.tsx",
          ],
          sequence: { groupOrder: 4 },
          setupFiles: ["./vitest.setup.ts"],
          testTimeout: HANGING_TEST_MS, hookTimeout: HANGING_TEST_MS, expect: { poll: { timeout: HANGING_STEP_MS } },
          browser: {
            enabled: true,
            headless: true,
            provider: playwright({ launchOptions: { channel: "chromium" } }),
            instances: [{ browser: "chromium" }],
          },
        },
      },
      signalPlayerProject({
        resolve: { alias: { "@": fileURLToPath(new URL("../../src", import.meta.url)) } },
        oxc: reactOxc,
      }),
      signalBrowserProject({
        resolve: { alias: { "@": fileURLToPath(new URL("../../src", import.meta.url)) } },
        oxc: reactOxc,
      }),
      signalRoutingProject({
        resolve: { alias: { "@": fileURLToPath(new URL("../../src", import.meta.url)) } },
        oxc: reactOxc,
      }),
    ],
    coverage: {
      provider: "v8",
      // The json-summary feeds the list of files below 100 % (scripts/non-compliant-files.mjs);
      // CI publishes the lcov report.
      reporter: ["text", "text-summary", "json-summary", "lcovonly"],
      reportsDirectory: "output/coverage/main",
      include: ["src/**/*.{ts,tsx}"],
      // The root layout loads its fonts through next/font, which only the Next compiler provides, so no
      // unit suite can import it. The browser tests of the built pages run it.
      exclude: ["src/**/*.test.{ts,tsx}", "src/app/layout.tsx"],
      // scripts/coverage-ratchet.mjs uses the exact counts from green main CI.
      // Round each percentage down to two decimals and only raise toward 100 %.
      thresholds: {
        statements: 96.40,
        branches: 94.93,
        functions: 96.97,
        lines: 97.49,
      },
    },
  },
});
