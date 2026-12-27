// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Shared native routing qualification project
import type { ViteUserConfig } from "vitest/config";
import { playwright } from "@vitest/browser-playwright";
import { cymaticsBrowserCommands } from "./cymatics-browser-runtime";
import { routingBrowserCommands } from "./signal-routing-browser-commands";
import { HANGING_STEP_MS, HANGING_TEST_MS } from "../config/test/limits";

/** Exercise identical native sources under the aggregate and dedicated coverage gates. */
export function signalRoutingProject(config: Pick<ViteUserConfig, "resolve" | "oxc">) {
  return { extends: false as const, resolve: config.resolve, oxc: config.oxc,
    optimizeDeps: { include: ["react-dom"] },
    define: { "process.env.NEXT_PUBLIC_API_BASE": JSON.stringify("") },
    server: { proxy: { "/api/": "http://127.0.0.1:8837" } },
    // Vitest 5 defers isolated single-worker group 0 until after explicit groups.
    test: { name: "signal-routing-native", sequence: { groupOrder: 1 },
      include: ["tests/signal-routing*.browser.test.{ts,tsx}"],
      setupFiles: ["./vitest.setup.ts"], globalSetup: ["./tests/signal-routing-browser-runtime.ts"],
      testTimeout: HANGING_TEST_MS, hookTimeout: HANGING_TEST_MS, expect: { poll: { timeout: HANGING_STEP_MS } }, fileParallelism: false,
      browser: { enabled: true, headless: false,
        provider: playwright({ launchOptions: { channel: "chrome", chromiumSandbox: true, args: ["--mute-audio"] }, actionTimeout: HANGING_STEP_MS }),
        instances: [{ browser: "chromium" as const }], commands: { ...cymaticsBrowserCommands, ...routingBrowserCommands } },
    },
  };
}
