// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Dedicated portable experience source qualification
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { resolve } from "node:path";
import type { TestProject } from "vitest/node";
import setupStudioExportBrowser from "./studio-export-browser-runtime";

/** Enable only synthetic file-purpose identity around the genuine disposable HTTP runtime. */
export default async function setupExperienceBrowser(project: TestProject): Promise<() => Promise<void>> {
  const fixture: { archives: { pins: Record<string, string> }[] } = JSON.parse(readFileSync(resolve(project.config.root, "tests/fixtures/experience-bundles.json"), "utf8"));
  const pins = fixture.archives[0].pins;
  const databaseState = resolve(project.config.root, `output/playwright/experience-database-${randomUUID()}.json`);
  project.provide("experienceDatabaseState", databaseState);
  const overrides = {
    FLUCTARA_EXPERIENCE_BUNDLES_ENABLED: project.name === "experience-disabled-http-browser" ? "false" : "true",
    FLUCTARA_EXPERIENCE_TRUSTED_KEYS_JSON: JSON.stringify(pins),
    FLUCTARA_EXPERIENCE_KEY_ID: Object.keys(pins)[0],
    FLUCTARA_EXPERIENCE_SIGNING_KEY_B64: Buffer.from(Array.from({ length: 32 }, (_, index) => index)).toString("base64"),
    FLUCTARA_EXPERIENCE_TEST_DATABASE_STATE: databaseState,
    FLUCTARA_COMMERCE_OWNER_ID: "merchant-main",
  };
  const previous = Object.fromEntries(Object.keys(overrides).map(key => [key, process.env[key]]));
  try {
    for (const [key, value] of Object.entries(overrides)) process.env[key] = value;
    return await setupStudioExportBrowser(project, project.name === "experience-disabled-http-browser" ? 8818 : 8817);
  } finally {
    for (const [key, value] of Object.entries(previous)) { if (value === undefined) delete process.env[key]; else process.env[key] = value; }
  }
}

declare module "vitest" {
  interface ProvidedContext {
    /** Non-secret location of this actual disposable server's owned SQL database. */
    experienceDatabaseState: string;
  }
}
