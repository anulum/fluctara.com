// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — ESLint configuration
import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";
import { announcedErrors } from "./scripts/eslint-announced-errors.mjs";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    files: ["**/*.{js,mjs,cjs,jsx,ts,mts,cts,tsx}"],
    ignores: ["src/lib/abort-signals.ts"],
    rules: {
      "no-restricted-properties": [
        "error",
        { object: "AbortSignal", property: "any", message: "Use src/lib/abort-signals.ts for browser compatibility." },
      ],
      "no-restricted-syntax": [
        "error",
        {
          selector: 'MemberExpression:matches([object.property.name="AbortSignal"], [object.property.value="AbortSignal"]):matches([property.name="any"], [property.value="any"])',
          message: "Use src/lib/abort-signals.ts for browser compatibility.",
        },
        {
          selector: 'ExpressionStatement > CallExpression[callee.object.name="fc"][callee.property.name=/^(assert|check)$/]',
          message: "Return or await the property: its result is a promise, and the test would pass without it.",
        },
      ],
    },
  },
  {
    files: ["src/**/*.tsx"],
    ignores: ["src/**/*.test.tsx"],
    plugins: { fluctara: { rules: { "announced-errors": announcedErrors } } },
    rules: { "fluctara/announced-errors": "error" },
  },
  // Import layers: app may use components and lib, components may use lib, and lib uses
  // neither at run time. Type-only imports from components into lib are allowed because
  // they create no run-time dependency; route modules under app are never imported below it.
  {
    files: ["src/lib/**/*.{ts,tsx}"],
    ignores: ["src/**/*.test.{ts,tsx}"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            { group: ["@/app", "@/app/*"], message: "src/lib must not depend on route modules." },
            {
              group: ["@/components", "@/components/*"],
              allowTypeImports: true,
              message: "src/lib may import only types from src/components.",
            },
          ],
        },
      ],
    },
  },
  {
    files: ["src/components/**/*.{ts,tsx}"],
    ignores: ["src/**/*.test.{ts,tsx}"],
    rules: {
      "no-restricted-imports": [
        "error",
        { patterns: [{ group: ["@/app", "@/app/*"], message: "src/components must not depend on route modules." }] },
      ],
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
  ]),
]);

export default eslintConfig;
