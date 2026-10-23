// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Actual export source-coverage runtime
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import type { TestProject } from "vitest/node";
import setup from "./cymatics-browser-runtime";

/** Reuse actual authenticated HTTP ownership with explicitly isolated export/billing storage. */
export default async function setupStudioExportBrowser(project: TestProject, port = 8817) {
  const root = mkdtempSync(join(resolve(tmpdir()), "studio-export-browser-"));
  project.provide("studioExportRuntimeRoot", root);
  project.provide("studioExportLauncherPid", process.pid);
  const overrides: Record<string, string | undefined> = {
    FLUCTARA_STUDIO_WRITES_ENABLED: "true", FLUCTARA_STUDIO_EXPORTS_ENABLED: "true",
    FLUCTARA_STUDIO_AUDIOVISUAL_EXPORTS_ENABLED: "true",
    FLUCTARA_STUDIO_EXPORT_ROOT: join(root, "exports"), FLUCTARA_BILLING_DB_PATH: join(root, "billing.db"),
    POLAR_ACCESS_TOKEN: undefined, STRIPE_SECRET_KEY: undefined,
    FLUCTARA_BILLING_GRANTED_ACCESS: undefined, FLUCTARA_BILLING_GRANTED_ACCESS_EMAILS: undefined,
  };
  const previous = Object.fromEntries(Object.keys(overrides).map(key => [key, process.env[key]]));
  try {
    for (const [key, value] of Object.entries(overrides)) {
      if (value === undefined) delete process.env[key]; else process.env[key] = value;
    }
    return await setup(project, port);
  } finally {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key]; else process.env[key] = value;
    }
  }
}

declare module "vitest" {
  interface ProvidedContext {
    /** Exact private allocation created by this native export fixture. */
    studioExportRuntimeRoot: string;
    /** Actual supervising launcher used to verify process custody. */
    studioExportLauncherPid: number;
  }
}
