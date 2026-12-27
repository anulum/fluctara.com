// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Complete changed native owner and Studio coverage gate
import { defineConfig } from "vitest/config";
import config from "./vitest.config";
import { signalRoutingProject } from "../../tests/signal-routing-browser-project";
import { signalBrowserProject } from "../../tests/signal-visual-browser-project";
import { HANGING_STEP_MS, HANGING_TEST_MS } from "./limits";

const routing = signalRoutingProject(config);
routing.test.include.push("tests/studio-timeline.browser.test.ts");

/** Combine real native/UI journeys with existing fault and lifecycle qualification. */
export default defineConfig({
  resolve: config.resolve, oxc: config.oxc,
  test: {
    fileParallelism: false, maxWorkers: 1,
    projects: [routing, signalBrowserProject(config), {
      extends: false, resolve: config.resolve, oxc: config.oxc,
      test: { name: "routing-owner-faults", environment: "jsdom", globals: true,
        setupFiles: ["./vitest.setup.ts"], testTimeout: HANGING_TEST_MS, hookTimeout: HANGING_TEST_MS, expect: { poll: { timeout: HANGING_STEP_MS } },
        include: ["src/lib/session-player*.test.ts", "src/lib/{tonal-stream,noise-stream,studio-automation,studio-timeline,studio-projects}.test.ts", "src/components/studio/*.test.tsx"],
      },
    }],
    coverage: {
      provider: "v8",
      include: ["src/lib/{session-player,session-output,tonal-stream,noise-stream,studio-automation,signal-graph}.ts", "src/lib/visuals/signal-observer.ts", "src/components/studio/{TimelineEditor,TimelinePreview}.tsx"],
      reporter: ["text", "text-summary", "json", "json-summary"],
      reportsDirectory: "output/coverage/signal-routing-shared",
      thresholds: { statements: 100, branches: 100, functions: 100, lines: 100 },
    },
  },
});
