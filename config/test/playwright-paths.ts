// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Locations shared by the browser suites
import { resolve } from "node:path";

/** Serve the application from the repository even when a suite lives under config/test. */
export const projectRoot = resolve(__dirname, "../..");

/** Browser specifications and their screenshot baselines stay together under tests. */
export const testDir = resolve(projectRoot, "tests/e2e");
