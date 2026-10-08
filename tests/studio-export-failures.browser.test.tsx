// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Actual owned worker exit in the saved export UI
import { cleanup, render } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { commands, page } from "vitest/browser";
import { StudioExportPanel } from "../src/components/studio/StudioExportPanel";
import { StudioAudioExports } from "../src/lib/studio-export-client";
import { studioProjects } from "../src/lib/studio-projects";
import { ownedStudioExportJobs } from "./studio-export-browser-fixtures";

afterEach(cleanup);

it("shows a genuinely terminated worker's retained failure and keeps a deliberate retry available", async () => {
  const owner = (await commands.selectCymaticsAccount(2)).id;
  const saved = await studioProjects.save({ schema_version: "fluctara.studio-project.v1",
    title: "Original terminated export", settings: { generator_schema: "audio-generators.v1",
      generator: "binaural", parameters: { duration_s: 300, sample_rate: 44100 } },
    source_refs: [] }, crypto.randomUUID(), null, new AbortController().signal);
  const api = new StudioAudioExports(owner);
  render(<StudioExportPanel owner={owner} revision={saved} disabled={false}/>);
  await page.getByRole("button", { name: "Create audio export", exact: true }).click();
  await expect.poll(() => document.querySelector('[role="status"]')?.textContent,
    { timeout: 15000 }).toBe("Export running");
  const original = (await ownedStudioExportJobs(api)).find(job => job.manifest.project_id === saved.project_id);
  expect(original).toBeDefined();
  const pid = await commands.terminateStudioExportChild(original!.operation_id);
  expect(pid).toBeGreaterThan(0);
  await expect.poll(() => document.querySelector('[role="status"]')?.textContent,
    { timeout: 15000 }).toBe("Export failed");
  await expect.element(page.getByRole("alert")).toHaveTextContent("Studio export stopped before retaining a complete file");
  await expect.element(page.getByRole("button", { name: "Create audio export", exact: true })).toBeEnabled();
  await expect.element(page.getByRole("button", { name: "Download verified audio" })).not.toBeInTheDocument();
  const retained = await api.read(original!.operation_id, new AbortController().signal);
  expect(retained.state).toBe("failed");
  expect(retained.receipt).toBeNull();
  expect(retained.manifest).toEqual(original!.manifest);
});
