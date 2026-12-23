// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Mutation testing of the browser safety, session and consent modules

const config = {
  // Modules whose silent failure would raise a dose, reuse a session or ignore a refusal.
  mutate: ["src/lib/safety-actuator.ts", "src/lib/session-transition.ts", "src/lib/privacy-choice.ts"],
  testRunner: "vitest",
  plugins: ["@stryker-mutator/vitest-runner"],
  vitest: { configFile: "config/test/vitest.mutation.config.ts" },
  coverageAnalysis: "perTest",
  ignorePatterns: ["/.next", "/out", "/output", "/docs", "/public", "/changelog.d"],
  tempDirName: "output/mutation/sandbox",
  reporters: ["clear-text", "json"],
  jsonReporter: { fileName: "output/mutation/mutation.json" },
  allowConsoleColors: false,
};

export default config;
