// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Disposable native routing account runtime
import type { TestProject } from "vitest/node";
import setup from "./cymatics-browser-runtime";

/** Isolate this project's actual Studio API from the other aggregate browser projects. */
export default async function setupSignalRouting(project: TestProject) {
  const previous = process.env.FLUCTARA_STUDIO_WRITES_ENABLED;
  try {
    process.env.FLUCTARA_STUDIO_WRITES_ENABLED = "true";
    return await setup(project, 8837);
  } finally {
    if (previous === undefined) delete process.env.FLUCTARA_STUDIO_WRITES_ENABLED;
    else process.env.FLUCTARA_STUDIO_WRITES_ENABLED = previous;
  }
}
