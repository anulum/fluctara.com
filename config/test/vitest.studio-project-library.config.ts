// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Project library caller-text and actual HTTP qualification
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";
import { playwright } from "@vitest/browser-playwright";
import type { BrowserCommandContext } from "vitest/node";
import { cymaticsBrowserCommands } from "../../tests/cymatics-browser-runtime";
import { applyProjectTransport } from "../../tests/project-library-transport";
import config from "./vitest.config";
import { HANGING_STEP_MS, HANGING_TEST_MS } from "./limits";

/** Clear only the actual disposable context cookies before checking sign-in refusal. */
async function clearProjectCookies({ context }: BrowserCommandContext): Promise<void> {
  await context.clearCookies();
}

/** Fail a project request or deliver unchanged real HTML, without fabricating a successful payload. */
async function projectTransport({ page }: BrowserCommandContext, mode: "pass" | "abort" | "html"): Promise<void> {
  await applyProjectTransport(page, mode);
}
const resolve = { alias: { "@": fileURLToPath(new URL("../../src", import.meta.url)) } };
const oxc = config.oxc;
export default defineConfig({
  resolve, oxc,
  test: {
    maxWorkers: 1, fileParallelism: false,
    projects: [
      { test: { name: "project-library-dom", environment: "jsdom", globals: true, setupFiles: ["./vitest.setup.ts"], include: ["src/components/studio/StudioProjectLibrary.test.tsx", "src/lib/studio-projects.test.ts", "src/lib/workspace-reference.test.ts", "tests/project-library-transport.test.ts"] } },
      { extends: false, resolve, oxc, define: { "process.env.NEXT_PUBLIC_API_BASE": JSON.stringify("") },
        optimizeDeps: { include: ["react", "react-dom", "react/jsx-runtime", "react/jsx-dev-runtime", "@testing-library/react", "next/link"] },
        server: { proxy: { "/api/": "http://127.0.0.1:8817" } },
        test: { name: "project-library-http", include: ["tests/studio-project-library.browser.test.tsx"], globalSetup: ["./tests/studio-export-browser-runtime.ts"], setupFiles: ["./vitest.setup.ts"], testTimeout: HANGING_TEST_MS, hookTimeout: HANGING_TEST_MS, expect: { poll: { timeout: HANGING_STEP_MS } }, fileParallelism: false,
          browser: { enabled: true, headless: true, provider: playwright({ launchOptions: { channel: "chromium" }, actionTimeout: HANGING_STEP_MS }), instances: [{ browser: "chromium" }], commands: { ...cymaticsBrowserCommands, clearProjectCookies, projectTransport } },
        },
      },
    ],
    coverage: { provider: "v8", include: ["src/components/studio/StudioProjectLibrary.tsx", "src/lib/studio-projects.ts", "src/lib/workspace-reference.ts"], reporter: ["text", "json", "json-summary"], reportsDirectory: "output/coverage/studio-project-library", thresholds: { statements: 100, branches: 100, functions: 100, lines: 100 } },
  },
});
declare module "vitest/browser" {
  interface BrowserCommands {
    /** Remove this disposable browser's real authentication cookies. */
    clearProjectCookies(): Promise<void>;
    /** Control only negative project transport paths in this owned context. */
    projectTransport(mode: "pass" | "abort" | "html"): Promise<void>;
  }
}
