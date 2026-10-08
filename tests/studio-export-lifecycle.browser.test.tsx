// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Real export request and download lifecycle qualification
import { cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { commands, page } from "vitest/browser";
import { StudioExportPanel } from "../src/components/studio/StudioExportPanel";
import { StudioExportHistory } from "../src/components/studio/StudioExportHistory";
import { StudioAudioExports } from "../src/lib/studio-export-client";
import { studioProjects } from "../src/lib/studio-projects";
import { parseStudioTimeline } from "../src/lib/studio-timeline";
import { ownedStudioExportJobs as ownedJobs } from "./studio-export-browser-fixtures";

let owner = "";
beforeEach(async () => { owner = (await commands.selectCymaticsAccount(0)).id; });
afterEach(async () => {
  cleanup(); vi.restoreAllMocks();
  await commands.selectCymaticsAccount(0);
  const api = new StudioAudioExports(owner), signal = new AbortController().signal;
  const retained = await ownedJobs(api);
  const active = retained.filter(job => job.state === "queued" || job.state === "running");
  await Promise.all(active.map(job => api.cancel(job.operation_id, signal)));
  await expect.poll(async () => (await Promise.all(active.map(job => api.read(job.operation_id, signal))))
    .every(job => job.state !== "queued" && job.state !== "running"), { timeout: 15000 }).toBe(true);
});

/** Save input through the actual authenticated project API before mounting export controls. */
async function revision(duration = 0.1, title = "Export lifecycle", rate = 44100) {
  return studioProjects.save({ schema_version: "fluctara.studio-project.v1", title,
    settings: { generator_schema: "audio-generators.v1", generator: "binaural",
      parameters: { duration_s: duration, sample_rate: rate } }, source_refs: [] },
  crypto.randomUUID(), null, new AbortController().signal);
}

/** Hold one genuine successful response until its caller has changed the mounted account. */
function holdResponse(matches: (url: URL, method: string) => boolean) {
  const actual = window.fetch.bind(window);
  let release!: () => void, arrived!: () => void;
  let captured = false;
  const gate = new Promise<void>(resolve => { release = resolve; });
  const ready = new Promise<void>(resolve => { arrived = resolve; });
  const interception = vi.spyOn(window, "fetch").mockImplementation(async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input), location.href);
    const method = init?.method ?? (input instanceof Request ? input.method : "GET");
    const selected = !captured && matches(url, method);
    if (selected) captured = true;
    const response = await actual(input, init);
    if (selected) { expect(response.ok).toBe(true); arrived(); await gate; }
    return response;
  });
  return { ready, release, restore: () => interception.mockRestore() };
}

it("abandons an in-flight original submission on account change while retaining its real owned job", async () => {
  const saved = await revision();
  const held = holdResponse((url, method) => url.pathname === "/api/v1/studio/exports" && method === "POST");
  const view = render(<StudioExportPanel owner={owner} revision={saved} disabled={false}/>);
  try {
    await page.getByRole("button", { name: "Create audio export", exact: true }).click();
    await held.ready;
    const other = (await commands.selectCymaticsAccount(1)).id;
    view.rerender(<StudioExportPanel owner={other} revision={null} disabled={false}/>);
    held.release();
    await expect.element(page.getByText("Save a project before exporting its audio.")).toBeVisible();
    await expect.element(page.getByRole("button", { name: "Download verified audio" })).not.toBeInTheDocument();
    await expect.element(page.getByRole("alert")).not.toBeInTheDocument();
    await commands.selectCymaticsAccount(0);
    const records = await ownedJobs(new StudioAudioExports(owner));
    expect(records.some(job => job.manifest.project_id === saved.project_id)).toBe(true);
  } finally { held.release(); held.restore(); }
});

