// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Native Studio signal routing qualification
import { defineConfig } from "vitest/config";
import config from "./vitest.config";
import { signalRoutingProject } from "./tests/signal-routing-browser-project";

/** Exercise the real native audio graph with the complete new-owner coverage gate. */
export default defineConfig({
  resolve: config.resolve,
  esbuild: config.esbuild,
  test: {
    fileParallelism: false,
    maxWorkers: 1,
    testTimeout: 15_000,
    projects: [signalRoutingProject(config)],
    coverage: {
      provider: "v8",
      include: ["src/lib/signal-graph.ts", "src/lib/inspection/{signal,timeline}.ts", "src/components/inspection/Signal*.tsx", "src/components/inspection/{ParameterMap,StructureMap}.tsx", "src/components/studio/TimelineRouteControls.tsx"],
      reporter: ["text", "text-summary", "json", "json-summary"],
      reportsDirectory: "output/coverage/signal-routing",
      thresholds: { statements: 100, branches: 100, functions: 100, lines: 100 },
    },
  },
});
