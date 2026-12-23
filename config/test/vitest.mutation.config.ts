// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Unit test configuration of the mutation run
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";
import stryker from "../../stryker.config.mjs";

// Only the tests that sit beside the mutated modules run, so a mutant counts as caught
// when the module's own tests catch it.
export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("../../src", import.meta.url)) } },
  oxc: { jsx: { runtime: "automatic", importSource: "react" } },
  test: {
    environment: "jsdom",
    globals: true,
    setupFiles: ["./vitest.setup.ts"],
    include: stryker.mutate.map((module) => module.replace(/\.ts$/, ".{test,property.test}.ts")),
  },
});
