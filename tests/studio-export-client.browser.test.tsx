// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Actual authenticated export client and DOM source qualification
import { cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { commands, page } from "vitest/browser";
import { StudioAudioExportError, StudioAudioExports } from "../src/lib/studio-export-client";
import { studioProjects } from "../src/lib/studio-projects";
import type { StudioAudioExportJob } from "../src/lib/studio-export-contract";
import { parseStudioAudioExportJob } from "../src/lib/studio-export-contract";
import { StudioExportPanel } from "../src/components/studio/StudioExportPanel";
import { StudioExportHistory } from "../src/components/studio/StudioExportHistory";
import { ownedStudioExportJobs } from "./studio-export-browser-fixtures";

const signal = () => new AbortController().signal;
let owner = "";
beforeEach(async () => { owner = (await commands.selectCymaticsAccount(0)).id; });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

/** Corrupt an observed real HTTP response solely to exercise a fail-closed negative boundary. */
function corruptResponse(path: string, change: (response: Response) => Promise<Response>) {
  const actual = window.fetch.bind(window);
  return vi.spyOn(window, "fetch").mockImplementation(async (input, init) => {
    const response = await actual(input, init);
    const url = new URL(input instanceof Request ? input.url : String(input), location.href);
    return url.pathname === path ? change(response) : response;
  });
}

/** Keep actual HTTP status/headers while altering one deliberately invalid JSON declaration. */
async function corruptJson(response: Response, value: unknown) {
  expect(response.ok).toBe(true);
  await response.arrayBuffer();
  return new Response(JSON.stringify(value), { status: response.status, headers: response.headers });
}

/** Save real normalized owned input through the shared cookie-authenticated project transport. */
async function revision(rate = 44100, duration = 0.1) {
  return studioProjects.save({ schema_version: "fluctara.studio-project.v1", title: "Actual source qualification",
    settings: { generator_schema: "audio-generators.v1", generator: "binaural", parameters: { duration_s: duration, sample_rate: rate } },
    source_refs: [] }, crypto.randomUUID(), null, signal());
}

/** Wait on persisted actual state; terminal failure is an error rather than a success substitute. */
async function finished(api: StudioAudioExports, job: StudioAudioExportJob) {
  let current = job;
  for (let attempt = 0; attempt < 100 && (current.state === "queued" || current.state === "running"); attempt++) {
    await new Promise(resolve => setTimeout(resolve, 50));
    current = await api.read(job.operation_id, signal());
  }
  expect(current.state).toBe("succeeded");
  return current;
}

it("retains actual frozen input, typed owned pages, original retries and verified downloaded bytes", async () => {
  const api = new StudioAudioExports(owner), saved = await revision();
  const quality = { format: "wav" as const, bit_depth: 24 as const, cycles: 1 }, key = crypto.randomUUID();
  const initial = await api.submit(saved, quality, key, signal());
  const job = await finished(api, initial);
  expect((await api.submit(saved, quality, key, signal())).operation_id).toBe(initial.operation_id);
  const retained = await ownedStudioExportJobs(api);
  expect(retained.some(row => row.operation_id === initial.operation_id)).toBe(true);
  expect((await api.list(signal(), "f".repeat(32))).jobs).toEqual([]);
  const blob = await api.download(job, signal());
  expect(blob.type).toBe("audio/wav"); expect(blob.size).toBe(job.receipt!.artifact.byte_length);
  expect((await api.cancel(job.operation_id, signal())).state).toBe("succeeded");
  const unguarded = new StudioAudioExports();
  expect((await unguarded.read(job.operation_id, signal())).operation_id).toBe(job.operation_id);
});

it("keeps saved low-rate WAV available while refusing misleading 320 kbps MP3 quality", async () => {
  const api = new StudioAudioExports(owner), saved = await revision(8000);
  await expect(api.submit(saved, { format: "mp3", bit_depth: 24, cycles: 1 },
    crypto.randomUUID(), signal())).rejects.toMatchObject({ status: 422 });
  const job = await finished(api, await api.submit(saved,
    { format: "wav", bit_depth: 24, cycles: 1 }, crypto.randomUUID(), signal()));
  render(<StudioExportPanel owner={owner} revision={saved} disabled={false}/>);
  expect(document.querySelector<HTMLOptionElement>('option[value="mp3"]')?.disabled).toBe(true);
  await expect.element(page.getByRole("button", { name: "Create audio export" })).toBeEnabled();
  await expect(parseStudioAudioExportJob({ ...job, state: "queued", receipt: null,
    manifest: { ...job.manifest, settings: { ...job.manifest.settings, format: "mp3" } } }))
    .rejects.toThrow("cannot preserve 320 kbps");
  expect((await api.download(job, signal())).type).toBe("audio/wav");
});

it("cancels an actual long-running saved export and deliberately creates a fresh terminal attempt", async () => {
  const saved = await revision(44100, 300);
  render(<StudioExportPanel owner={owner} revision={saved} disabled={false}/>);
  const submit = page.getByRole("button", { name: "Create audio export", exact: true });
  await submit.click();
  await expect.element(page.getByRole("button", { name: "Cancel export", exact: true })).toBeVisible();
  await expect.element(submit).toBeDisabled();
  await page.getByRole("button", { name: "Cancel export", exact: true }).click();
  await expect.poll(() => document.querySelector('[role="status"]')?.textContent,
    { timeout: 15000 }).toBe("Export cancelled");
  await expect.element(submit).toBeEnabled();
  await submit.click();
  await expect.element(page.getByRole("button", { name: "Cancel export", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Cancel export", exact: true }).click();
  await expect.poll(() => document.querySelector('[role="status"]')?.textContent,
    { timeout: 15000 }).toBe("Export cancelled");
}, 40000);

it("refuses real foreign identity, missing job and conflicting original intent", async () => {
  const api = new StudioAudioExports(owner), saved = await revision();
  const quality = { format: "wav" as const, bit_depth: 24 as const, cycles: 1 }, key = crypto.randomUUID();
  await finished(api, await api.submit(saved, quality, key, signal()));
  await expect(new StudioAudioExports("foreign").list(signal())).rejects.toMatchObject({ status: 409 });
  await expect(api.read("0".repeat(32), signal())).rejects.toMatchObject({ status: 404 });
  await expect(api.submit(saved, { ...quality, bit_depth: 16 }, key, signal())).rejects.toMatchObject({ status: 409 });
  const cancelled = new AbortController(); cancelled.abort();
  await expect(api.list(cancelled.signal)).rejects.toThrow();
});

it("mounts real saved export controls, retains history and downloads without replacing HTTP success", async () => {
  const saved = await revision();
  const view = render(<StudioExportPanel owner={owner} revision={saved} disabled={false}/>);
  await page.getByLabelText("Format", { exact: true }).selectOptions("flac");
  await page.getByLabelText("Master precision", { exact: true }).selectOptions("16");
  await page.getByRole("button", { name: "Create audio export", exact: true }).click();
  await expect.poll(() => Array.from(document.querySelectorAll('[role="status"]'))
    .some(element => element.textContent === "Export completed"), { timeout: 15000 }).toBe(true);
  await page.getByRole("button", { name: "Download verified audio", exact: true }).click();
  await expect.element(page.getByRole("status").filter({ hasText: "Working on your export request" })).not.toBeInTheDocument();
  view.unmount();
  render(<StudioExportPanel owner={owner} revision={saved} disabled={false}/>);
  await expect.element(page.getByRole("region", { name: "Export history" })).toBeVisible();
});

it("refuses corrupted real permissions, declarations, truncated bytes and altered digests", async () => {
  const api = new StudioAudioExports(owner), saved = await revision();
  const job = await finished(api, await api.submit(saved,
    { format: "wav", bit_depth: 24, cycles: 1 }, crypto.randomUUID(), signal()));
  await expect(api.download({ ...job, state: "queued", receipt: null }, signal()))
    .rejects.toThrow("no completed file");
  const path = "/api/v1/studio/exports/" + job.operation_id;
  for (const permission of [null, {}, { ticket: "", expires_at: 1 },
    { ticket: 42, expires_at: 1 }, { ticket: "owned", expires_at: Date.now(), unknown: true },
    { ticket: "x".repeat(2049), expires_at: 1 }, { ticket: "owned", expires_at: 1 },
    { ticket: "owned", expires_at: "future" }, { ticket: "owned", expires_at: 1.5 }]) {
    const fault = corruptResponse(path + "/download-access", response => corruptJson(response, permission));
    try { await expect(api.download(job, signal())).rejects.toThrow("Invalid or expired"); }
    finally { fault.mockRestore(); }
  }
  for (const failure of ["length", "type", "truncated", "digest"]) {
    const fault = corruptResponse(path + "/download", async response => {
      expect(response.ok).toBe(true);
      const bytes = new Uint8Array(await response.arrayBuffer()), headers = new Headers(response.headers);
      if (failure === "length") headers.set("Content-Length", "0");
      if (failure === "type") headers.set("Content-Type", "audio/mpeg");
      if (failure === "digest") bytes[bytes.length - 1] ^= 1;
      return new Response(failure === "truncated" ? bytes.slice(0, -1) : bytes,
        { status: response.status, headers });
    });
    try { await expect(api.download(job, signal())).rejects.toThrow(
      failure === "truncated" ? "incomplete" : failure === "digest" ? "digest" : "declaration"); }
    finally { fault.mockRestore(); }
  }
  expect((await api.download(job, signal())).size).toBe(job.receipt!.artifact.byte_length);
});

it("refuses altered real job identities, frozen submission input and malformed owned pages", async () => {
  const api = new StudioAudioExports(owner), saved = await revision();
  const settings = { format: "wav" as const, bit_depth: 24 as const, cycles: 1 }, key = crypto.randomUUID();
  const job = await finished(api, await api.submit(saved, settings, key, signal()));
  const path = "/api/v1/studio/exports", operation = "f".repeat(32);
  const altered = { ...job, operation_id: operation, receipt: { ...job.receipt!,
    artifact: { ...job.receipt!.artifact, asset_id: operation, filename: operation + ".wav" } } };
  for (const action of ["read", "cancel"] as const) {
    const fault = corruptResponse(path + "/" + job.operation_id + (action === "cancel" ? "/cancel" : ""),
      response => corruptJson(response, altered));
    try { await expect(api[action](job.operation_id, signal())).rejects.toThrow("identity changed"); }
    finally { fault.mockRestore(); }
  }
  const otherRevision = await revision();
  const otherJob = await finished(api, await api.submit(otherRevision, settings,
    crypto.randomUUID(), signal()));
  const submitFault = corruptResponse(path, response => corruptJson(response, otherJob));
  try { await expect(api.submit(saved, settings, key, signal())).rejects.toThrow("differs from the submitted"); }
  finally { submitFault.mockRestore(); }
  for (const page of [null, {}, { jobs: [], next_cursor: null, unknown: true },
    { jobs: "private", next_cursor: null }, { jobs: Array(101).fill(job), next_cursor: null },
    { jobs: [], next_cursor: 1 }, { jobs: [], next_cursor: "foreign" }]) {
    const fault = corruptResponse(path, response => corruptJson(response, page));
    try { await expect(api.list(signal())).rejects.toThrow("Invalid export library response"); }
    finally { fault.mockRestore(); }
  }
  expect((await api.read(job.operation_id, signal())).receipt).toEqual(job.receipt);
});

it("recovers an uncertain real submission with its original key and gives confirmed retries new keys", async () => {
  const saved = await revision(), keys: string[] = [];
  const actual = window.fetch.bind(window);
  let drop = true;
  vi.spyOn(window, "fetch").mockImplementation(async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input), location.href);
    const response = await actual(input, init);
    if (url.pathname === "/api/v1/studio/exports" && init?.method === "POST") {
      keys.push((JSON.parse(String(init.body)) as { idempotency_key: string }).idempotency_key);
      expect(response.status).toBe(202);
      if (drop) { drop = false; await response.arrayBuffer(); throw new TypeError("Synthetic lost response"); }
    }
    return response;
  });
  const view = render(<StudioExportPanel owner={owner} revision={saved} disabled={false}/>);
  const submit = page.getByRole("button", { name: "Create audio export", exact: true });
  await submit.click();
  await expect.element(page.getByRole("alert").filter({ hasText: "Retry without changing" })).toBeVisible();
  await submit.click();
  await expect.poll(() => document.querySelector('[role="status"]')?.textContent,
    { timeout: 15000 }).toBe("Export completed");
  expect(keys).toHaveLength(2); expect(keys[1]).toBe(keys[0]);
  await submit.click();
  await expect.poll(() => keys.length).toBe(3);
  expect(keys[2]).not.toBe(keys[0]);
  await expect.poll(() => document.querySelector('[role="status"]')?.textContent,
    { timeout: 15000 }).toBe("Export completed");
  view.rerender(<StudioExportPanel owner="foreign" revision={saved} disabled={false}/>);
  await expect.element(page.getByRole("button", { name: "Download verified audio" })).not.toBeInTheDocument();
  await expect.element(page.getByRole("alert", { name: "Export history error" })).toBeVisible();
});

it("pages actual retained jobs, opens original records and recovers page failures", async () => {
  const api = new StudioAudioExports(owner), saved = await revision();
  const jobs = await Promise.all(Array.from({ length: 26 }, () => api.submit(saved,
    { format: "wav", bit_depth: 16, cycles: 1 }, crypto.randomUUID(), signal())));
  await Promise.all(jobs.map(job => api.cancel(job.operation_id, signal())));
  const total = (await ownedStudioExportJobs(api)).length;
  let opened: StudioAudioExportJob | null = null;
  const view = render(<StudioExportHistory api={api} changed="original" onOpen={job => { opened = job; }}/>);
  const rows = page.getByRole("region", { name: "Export history" }).getByRole("listitem");
  await expect.poll(() => document.querySelectorAll('section[aria-label="Export history"] li').length).toBe(25);
  await rows.first().getByRole("button").click();
  expect(opened).not.toBeNull();
  const failure = corruptResponse("/api/v1/studio/exports", response => corruptJson(response, null));
  await page.getByRole("button", { name: "Load more exports" }).click();
  await expect.element(page.getByRole("alert", { name: "Export history error" }))
    .toHaveTextContent("Could not load more exports. Retry this page.");
  failure.mockRestore();
  await page.getByRole("button", { name: "Load more exports" }).click();
  await expect.poll(() => document.querySelectorAll('section[aria-label="Export history"] li').length > 25).toBe(true);
  for (let index = 0; index < 16 && document.querySelectorAll('section[aria-label="Export history"] li').length < total; index++) {
    const before = document.querySelectorAll('section[aria-label="Export history"] li').length;
    await page.getByRole("button", { name: "Load more exports" }).click();
    await expect.poll(() => document.querySelectorAll('section[aria-label="Export history"] li').length).toBeGreaterThan(before);
  }
  expect(document.querySelectorAll('section[aria-label="Export history"] li').length).toBe(total);
  await expect.element(page.getByRole("button", { name: "Load more exports" })).not.toBeInTheDocument();
  await page.getByRole("button", { name: "Refresh export history" }).click();
  await expect.poll(() => document.querySelectorAll('section[aria-label="Export history"] li').length).toBe(25);
  await commands.selectCymaticsAccount(1);
  await page.getByRole("button", { name: "Load more exports" }).click();
  await expect.element(page.getByRole("alert", { name: "Export history error" }))
    .toHaveTextContent("saved revision or export state changed");
  await commands.selectCymaticsAccount(0);
  const initialFailure = corruptResponse("/api/v1/studio/exports", response => corruptJson(response, null));
  view.rerender(<StudioExportHistory api={api} changed="negative-response" onOpen={job => { opened = job; }}/>);
  await expect.element(page.getByRole("alert", { name: "Export history error" }))
    .toHaveTextContent("Could not load your export history.");
  initialFailure.mockRestore();
  await page.getByRole("button", { name: "Refresh export history" }).click();
  await expect.element(page.getByRole("alert", { name: "Export history error" })).not.toBeInTheDocument();
}, 60000);

it.each([401, 403, 404, 409, 429, 503, 500])("uses authored caller-safe wording for status %i", status => {
  const error = new StudioAudioExportError(status);
  expect(error.status).toBe(status); expect(error.message).not.toContain("Traceback");
});