it("retries a failed actual progress read and cancels the same original operation", async () => {
  const saved = await revision(300), actual = window.fetch.bind(window);
  let fail = true;
  vi.spyOn(window, "fetch").mockImplementation(async (input, init) => {
    const response = await actual(input, init);
    const url = new URL(input instanceof Request ? input.url : String(input), location.href);
    if (fail && /^\/api\/v1\/studio\/exports\/[a-f0-9]{32}$/.test(url.pathname)) {
      expect(response.ok).toBe(true); await response.arrayBuffer();
      throw new TypeError("Observed progress response was lost");
    }
    return response;
  });
  render(<StudioExportPanel owner={owner} revision={saved} disabled={false}/>);
  await page.getByRole("button", { name: "Create audio export", exact: true }).click();
  await expect.poll(() => Array.from(document.querySelectorAll('[role="alert"]'))
    .some(element => element.textContent?.includes("Could not refresh this export")),
  { timeout: 15000 }).toBe(true);
  fail = false;
  await page.getByRole("button", { name: "Retry export status", exact: true }).click();
  await expect.element(page.getByRole("alert").filter({ hasText: "Could not refresh this export" })).not.toBeInTheDocument();
  await expect.poll(() => document.querySelector('[role="status"]')?.textContent,
    { timeout: 15000 }).toBe("Export running");
  await page.getByRole("button", { name: "Cancel export", exact: true }).click();
  await expect.poll(() => document.querySelector('[role="status"]')?.textContent,
    { timeout: 15000 }).toBe("Export cancelled");
});

it("expires a verified download URL and revokes a second live URL on unmount", async () => {
  const saved = await revision();
  const created = vi.spyOn(URL, "createObjectURL"), revoked = vi.spyOn(URL, "revokeObjectURL");
  const view = render(<StudioExportPanel owner={owner} revision={saved} disabled={false}/>);
  await page.getByRole("button", { name: "Create audio export", exact: true }).click();
  await expect.poll(() => document.querySelector('[role="status"]')?.textContent,
    { timeout: 15000 }).toBe("Export completed");
  await page.getByRole("button", { name: "Download verified audio", exact: true }).click();
  await expect.poll(() => created.mock.results.length).toBe(1);
  const first: unknown = created.mock.results[0].value;
  expect(typeof first).toBe("string");
  await expect.poll(() => revoked.mock.calls.some(([url]) => url === first), { timeout: 5000 }).toBe(true);
  await page.getByRole("button", { name: "Download verified audio", exact: true }).click();
  await expect.poll(() => created.mock.results.length).toBe(2);
  const second: unknown = created.mock.results[1].value;
  expect(second).not.toBe(first);
  view.unmount();
  expect(revoked.mock.calls.some(([url]) => url === second)).toBe(true);
});

it("exports saved loop cycles, normalizes FLAC precision and requires a single cycle after changing source", async () => {
  const view = render(<StudioExportPanel revision={null} disabled={false}/>);
  const submit = page.getByRole("button", { name: "Create audio export", exact: true });
  await expect.element(submit).toBeDisabled();
  const content = parseStudioTimeline({ schema_version: "fluctara.studio-project.v2",
    title: "Saved loop quality", sample_rate_hz: 48000, master_volume: 0.5, loop: true,
    markers: [], scenes: [{ id: "tone", label: "Tone", duration_frames: 4800,
      transition_frames: 960, transition_curve: "linear", muted: false, solo: false,
      body: { type: "solfeggio", frequency_hz: 528, amplitude: 0.25 },
      volume: [{ frame: 0, value: 1, rule: "step" }] }] });
  const saved = await studioProjects.save(content, crypto.randomUUID(), null, new AbortController().signal);
  view.rerender(<StudioExportPanel revision={saved} disabled={true}/>);
  await expect.element(submit).toBeDisabled();
  view.rerender(<StudioExportPanel revision={saved} disabled={false}/>);
  await page.getByLabelText("Master precision", { exact: true }).selectOptions("32");
  await page.getByLabelText("Format", { exact: true }).selectOptions("flac");
  await expect.element(page.getByLabelText("Master precision", { exact: true })).toHaveValue("24");
  await page.getByLabelText("Loop cycles", { exact: true }).fill("2");
  await submit.click();
  await expect.poll(() => document.querySelector('[role="status"]')?.textContent,
    { timeout: 15000 }).toBe("Export completed");
  const jobs = await ownedJobs(new StudioAudioExports(owner));
  const original = jobs.find(job => job.manifest.project_id === saved.project_id);
  expect(original?.manifest.frame_count).toBe(9600);
  expect(original?.manifest.settings).toEqual({ format: "flac", bit_depth: 24, cycles: 2 });
  const generator = await revision();
  view.rerender(<StudioExportPanel revision={generator} disabled={false}/>);
  await expect.element(submit).toBeDisabled();
  await page.getByLabelText("Loop cycles", { exact: true }).fill("1");
  await expect.element(submit).toBeEnabled();
  await page.getByLabelText("Format", { exact: true }).selectOptions("mp3");
  const lowRate = await revision(0.1, "Low-rate original", 8000);
  view.rerender(<StudioExportPanel revision={lowRate} disabled={false}/>);
  await expect.element(submit).toBeDisabled();
  await page.getByLabelText("Format", { exact: true }).selectOptions("wav");
  await expect.element(submit).toBeEnabled();
});

