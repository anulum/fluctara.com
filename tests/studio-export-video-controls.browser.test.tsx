// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Actual audiovisual editor validation and uncertain intent
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { commands, page } from "vitest/browser";
import { StudioExportPanel } from "../src/components/studio/StudioExportPanel";
import { StudioExportVideoControls } from "../src/components/studio/StudioExportVideoControls";
import { StudioAudioExports } from "../src/lib/studio-export-client";
import { parseStudioAudiovisualCapabilities, parseStudioVideoSettings, type StudioAudiovisualCapabilities } from "../src/lib/studio-export-video-contract";
import { studioProjects, type StudioDocument, type StudioProjectRevision } from "../src/lib/studio-projects";
import { ownedStudioExportJobs } from "./studio-export-browser-fixtures";

let owner = "", saved!: StudioProjectRevision<StudioDocument>, capabilities!: StudioAudiovisualCapabilities;
const signal = () => new AbortController().signal;

beforeAll(async () => {
  owner = (await commands.selectCymaticsAccount(0)).id;
  saved = await studioProjects.save({ schema_version: "fluctara.studio-project.v1", title: "Original video control revision",
    settings: { generator_schema: "audio-generators.v1", generator: "binaural", parameters: { duration_s: 3, sample_rate: 44100 } },
    source_refs: [] }, crypto.randomUUID(), null, signal());
  capabilities = await new StudioAudioExports(owner).audiovisualCapabilities(signal());
  expect(capabilities.available).toBe(true);
});
beforeEach(async () => { await commands.selectCymaticsAccount(0); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

/** Await the original authenticated response and React commit without replacing either. */
async function discover() {
  const original = StudioAudioExports.prototype.audiovisualCapabilities;
  let pending: Promise<StudioAudiovisualCapabilities> | undefined;
  const observed = vi.spyOn(StudioAudioExports.prototype, "audiovisualCapabilities").mockImplementation(function (this: StudioAudioExports, signal: AbortSignal) {
    pending = original.call(this, signal);
    return pending;
  });
  try {
    await act(async () => {
      await page.getByRole("button", { name: "Check audiovisual export availability" }).click();
      if (pending === undefined) throw new Error("The actual capability request did not start.");
      await pending;
    });
  } finally { observed.mockRestore(); }
}

/** Open the real authenticated optional mode without creating a job or supplying fake choices. */
async function prepare() {
  const view = render(<StudioExportPanel owner={owner} revision={saved} disabled={false}/>);
  await discover();
  await expect.element(page.getByRole("button", { name: "Create audiovisual export", exact: true })).toBeEnabled();
  return view;
}

it("preserves an unfinished visible draft across actual capability refresh and returns to audio cleanly", async () => {
  await prepare();
  const submit = page.getByRole("button", { name: "Create audiovisual export", exact: true });
  await page.getByLabelText("Width (pixels)").fill("");
  await expect.element(submit).toBeDisabled();
  await discover();
  await expect.element(page.getByLabelText("Width (pixels)")).toHaveValue(null);
  await expect.element(submit).toBeDisabled();
  await page.getByLabelText("Width (pixels)").fill("640");
  await expect.element(submit).toBeEnabled();
  await page.getByLabelText("Format", { exact: true }).selectOptions("wav");
  await expect.element(page.getByRole("button", { name: "Create audio export", exact: true })).toBeEnabled();
  await expect.element(page.getByLabelText("Width (pixels)")).not.toBeInTheDocument();
  await page.getByLabelText("Format", { exact: true }).selectOptions("audiovisual");
  await expect.element(page.getByLabelText("Width (pixels)")).toHaveValue(1280);
});

it("refuses invisible intermediate cues and out-of-range seeds without replacing their visible text", async () => {
  await prepare();
  const add = page.getByRole("button", { name: "Add visual cue", exact: true });
  await add.click(); await add.click();
  const cue2 = page.getByRole("group", { name: "Visual cue 2", exact: true });
  const cue3 = page.getByRole("group", { name: "Visual cue 3", exact: true });
  await cue2.getByRole("spinbutton", { name: "Original audio frame" }).fill("1");
  await cue3.getByRole("spinbutton", { name: "Original audio frame" }).fill("2");
  const submit = page.getByRole("button", { name: "Create audiovisual export", exact: true });
  await expect.element(submit).toBeDisabled();
  await page.getByRole("button", { name: "Remove visual cue 3" }).click();
  await expect.element(submit).toBeEnabled();
  await cue2.getByRole("spinbutton", { name: "Phase seed" }).fill("4294967296");
  await expect.element(submit).toBeDisabled();
  await cue2.getByRole("spinbutton", { name: "Phase seed" }).fill("4294967295");
  await expect.element(submit).toBeEnabled();
  await cue2.getByRole("combobox", { name: "Export field" }).selectOptions(capabilities.figures[1].id);
  await expect.element(submit).toBeEnabled();
});

it("rejects a forged DOM field choice outside the actual server capability list", async () => {
  await prepare();
  const select = document.querySelector<HTMLSelectElement>('[aria-label="Visual cue 1"] select')!;
  const forged = document.createElement("option"); forged.value = "unqualified-field"; forged.textContent = "Unqualified field";
  select.append(forged);
  await page.getByRole("combobox", { name: "Export field" }).selectOptions(forged.value);
  await expect.element(page.getByRole("button", { name: "Create audiovisual export", exact: true })).toBeDisabled();
  await page.getByRole("combobox", { name: "Export field" }).selectOptions(capabilities.figures[0].id);
  await expect.element(page.getByRole("button", { name: "Create audiovisual export", exact: true })).toBeEnabled();
});

it("keeps a withdrawn server field invalid until an available field is deliberately selected", async () => {
  await prepare();
  const actual = window.fetch.bind(window), original = capabilities.figures[0].id;
  vi.spyOn(window, "fetch").mockImplementation(async (input, init) => {
    const response = await actual(input, init);
    const url = new URL(input instanceof Request ? input.url : String(input), location.href);
    if (url.pathname !== "/api/v1/studio/exports/capabilities") return response;
    expect(response.ok).toBe(true);
    const value = parseStudioAudiovisualCapabilities(await response.json());
    return new Response(JSON.stringify({ ...value, figures: value.figures.filter(figure => figure.id !== original) }), { status: response.status, headers: response.headers });
  });
  await discover();
  await expect.element(page.getByRole("alert")).toHaveTextContent("Review video cues");
  const submit = page.getByRole("button", { name: "Create audiovisual export", exact: true });
  await expect.element(submit).toBeDisabled();
  await page.getByRole("combobox", { name: "Export field" }).selectOptions(capabilities.figures[1].id);
  await expect.element(submit).toBeEnabled();
});

it("refuses AAC resampling when the editor opens another actual saved audio clock", async () => {
  const before = (await ownedStudioExportJobs(new StudioAudioExports(owner))).map(job => job.operation_id);
  const unsupported = await studioProjects.save({ schema_version: "fluctara.studio-project.v1", title: "Original 192 kHz audio master",
    settings: { generator_schema: "audio-generators.v1", generator: "binaural", parameters: { duration_s: 3, sample_rate: 192000 } },
    source_refs: [] }, crypto.randomUUID(), null, signal());
  const view = await prepare();
  view.rerender(<StudioExportPanel owner={owner} revision={unsupported} disabled={false}/>);
  await expect.element(page.getByRole("button", { name: "Create audiovisual export", exact: true })).toBeDisabled();
  expect((await ownedStudioExportJobs(new StudioAudioExports(owner))).map(job => job.operation_id)).toEqual(before);
  await page.getByRole("combobox", { name: "Format", exact: true }).selectOptions("wav");
  await expect.element(page.getByRole("button", { name: "Create audio export", exact: true })).toBeEnabled();
});

it("retains an audio format change ahead of an already queued native video field event", async () => {
  await prepare();
  const format = document.querySelector<HTMLSelectElement>("select")!;
  const field = document.querySelector<HTMLSelectElement>('[aria-label="Visual cue 1"] select')!;
  act(() => {
    format.value = "wav"; format.dispatchEvent(new Event("change", { bubbles: true }));
    field.value = capabilities.figures[1].id; field.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await expect.element(page.getByRole("button", { name: "Create audio export", exact: true })).toBeEnabled();
  await expect.element(page.getByRole("group", { name: "Visual cue 1", exact: true })).not.toBeInTheDocument();
});

it("keeps the full sixty-four-cue editing bound on the original saved audio clock", async () => {
  await prepare();
  const add = page.getByRole("button", { name: "Add visual cue", exact: true });
  for (let count = 1; count < 64; count++) await add.click();
  await expect.element(add).toBeDisabled();
  await expect.element(page.getByRole("group", { name: "Visual cue 64", exact: true })).toBeVisible();
  expect(document.querySelectorAll('[role="group"][aria-label^="Visual cue "]')).toHaveLength(64);
});

it("retains original keys for uncertain identical video input and changes keys when its seed changes", async () => {
  const before = (await ownedStudioExportJobs(new StudioAudioExports(owner))).map(job => job.operation_id);
  await prepare();
  const actual = window.fetch.bind(window), keys: string[] = [], settings: unknown[] = [];
  vi.spyOn(window, "fetch").mockImplementation(async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input), location.href);
    if (url.pathname === "/api/v1/studio/exports" && init?.method === "POST") {
      const body: unknown = JSON.parse(String(init.body));
      if (!body || typeof body !== "object" || !("idempotency_key" in body) || !("settings" in body)) throw new Error("Missing actual submission body");
      keys.push(String(body.idempotency_key)); settings.push(body.settings);
      throw new TypeError("Deliberate uncertain transport refusal before server admission");
    }
    return actual(input, init);
  });
  const submit = page.getByRole("button", { name: "Create audiovisual export", exact: true });
  for (let attempt = 0; attempt < 3; attempt++) {
    if (attempt === 2) await page.getByRole("spinbutton", { name: "Phase seed" }).fill("42");
    await submit.click();
    await expect.element(submit).toBeEnabled();
    await expect.element(page.getByRole("alert")).toBeVisible();
  }
  expect(keys).toHaveLength(3); expect(keys[1]).toBe(keys[0]); expect(keys[2]).not.toBe(keys[0]);
  expect(settings[1]).toEqual(settings[0]); expect(settings[2]).not.toEqual(settings[0]);
  expect((await ownedStudioExportJobs(new StudioAudioExports(owner))).map(job => job.operation_id)).toEqual(before);
});

it("shows an authored unavailable state and keeps standalone audio usable", async () => {
  const actual = window.fetch.bind(window);
  vi.spyOn(window, "fetch").mockImplementation(async (input, init) => {
    const response = await actual(input, init);
    const url = new URL(input instanceof Request ? input.url : String(input), location.href);
    if (url.pathname !== "/api/v1/studio/exports/capabilities") return response;
    expect(response.ok).toBe(true);
    const value: unknown = await response.json();
    if (!value || typeof value !== "object") throw new Error("Invalid actual capability fixture");
    return new Response(JSON.stringify({ ...value, available: false, reason: "Audiovisual admission is disabled" }), { status: response.status, headers: response.headers });
  });
  render(<StudioExportPanel owner={owner} revision={saved} disabled={false}/>);
  await page.getByRole("button", { name: "Check audiovisual export availability" }).click();
  await expect.element(page.getByRole("alert")).toHaveTextContent("Audiovisual admission is disabled");
  await expect.element(page.getByRole("button", { name: "Create audio export", exact: true })).toBeEnabled();
});

it("refuses an invalid source clock without inventing a valid plan readout", async () => {
  const settings = parseStudioVideoSettings({ width: 640, height: 360, frame_rate: { numerator: 30, denominator: 1 },
    scenes: [{ start_audio_frame: 0, figure: capabilities.figures[0].id, seed: 0 }] });
  const onChange = vi.fn(), validity = vi.fn();
  render(<StudioExportVideoControls settings={settings} capabilities={capabilities} frameCount={0} sampleRateHz={44100} onChange={onChange} onValidityChange={validity}/>);
  expect(document.body.textContent).not.toContain("Valid plan:");
  await page.getByLabelText("Width (pixels)").fill("642");
  expect(onChange).not.toHaveBeenCalled(); expect(validity).toHaveBeenLastCalledWith(false);
});

it("discards an actual old-account capability response after the account changes", async () => {
  const actual = window.fetch.bind(window);
  let release!: () => void, arrived!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  const ready = new Promise<void>(resolve => { arrived = resolve; });
  vi.spyOn(window, "fetch").mockImplementation(async (input, init) => {
    const response = await actual(input, init);
    const url = new URL(input instanceof Request ? input.url : String(input), location.href);
    if (url.pathname === "/api/v1/studio/exports/capabilities") {
      expect(response.ok).toBe(true); arrived(); await gate;
    }
    return response;
  });
  const view = render(<StudioExportPanel owner={owner} revision={saved} disabled={false}/>);
  try {
    await page.getByRole("button", { name: "Check audiovisual export availability" }).click();
    await ready;
    const foreign = (await commands.selectCymaticsAccount(1)).id;
    view.rerender(<StudioExportPanel owner={foreign} revision={null} disabled={false}/>);
    release();
    await expect.element(page.getByText("Save a project before exporting its audio.")).toBeVisible();
    await expect.element(page.getByRole("button", { name: "Create audio export", exact: true })).toBeDisabled();
    await expect.element(page.getByLabelText("Width (pixels)")).not.toBeInTheDocument();
    await expect.element(page.getByRole("alert")).not.toBeInTheDocument();
  } finally { release(); }
});
