// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Real stereo observation and optional visual runtime qualification
import { defineConfig } from "vitest/config";
import config from "./vitest.config";
import { signalBrowserProject, signalPlayerProject } from "./tests/signal-visual-browser-project";

/** Qualify native browser audio and canvas with the unchanged complete coverage gate. */
export default defineConfig({
  resolve: config.resolve, esbuild: config.esbuild,
  test: {
    setupFiles: ["./vitest.setup.ts"],
    projects: [
      { extends: false, resolve: config.resolve, esbuild: config.esbuild, test: { name: "visual-gallery", environment: "jsdom", setupFiles: ["./vitest.setup.ts"],
        sequence: { groupOrder: 2 },
        include: ["src/components/visuals/VisualGallery.test.tsx"] } },
      signalBrowserProject(config),
      signalPlayerProject(config),
    ],
    fileParallelism: false, maxWorkers: 1, testTimeout: 15000,
    coverage: { provider: "v8", include: ["src/lib/visuals/*.ts", "src/components/visuals/*.tsx"],
      exclude: config.test?.coverage?.exclude,
      reporter: ["text", "text-summary", "json", "json-summary"],
      reportsDirectory: "output/coverage/signal-visuals",
      thresholds: { statements: 100, branches: 100, functions: 100, lines: 100 },
    },
  },
});
