// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Actual saved audiovisual package browser journey
import { cleanup, render } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { commands, page } from "vitest/browser";
import { StudioExportPanel } from "../src/components/studio/StudioExportPanel";
import { readStudioAudiovisualPreview } from "../src/lib/studio-export-archive";
import { StudioAudioExports } from "../src/lib/studio-export-client";
import { studioProjects } from "../src/lib/studio-projects";
import { ownedStudioExportJobs } from "./studio-export-browser-fixtures";

afterEach(cleanup);

it("exports actual saved audio and server fields, then verifies the original poster and muted preview", async () => {
  const owner = (await commands.selectCymaticsAccount(0)).id;
  const signal = new AbortController().signal;
  const saved = await studioProjects.save({ schema_version: "fluctara.studio-project.v1", title: "Original audiovisual browser revision",
    settings: { generator_schema: "audio-generators.v1", generator: "binaural", parameters: { duration_s: 0.1, sample_rate: 44100 } },
    source_refs: [] }, crypto.randomUUID(), null, signal);
  const api = new StudioAudioExports(owner), capabilities = await api.audiovisualCapabilities(signal);
  expect(capabilities.available).toBe(true);
  const view = render(<StudioExportPanel owner={owner} revision={saved} disabled={false}/>);
  await page.getByRole("button", { name: "Check audiovisual export availability" }).click();
  const submit = page.getByRole("button", { name: "Create audiovisual export", exact: true });
  await expect.element(submit).toBeEnabled();
  const field = document.querySelector<HTMLSelectElement>('[aria-label="Visual cue 1"] select')!;
  expect(Array.from(field.options, option => option.value)).toEqual(capabilities.figures.map(figure => figure.id));
  await page.getByLabelText("Width (pixels)").fill("");
  await expect.element(submit).toBeDisabled();
  await page.getByLabelText("Width (pixels)").fill("640");
  await page.getByLabelText("Height (pixels)").fill("360");
  await page.getByLabelText("Frame-rate numerator").fill("30000");
  await page.getByLabelText("Frame-rate denominator").fill("1001");
  await expect.element(submit).toBeEnabled();
  await page.getByRole("button", { name: "Add visual cue", exact: true }).click();
  await expect.element(page.getByRole("group", { name: "Visual cue 2", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Remove visual cue 2" }).click();
  await submit.click();
  await expect.poll(() => Array.from(document.querySelectorAll('[role="status"]')).some(element => element.textContent === "Export completed"), { timeout: 15000 }).toBe(true);
  const jobs = await ownedStudioExportJobs(api), job = jobs.find(row => row.manifest.project_id === saved.project_id)!;
  expect(job.manifest.settings.format).toBe("audiovisual");
  expect(job.manifest.revision).toBe(saved.revision);
  const blob = await api.download(job, signal);
  expect(blob.type).toBe("application/zip");
  const preview = await readStudioAudiovisualPreview(blob, job, signal);
  expect(Array.from(new Uint8Array(await preview.poster.slice(0, 8).arrayBuffer()))).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
  expect(preview.video.type).toBe("video/mp4");
  expect(preview.video.size).toBeGreaterThan(0);
  await page.getByRole("button", { name: "Load verified video preview", exact: true }).click();
  await expect.poll(() => document.querySelector("video")?.getAttribute("src")?.startsWith("blob:"), { timeout: 5000 }).toBe(true);
  const video = document.querySelector("video")!;
  expect(video.controls).toBe(true); expect(video.muted).toBe(true);
  expect(video.autoplay).toBe(false); expect(video.paused).toBe(true);
  expect(video.preload).toBe("none");
  expect(video.poster.startsWith("blob:")).toBe(true);
  await expect.element(page.getByRole("link", { name: "Open motionless poster" })).toBeVisible();
  view.unmount();
  render(<StudioExportPanel owner={owner} revision={saved} disabled={false}/>);
  await page.getByRole("region", { name: "Export history" }).getByRole("button", { name: /Original audiovisual browser revision/ }).click();
  await expect.element(page.getByRole("button", { name: "Load verified video preview", exact: true })).toBeVisible();
});
