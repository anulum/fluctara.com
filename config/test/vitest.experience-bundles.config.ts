// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Dedicated portable experience source qualification
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";
import { playwright } from "@vitest/browser-playwright";
import { cymaticsBrowserCommands } from "../../tests/cymatics-browser-runtime";
import { experienceBrowserCommands } from "../../tests/experience-bundle-browser-commands";
import config from "./vitest.config";
const resolve = { alias: { "@": fileURLToPath(new URL("../../src", import.meta.url)) } };
const oxc = config.oxc;
export default defineConfig({
  resolve, oxc,
  test: {
    maxWorkers: 1, fileParallelism: false, attachmentsDir: "output/playwright/experience-bundles-attachments",
    projects: [
      { test: { name: "experience-contract", environment: "node", include: ["tests/experience-bundle-*.test.{ts,tsx}"], exclude: ["**/*.browser.test.{ts,tsx}"] } },
      { extends: false, resolve, oxc, define: { "process.env.NEXT_PUBLIC_API_BASE": JSON.stringify("") },
        test: { name: "experience-file-browser", include: ["tests/experience-bundle-archive.browser.test.ts", "tests/experience-bundle-identity.browser.test.ts"], fileParallelism: false,
          browser: { enabled: true, headless: true, provider: playwright({ launchOptions: { channel: "chromium" }, actionTimeout: 5000 }), instances: [{ browser: "chromium" }] },
        },
      },
      { extends: false, resolve, oxc, define: { "process.env.NEXT_PUBLIC_API_BASE": JSON.stringify("") },
        optimizeDeps: { include: ["react", "react-dom", "react/jsx-runtime", "react/jsx-dev-runtime", "@testing-library/react", "next/link"] },
        server: { proxy: { "/api/": "http://127.0.0.1:8817" } },
        test: { name: "experience-http-browser", include: ["tests/experience-bundle-client.browser.test.ts", "tests/experience-bundle-workspace.browser.test.tsx", "tests/experience-bundle-export.browser.test.tsx"],
          globalSetup: ["./tests/experience-bundle-browser-runtime.ts"], setupFiles: ["./vitest.setup.ts"], fileParallelism: false, testTimeout: 20000,
          // Assertions here wait on real HTTP round trips to the test backend through the proxy; give them
          // the same budget as actions (actionTimeout), not the 1 s default meant for DOM-only state.
          expect: { poll: { timeout: 5000 } },
          browser: { enabled: true, headless: true, provider: playwright({ launchOptions: { channel: "chromium" }, actionTimeout: 5000 }), instances: [{ browser: "chromium" }], commands: { ...cymaticsBrowserCommands, ...experienceBrowserCommands } },
        },
      },
      { extends: false, resolve, oxc, define: { "process.env.NEXT_PUBLIC_API_BASE": JSON.stringify("") },
        optimizeDeps: { include: ["react", "react-dom", "react/jsx-runtime", "react/jsx-dev-runtime", "@testing-library/react", "next/link"] },
        server: { proxy: { "/api/": "http://127.0.0.1:8818" } },
        test: { name: "experience-disabled-http-browser", include: ["tests/experience-bundle-export-disabled.browser.test.tsx"],
          globalSetup: ["./tests/experience-bundle-browser-runtime.ts"], setupFiles: ["./vitest.setup.ts"], fileParallelism: false, testTimeout: 20000,
          // Assertions here wait on real HTTP round trips to the test backend through the proxy; give them
          // the same budget as actions (actionTimeout), not the 1 s default meant for DOM-only state.
          expect: { poll: { timeout: 5000 } },
          browser: { enabled: true, headless: true, provider: playwright({ launchOptions: { channel: "chromium" }, actionTimeout: 5000 }), instances: [{ browser: "chromium" }], commands: { ...cymaticsBrowserCommands, ...experienceBrowserCommands } },
        },
      },
    ],
    coverage: {
      provider: "istanbul", include: ["src/lib/experience-bundle-*.ts", "src/components/studio/ExperienceBundle*.tsx", "src/app/studio/experience/page.tsx"],
      reporter: ["text", "json", "json-summary"], reportsDirectory: "output/coverage/experience-bundles",
      thresholds: { statements: 100, branches: 100, functions: 100, lines: 100 },
    },
  },
});
