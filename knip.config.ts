// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Entry points of the dead-code and dependency report
import type { KnipConfig } from "knip";

// Only real entry points that no import names belong here. A finding is reviewed, never
// silenced here and never removed automatically.
const config: KnipConfig = {
  entry: [
    // Loaded by URL: audio worklets, the service worker and the first-paint script.
    "public/*.js",
    // Run on demand.
    "benchmarks/*.mjs",
    "tests/signal-{routing,visual}-benchmark.ts",
    // Bundled or served by path from the ambient browser harness.
    "tests/ambient/*.{ts,js,mjs}",
  ],
};

export default config;
