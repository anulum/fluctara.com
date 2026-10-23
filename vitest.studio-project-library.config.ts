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
import { cymaticsBrowserCommands } from "./tests/cymatics-browser-runtime";

/** Clear only the actual disposable context cookies before checking sign-in refusal. */
async function clearProjectCookies({ context }: BrowserCommandContext): Promise<void> {
  await context.clearCookies();
}

/** Fail a project request or deliver unchanged real HTML, without fabricating a successful payload. */
async function projectTransport({ page }: BrowserCommandContext, mode: "pass" | "abort" | "html"): Promise<void> {
  const pattern = /\/api\/v1\/studio\/projects(?:[/?]|$)/;
  await page.unroute(pattern);
  if (mode === "abort") await page.route(pattern, route => route.abort("failed"));
  if (mode === "html") await page.route(pattern, async route => {
    const response = await route.fetch({ url: "http://127.0.0.1:8817/docs", method: "GET", postData: Buffer.alloc(0) });
    await route.fulfill({ response });
  });
}
const resolve = { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } };
const esbuild = { jsx: "automatic" as const, jsxImportSource: "react" };
export default defineConfig({
  resolve, esbuild,
  test: {
    maxWorkers: 1, fileParallelism: false,
    projects: [
      { test: { name: "project-library-dom", environment: "jsdom", globals: true, setupFiles: ["./vitest.setup.ts"], include: ["src/components/studio/StudioProjectLibrary.test.tsx", "src/lib/studio-projects.test.ts", "src/lib/workspace-reference.test.ts"] } },
      { extends: false, resolve, esbuild, define: { "process.env.NEXT_PUBLIC_API_BASE": JSON.stringify("") },
        optimizeDeps: { include: ["react", "react-dom", "react/jsx-runtime", "react/jsx-dev-runtime", "@testing-library/react", "next/link"] },
        server: { proxy: { "/api/": "http://127.0.0.1:8817" } },
        test: { name: "project-library-http", include: ["tests/studio-project-library.browser.test.tsx"], globalSetup: ["./tests/studio-export-browser-runtime.ts"], setupFiles: ["./vitest.setup.ts"], testTimeout: 15000, fileParallelism: false,
          browser: { enabled: true, headless: true, provider: playwright({ launchOptions: { channel: "chromium" }, actionTimeout: 5000 }), instances: [{ browser: "chromium" }], commands: { ...cymaticsBrowserCommands, clearProjectCookies, projectTransport } },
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
