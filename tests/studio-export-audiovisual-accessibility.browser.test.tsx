// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Styled actual audiovisual keyboard and narrow-layout qualification
import { cleanup, render } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, expect, it } from "vitest";
import { commands, page, userEvent } from "vitest/browser";
import { StudioExportPanel } from "../src/components/studio/StudioExportPanel";
import { StudioAudioExports } from "../src/lib/studio-export-client";
import { studioProjects, type StudioDocument, type StudioProjectRevision } from "../src/lib/studio-projects";
import "../src/app/globals.css";

let owner = "", saved!: StudioProjectRevision<StudioDocument>;
const signal = () => new AbortController().signal;

beforeAll(async () => {
  owner = (await commands.selectCymaticsAccount(0)).id;
  saved = await studioProjects.save({ schema_version: "fluctara.studio-project.v1", title: "Accessible AV original",
    settings: { generator_schema: "audio-generators.v1", generator: "binaural", parameters: { duration_s: 0.1, sample_rate: 44100 } },
    source_refs: [] }, crypto.randomUUID(), null, signal());
  const api = new StudioAudioExports(owner), capability = await api.audiovisualCapabilities(signal());
  expect(capability.available).toBe(true);
  let job = await api.submit(saved, { format: "audiovisual", bit_depth: 24, cycles: 1, video: {
    width: 640, height: 360, frame_rate: { numerator: 30000, denominator: 1001 },
    scenes: [{ start_audio_frame: 0, figure: capability.figures[0].id, seed: 42 }],
  } }, crypto.randomUUID(), signal());
  const deadline = Date.now() + 15000;
  while ((job.state === "queued" || job.state === "running") && Date.now() < deadline) {
    await new Promise(resolve => setTimeout(resolve, 50)); job = await api.read(job.operation_id, signal());
  }
  expect(job.state).toBe("succeeded");
}, 20000);
beforeEach(async () => { await commands.selectCymaticsAccount(0); await page.viewport(800, 740); });
afterEach(async () => { cleanup(); document.documentElement.style.fontSize = ""; await page.viewport(800, 740); });

/** Discover the actual server mode using native keyboard activation in the styled public panel. */
async function open() {
  const view = render(<main className="w-full min-w-0"><StudioExportPanel owner={owner} revision={saved} disabled={false}/></main>);
  expect(getComputedStyle(document.documentElement).getPropertyValue("--background").trim()).toBe("#05090b");
  page.getByRole("button", { name: "Check audiovisual export availability" }).element().focus();
  await userEvent.keyboard("{Enter}");
  await expect.element(page.getByRole("button", { name: "Create audiovisual export", exact: true })).toBeEnabled();
  return view;
}

it("keeps keyboard focus in the scene editor when removing a cue", async () => {
  await open();
  page.getByLabelText("Format", { exact: true }).element().focus();
  await userEvent.tab();
  expect(document.activeElement).toBe(page.getByLabelText("Master precision", { exact: true }).element());
  page.getByRole("button", { name: "Add visual cue", exact: true }).element().focus();
  await userEvent.keyboard(" ");
  await expect.element(page.getByRole("group", { name: "Visual cue 2", exact: true })).toBeVisible();
  page.getByRole("button", { name: "Remove visual cue 2" }).element().focus();
  await userEvent.keyboard("{Enter}");
  await expect.element(page.getByRole("group", { name: "Visual cue 2", exact: true })).not.toBeInTheDocument();
  expect(document.activeElement).toBe(page.getByRole("group", { name: "Visual cue 1", exact: true }).getByRole("combobox", { name: "Export field" }).element());
});

/** Page the shared account's history until this file's own export is listed; pages follow operation identifiers. */
async function openOwnExport() {
  const history = page.getByRole("region", { name: "Export history" });
  const own = history.getByRole("button", { name: /Accessible AV original/ });
  await expect.poll(() => {
    if (own.query()) return true;
    const more = history.getByRole("button", { name: "Load more exports" }).query();
    if (more instanceof HTMLButtonElement && !more.disabled) more.click();
    return false;
  }, { timeout: 15000 }).toBe(true);
  await own.click();
}

it("retains usable targets and original video at 320 pixels with normal and doubled text", async () => {
  await open();
  await openOwnExport();
  await page.getByRole("button", { name: "Load verified video preview", exact: true }).click();
  await expect.poll(() => document.querySelector("video")?.src.startsWith("blob:"), { timeout: 5000 }).toBe(true);
  const video = document.querySelector("video")!;
  expect(video.muted).toBe(true); expect(video.autoplay).toBe(false);
  for (const size of ["100%", "200%"]) {
    await page.viewport(320, 740); document.documentElement.style.fontSize = size;
    expect(window.innerWidth).toBe(320);
    const root = document.querySelector("main")!;
    const overflow = Array.from(root.querySelectorAll("*")).filter(element =>
      element.getBoundingClientRect().right > innerWidth + 1 || element.getBoundingClientRect().left < -1)
      .map(element => ({ tag: element.tagName, label: element.getAttribute("aria-label"), right: element.getBoundingClientRect().right }));
    expect(overflow).toEqual([]);
    const controls = [...root.querySelectorAll('[aria-label="Audiovisual scene settings"] input, [aria-label="Audiovisual scene settings"] select'),
      page.getByRole("button", { name: "Create audiovisual export", exact: true }).element()];
    for (const control of controls) expect(control.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
    await expect.element(page.getByRole("link", { name: "Open motionless poster" })).toBeVisible();
    expect(video.getBoundingClientRect().right).toBeLessThanOrEqual(321);
  }
  video.scrollIntoView({ block: "center" }); video.focus();
  await userEvent.keyboard(" ");
  await expect.poll(() => video.currentTime > 0, { timeout: 5000 }).toBe(true);
  expect(video.muted).toBe(true);
  video.pause();
});
