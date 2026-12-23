// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Combined DOM and actual browser cymatics source coverage
import { defineConfig } from "vitest/config";
import config from "./vitest.config";

export default defineConfig({
  ...config,
  test: {
    ...config.test,
    include: [
      "src/{lib/cymatics,components/cymatics}/**/*.test.{ts,tsx}",
      "src/app/cymatics/page.test.tsx",
      "src/lib/neuron-model-{api,contracts,messages}.test.ts",
    ],
    maxWorkers: 2,
    coverage: {
      ...config.test?.coverage,
      include: ["src/{lib/cymatics/*.ts,components/cymatics/*.tsx,app/cymatics/page.tsx}"],
      reporter: ["text", "text-summary", "json", "json-summary"],
      reportsDirectory: "output/coverage/cymatics",
      thresholds: { statements: 100, branches: 100, functions: 100, lines: 100 },
    },
  },
});