it("abandons a real progress read when the mounted account changes", async () => {
  const saved = await revision(300, "Pending original progress");
  const held = holdResponse((url, method) => /^\/api\/v1\/studio\/exports\/[a-f0-9]{32}$/.test(url.pathname) && method === "GET");
  const view = render(<StudioExportPanel owner={owner} revision={saved} disabled={false}/>);
  try {
    await page.getByRole("button", { name: "Create audio export", exact: true }).click();
    await held.ready;
    const other = (await commands.selectCymaticsAccount(1)).id;
    view.rerender(<StudioExportPanel owner={other} revision={null} disabled={false}/>);
    held.release();
    await expect.element(page.getByText("Save a project before exporting its audio.")).toBeVisible();
    const otherRecords = await ownedJobs(new StudioAudioExports(other));
    expect(otherRecords.every(job => job.manifest.project_id !== saved.project_id)).toBe(true);
    expect(document.querySelector('section[aria-label="Audio exports"] > [role="alert"]')).toBeNull();
    expect(document.querySelector('section[aria-label="Audio exports"]')?.textContent).not.toContain("Pending original progress");
  } finally { held.release(); held.restore(); }
});

it("disposes an initial real history request without restoring its previous account state", async () => {
  const api = new StudioAudioExports(owner);
  const held = holdResponse((url, method) => url.pathname === "/api/v1/studio/exports" && method === "GET");
  const view = render(<StudioExportHistory api={api} changed="original" onOpen={() => {}}/>);
  try {
    await held.ready;
    view.unmount(); held.release();
    const other = (await commands.selectCymaticsAccount(1)).id;
    const otherSaved = await revision(0.1, "Other account retained export");
    await new StudioAudioExports(other).submit(otherSaved, { format: "wav", bit_depth: 24, cycles: 1 },
      crypto.randomUUID(), new AbortController().signal);
    render(<StudioExportHistory api={new StudioAudioExports(other)} changed="other" onOpen={() => {}}/>);
    await expect.poll(() => document.querySelector('section[aria-label="Export history"]')?.textContent,
      { timeout: 15000 }).toContain("Other account retained export");
    expect(document.querySelector('section[aria-label="Export history"]')?.textContent).not.toContain("Export lifecycle");
    await expect.element(page.getByRole("alert", { name: "Export history error" })).not.toBeInTheDocument();
  } finally { held.release(); held.restore(); }
});

it("disposes a real in-flight history page and allows a clean first-page reload", async () => {
  const api = new StudioAudioExports(owner), saved = await revision();
  if ((await ownedJobs(api)).length <= 25) {
    const jobs = await Promise.all(Array.from({ length: 26 }, () => api.submit(saved,
      { format: "wav", bit_depth: 16, cycles: 1 }, crypto.randomUUID(), new AbortController().signal)));
    await Promise.all(jobs.map(job => api.cancel(job.operation_id, new AbortController().signal)));
  }
  const held = holdResponse((url, method) => url.pathname === "/api/v1/studio/exports" &&
    url.searchParams.has("after") && method === "GET");
  const view = render(<StudioExportHistory api={api} changed="page" onOpen={() => {}}/>);
  try {
    await expect.poll(() => document.querySelectorAll('section[aria-label="Export history"] li').length).toBe(25);
    await page.getByRole("button", { name: "Load more exports" }).click();
    await held.ready;
    view.unmount(); held.release();
    render(<StudioExportHistory api={api} changed="reload" onOpen={() => {}}/>);
    await expect.poll(() => document.querySelectorAll('section[aria-label="Export history"] li').length).toBe(25);
    await expect.element(page.getByRole("alert", { name: "Export history error" })).not.toBeInTheDocument();
  } finally { held.release(); held.restore(); }
}, 60000);

it("shows the authored account refusal for an actual submission instead of a generic transport error", async () => {
  const saved = await revision();
  render(<StudioExportPanel owner="foreign" revision={saved} disabled={false}/>);
  await page.getByRole("button", { name: "Create audio export", exact: true }).click();
  await expect.poll(() => document.querySelector('section[aria-label="Audio exports"] > [role="alert"]')?.textContent,
    { timeout: 15000 }).toBe("The saved revision or export state changed. Review the original job.");
});
