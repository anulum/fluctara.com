// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Complete owned export history for order-independent browser assertions
import type { StudioAudioExports } from "../src/lib/studio-export-client";
import type { StudioAudioExportJob } from "../src/lib/studio-export-contract";

/**
 * Read every page of the owned export history.
 *
 * The browser test files share one backend and one account, and the server pages
 * the history by operation identifier, so one page shows an arbitrary 25 of all
 * jobs. Assertions about "no new job" or "one job for this project" compare the
 * complete history instead.
 */
export async function allStudioExportJobs(api: StudioAudioExports, signal: AbortSignal): Promise<StudioAudioExportJob[]> {
  const jobs: StudioAudioExportJob[] = [];
  let cursor: string | undefined;
  for (let index = 0; index < 100; index++) {
    const page = await api.list(signal, cursor);
    jobs.push(...page.jobs);
    if (page.next_cursor === null) return jobs;
    cursor = page.next_cursor;
  }
  throw new Error("The owned export history did not end within 100 pages.");
}
