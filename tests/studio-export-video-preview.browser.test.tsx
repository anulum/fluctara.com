// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Actual verified audiovisual preview lifecycle
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { commands, page } from "vitest/browser";
import { StudioExportVideoPreview } from "../src/components/studio/StudioExportVideoPreview";
import { StudioAudioExports } from "../src/lib/studio-export-client";
import type { StudioAudioExportJob } from "../src/lib/studio-export-contract";
import { studioProjects } from "../src/lib/studio-projects";
import { ownedStudioExportJobs } from "./studio-export-browser-fixtures";
import { HANGING_STEP_MS } from "../config/test/limits";

let owner = "", job!: StudioAudioExportJob, api!: StudioAudioExports;
const signal = () => new AbortController().signal;

beforeAll(async () => {
  owner = (await commands.selectCymaticsAccount(0)).id; api = new StudioAudioExports(owner);
  const saved = await studioProjects.save({ schema_version: "fluctara.studio-project.v1", title: "Original verified preview",
    settings: { generator_schema: "audio-generators.v1", generator: "binaural", parameters: { duration_s: 0.1, sample_rate: 44100 } },
    source_refs: [] }, crypto.randomUUID(), null, signal());
  const capability = await api.audiovisualCapabilities(signal());
  expect(capability.available).toBe(true);
  job = await api.submit(saved, { format: "audiovisual", bit_depth: 24, cycles: 1, video: {
    width: 640, height: 360, frame_rate: { numerator: 30000, denominator: 1001 },
    scenes: [{ start_audio_frame: 0, figure: capability.figures[0].id, seed: 42 }],
  } }, crypto.randomUUID(), signal());
  const deadline = Date.now() + HANGING_STEP_MS;
  while ((job.state === "queued" || job.state === "running") && Date.now() < deadline) {
    await new Promise(resolve => setTimeout(resolve, 50)); job = await api.read(job.operation_id, signal());
  }
  expect(job.state).toBe("succeeded");
});
beforeEach(async () => { await commands.selectCymaticsAccount(0); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

/** Wait for an actual verified Blob preview; no successful transport or media is replaced. */
async function load() {
  await page.getByRole("button", { name: "Load verified video preview", exact: true }).click();
  await expect.poll(() => document.querySelector("video")?.src.startsWith("blob:")).toBe(true);
  return document.querySelector("video")!;
}

it("loads and reloads original verified media without autoplay, then releases every owned URL", async () => {
  const revoked = vi.spyOn(URL, "revokeObjectURL");
  const view = render(<StudioExportVideoPreview api={api} job={job}/>);
  expect(view.container).toHaveTextContent("The ZIP includes saved project settings and annotations; review them before sharing.");
  const first = await load(), originalUrls = [first.poster, first.src];
  expect(first.controls).toBe(true); expect(first.muted).toBe(true);
  expect(first.autoplay).toBe(false); expect(first.paused).toBe(true); expect(first.preload).toBe("none");
  first.muted = false;
  await page.getByRole("button", { name: "Reload verified video preview", exact: true }).click();
  await expect.poll(() => {
    const value = document.querySelector("video")?.src;
    return value !== undefined && value !== originalUrls[1];
  }).toBe(true);
  const current = document.querySelector("video")!, currentUrls = [current.poster, current.src];
  expect(current.muted).toBe(true); expect(current.paused).toBe(true);
  for (const url of originalUrls) expect(revoked).toHaveBeenCalledWith(url);
  act(() => { current.dispatchEvent(new Event("error")); });
  await expect.element(page.getByRole("alert")).toHaveTextContent("This browser could not play the verified preview.");
  await expect.element(page.getByRole("link", { name: "Open motionless poster" })).toBeVisible();
  const own = (await ownedStudioExportJobs(api)).filter(row => row.manifest.project_id === job.manifest.project_id);
  expect(own).toHaveLength(1);
  view.unmount();
  for (const url of currentUrls) expect(revoked).toHaveBeenCalledWith(url);
});

it("retains the caller-safe actual account refusal without rendering former private assets", async () => {
  await commands.selectCymaticsAccount(1);
  render(<StudioExportVideoPreview api={api} job={job}/>);
  await page.getByRole("button", { name: "Load verified video preview", exact: true }).click();
  await expect.element(page.getByRole("alert")).toHaveTextContent("The saved revision or export state changed. Review the original job.");
  expect(document.querySelector("video")).toBeNull();
});

it("stops an actually playing native preview and releases its source on unmount", async () => {
  const view = render(<StudioExportVideoPreview api={api} job={job}/>);
  const video = await load();
  await video.play();
  expect(video.paused).toBe(false); expect(video.muted).toBe(true);
  view.unmount();
  expect(video.paused).toBe(true);
  expect(video.hasAttribute("src")).toBe(false);
  expect(video.readyState).toBe(0);
});

it("refuses an altered actual download before any preview URL is created", async () => {
  const actual = window.fetch.bind(window), created = vi.spyOn(URL, "createObjectURL");
  vi.spyOn(window, "fetch").mockImplementation(async (input, init) => {
    const response = await actual(input, init);
    const url = new URL(input instanceof Request ? input.url : String(input), location.href);
    if (url.pathname !== `/api/v1/studio/exports/${job.operation_id}/download`) return response;
    expect(response.ok).toBe(true);
    const bytes = new Uint8Array(await response.arrayBuffer()); bytes[0] ^= 1;
    return new Response(bytes, { status: response.status, headers: response.headers });
  });
  render(<StudioExportVideoPreview api={api} job={job}/>);
  await page.getByRole("button", { name: "Load verified video preview", exact: true }).click();
  await expect.element(page.getByRole("alert")).toHaveTextContent("The original video preview could not be verified.");
  expect(created).not.toHaveBeenCalled(); expect(document.querySelector("video")).toBeNull();
});

it.each([1, 2])("releases partial allocation %i and keeps the prior valid preview after a failed reload", async failAt => {
  const view = render(<StudioExportVideoPreview api={api} job={job}/>);
  const video = await load(), originalUrls = [video.poster, video.src];
  const actual = URL.createObjectURL.bind(URL), revoked = vi.spyOn(URL, "revokeObjectURL");
  const partial: string[] = []; let calls = 0;
  vi.spyOn(URL, "createObjectURL").mockImplementation(value => {
    if (++calls === failAt) throw new Error("Deliberate private allocator fault");
    const url = actual(value); partial.push(url); return url;
  });
  await page.getByRole("button", { name: "Reload verified video preview", exact: true }).click();
  await expect.element(page.getByRole("alert")).toHaveTextContent("The original video preview could not be verified.");
  expect(document.body.textContent).not.toContain("private allocator fault");
  expect(document.querySelector("video")?.src).toBe(originalUrls[1]);
  for (const url of partial) expect(revoked).toHaveBeenCalledWith(url);
  for (const url of originalUrls) expect(revoked).not.toHaveBeenCalledWith(url);
  view.unmount();
  for (const url of originalUrls) expect(revoked).toHaveBeenCalledWith(url);
});

it("owns one synchronous action and fences a held real response after unmount", async () => {
  const actual = window.fetch.bind(window), created = vi.spyOn(URL, "createObjectURL");
  let release!: () => void, arrived!: () => void, count = 0, delivered = false;
  const gate = new Promise<void>(resolve => { release = resolve; });
  const ready = new Promise<void>(resolve => { arrived = resolve; });
  vi.spyOn(window, "fetch").mockImplementation(async (input, init) => {
    const response = await actual(input, init);
    const url = new URL(input instanceof Request ? input.url : String(input), location.href);
    if (url.pathname === `/api/v1/studio/exports/${job.operation_id}/download-access`) {
      expect(response.ok).toBe(true); count++; arrived(); await gate; delivered = true;
    }
    return response;
  });
  const view = render(<StudioExportVideoPreview api={api} job={job}/>);
  try {
    const button = document.querySelector("button")!;
    act(() => { button.click(); button.click(); });
    await ready; expect(count).toBe(1);
    await commands.selectCymaticsAccount(1);
    view.unmount(); release();
    await expect.poll(() => delivered).toBe(true);
    await commands.selectCymaticsAccount(0); await api.list(signal());
    expect(created).not.toHaveBeenCalled(); expect(document.querySelector("video")).toBeNull();
  } finally { release(); }
});
