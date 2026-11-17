// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Bounded real export library fixture
import { expect } from "vitest";
import { page } from "vitest/browser";
import type { StudioAudioExports } from "../src/lib/studio-export-client";
import type { StudioAudioExportJob } from "../src/lib/studio-export-contract";

/** Read retained test jobs through real owned pages, refusing an excessive page count. */
export async function ownedStudioExportJobs(api: StudioAudioExports): Promise<StudioAudioExportJob[]> {
  const jobs: StudioAudioExportJob[] = [];
  let cursor: string | undefined;
  for (let index = 0; index < 16; index++) {
    const result = await api.list(new AbortController().signal, cursor);
    jobs.push(...result.jobs);
    if (result.next_cursor === null) return jobs;
    cursor = result.next_cursor;
  }
  throw new Error("Disposable export history exceeded its test page budget");
}

/**
 * Page the rendered export history until the named export is listed, then open it.
 *
 * The browser files share one account and the server pages history by operation
 * identifier, so the first page holds an arbitrary 25 jobs; a test that opens its
 * own export follows "Load more exports" until it appears.
 */
export async function openHistoryExport(name: RegExp): Promise<void> {
  const history = page.getByRole("region", { name: "Export history" });
  const own = history.getByRole("button", { name });
  await expect.poll(() => {
    if (own.query()) return true;
    const more = history.getByRole("button", { name: "Load more exports" }).query();
    if (more instanceof HTMLButtonElement && !more.disabled) more.click();
    return false;
  }, { timeout: 15000 }).toBe(true);
  await own.click();
}
