// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Shared actual signal browser project definition
import type { ViteUserConfig } from "vitest/config";
import { signalVisualBrowserProvider } from "./signal-visual-browser-provider";
import { signalVisualBrowserCommands } from "./signal-visual-browser-commands";
import { cymaticsBrowserCommands } from "./cymatics-browser-runtime";
import { HANGING_STEP_MS, HANGING_TEST_MS } from "../config/test/limits";

/** Qualify native visibility, audio and canvas under both aggregate and dedicated gates. */
export function signalBrowserProject(config: Pick<ViteUserConfig, "resolve" | "oxc">) {
  return { extends: false as const, resolve: config.resolve, oxc: config.oxc,
    define: { "process.env.NEXT_PUBLIC_API_BASE": JSON.stringify("") },
    test: { name: "actual-signal-browser", include: ["tests/signal-visual*.browser.test.{ts,tsx}"],
      sequence: { groupOrder: 3 },
      exclude: ["tests/signal-visual-player.browser.test.tsx"],
      setupFiles: ["./vitest.setup.ts"], testTimeout: HANGING_TEST_MS, hookTimeout: HANGING_TEST_MS, expect: { poll: { timeout: HANGING_STEP_MS } }, fileParallelism: false,
      browser: { enabled: true, headless: false, provider: signalVisualBrowserProvider(),
        instances: [{ browser: "chromium" as const }], commands: signalVisualBrowserCommands },
    },
  };
}

/** Exercise shared components against one real disposable authenticated backend. */
export function signalPlayerProject(config: Pick<ViteUserConfig, "resolve" | "oxc">) {
  return { extends: false as const, resolve: config.resolve, oxc: config.oxc,
    define: { "process.env.NEXT_PUBLIC_API_BASE": JSON.stringify("") },
    server: { proxy: { "/api/": "http://127.0.0.1:8827" } },
    test: { name: "actual-signal-players", include: ["tests/signal-visual-player.browser.test.tsx"],
      // Keep the finite backend alive by running before the lengthy jsdom group.
      sequence: { groupOrder: 1 },
      globalSetup: ["./tests/signal-visual-player-runtime.ts"], setupFiles: ["./vitest.setup.ts"],
      testTimeout: HANGING_TEST_MS, hookTimeout: HANGING_TEST_MS, expect: { poll: { timeout: HANGING_STEP_MS } }, fileParallelism: false,
      browser: { enabled: true, headless: false, provider: signalVisualBrowserProvider(),
        instances: [{ browser: "chromium" as const }], commands: { ...signalVisualBrowserCommands, ...cymaticsBrowserCommands } },
    },
  };
}
