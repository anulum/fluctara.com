// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Dedicated portable experience source qualification
import { cleanup, render } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, expect, it } from "vitest";
import { commands, page } from "vitest/browser";
import { ExperienceBundleWorkspace } from "../src/components/studio/ExperienceBundleWorkspace";
import { studioProjects } from "../src/lib/studio-projects";
import ExperiencePage from "../src/app/studio/experience/page";
import vectorText from "./fixtures/experience-bundles.json?raw";
import { nativeExperience, nativeExperienceJob, type ExperienceBrowserFixture } from "./experience-bundle-browser-fixtures";
let fixture: ExperienceBrowserFixture;
beforeAll(async () => { const user = await commands.selectCymaticsAccount(1); fixture = await nativeExperience(user.id); }, 30000);
beforeEach(async () => { await commands.selectCymaticsAccount(1); });
afterEach(() => { cleanup(); });
const cacheKey = "fluctara.experience-issuer-pins.v1";
const profiles: { archives: { archive_b64: string; format: string; projection: string; timeline: boolean; project_json: string }[] } = JSON.parse(vectorText);
/** Use the real FileReader only to transfer this owned native file to the offline driver. */
async function fileBase64(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("The owned original fixture could not be read"));
    reader.onload = () => { if (typeof reader.result !== "string") reject(new Error("The original file was not encoded")); else resolve(reader.result.split(",")[1]); };
    reader.readAsDataURL(file);
  });
}

it("opens original file input without autosave, starts only deliberate native playback and saves independently", async () => {
  const before = await studioProjects.list(new AbortController().signal);
  render(<ExperienceBundleWorkspace owner={fixture.owner}/>);
  const input = page.getByLabelText("Experience ZIP file");
  await input.upload(new File([fixture.file], "original.zip", { type: "application/zip" }));
  await expect.element(page.getByRole("heading", { name: fixture.archive.content.title })).toBeVisible();
  const audio = document.querySelector("audio")!;
  expect(audio.autoplay).toBe(false); expect(audio.paused).toBe(true);
  await new Promise(resolve => setTimeout(resolve, 1050));
  expect((await studioProjects.list(new AbortController().signal)).length).toBe(before.length);
  await audio.play(); await expect.poll(() => audio.currentTime).toBeGreaterThan(0);
  const save = page.getByRole("button", { name: "Verify references and save as a new project" });
  await expect.element(save).toBeEnabled(); await save.click();
  await expect.element(page.getByRole("status").filter({ hasText: "Saved independent project" })).toBeVisible();
  const after = await studioProjects.list(new AbortController().signal);
  expect(after.length).toBe(before.length + 1); expect(after[0].sha256).toBe(fixture.archive.portable.sha256);
  await page.getByRole("button", { name: "Close local experience" }).click();
  expect(audio.paused).toBe(true); expect(document.querySelector("audio")).toBeNull();
  await expect.element(input).toHaveFocus();
}, 20000);

it("keeps the verified previous workspace on invalid replacement and can open while signed out", async () => {
  await commands.clearExperienceCookies();
  render(<ExperienceBundleWorkspace owner={null}/>);
  const input = page.getByLabelText("Experience ZIP file");
  await input.upload(new File([fixture.file], "original.zip", { type: "application/zip" }));
  await expect.element(page.getByRole("heading", { name: fixture.archive.content.title })).toBeVisible();
  expect(document.querySelector("audio")?.paused).toBe(true);
  await expect.element(page.getByRole("button", { name: "Verify references and save as a new project" })).toBeDisabled();
  await input.upload(new File(["incomplete original file"], "broken.zip", { type: "application/zip" }));
  await expect.element(page.getByRole("alert")).toBeVisible();
  await expect.element(page.getByRole("heading", { name: fixture.archive.content.title })).toBeVisible();
  await page.getByRole("button", { name: "Close local experience" }).click();
  expect(document.querySelector("audio")).toBeNull();
});

it("remounts the real page and stops local media when genuine cookie identity resolves", async () => {
  await commands.holdCymaticsResponse("experience-auth", "experience-page-identity");
  const mounted = render(<ExperiencePage/>);
  try {
    expect(await commands.waitCymaticsResponse("experience-page-identity")).toBe(200);
    await page.getByLabelText("Experience ZIP file").upload(new File([fixture.file], "original.zip", { type: "application/zip" }));
    await expect.element(page.getByRole("heading", { name: fixture.archive.content.title })).toBeVisible();
    const audio = document.querySelector("audio")!;
    await audio.play(); await expect.poll(() => audio.currentTime).toBeGreaterThan(0);
    await commands.releaseCymaticsResponse("experience-page-identity");
    await expect.poll(() => document.querySelector("audio")).toBeNull();
    expect(audio.paused).toBe(true);
    await expect.element(page.getByRole("heading", { name: "Open a portable experience" })).toBeVisible();
  } finally {
    await commands.releaseCymaticsResponse("experience-page-identity");
    mounted.unmount();
  }
});

it("recovers corrupt pins only through current connected authority and refuses them offline", async () => {
  await commands.holdCymaticsResponse("experience-capabilities", "initial-workspace-pins");
  render(<ExperienceBundleWorkspace owner={fixture.owner}/>);
  try {
    expect(await commands.waitCymaticsResponse("initial-workspace-pins")).toBe(200);
    localStorage.setItem(cacheKey, "{");
    const input = page.getByLabelText("Experience ZIP file");
    await input.upload(new File([fixture.file], "original.zip", { type: "application/zip" }));
    await expect.element(page.getByRole("heading", { name: fixture.archive.content.title })).toBeVisible();
    await commands.releaseCymaticsResponse("initial-workspace-pins");
    await expect.element(page.getByRole("button", { name: "Verify references and save as a new project" })).toBeEnabled();
    const connectedPins = localStorage.getItem(cacheKey);
    expect(connectedPins).not.toBe("{");
    localStorage.setItem(cacheKey, "{");
    try {
      const offline = await commands.inspectExperienceOffline(await fileBase64(fixture.file));
      expect(offline).toEqual({ offline: true, saveDisabled: true, audioPaused: true, errorVisible: true });
    } finally { if (connectedPins !== null) localStorage.setItem(cacheKey, connectedPins); }
    await input.upload([]);
    await expect.element(page.getByRole("heading", { name: fixture.archive.content.title })).toBeVisible();
  } finally { await commands.releaseCymaticsResponse("initial-workspace-pins"); }
});

it("refuses corrupt retained trust when signed out without retrieving replacement keys", async () => {
  const retained = localStorage.getItem(cacheKey);
  await commands.clearExperienceCookies(); localStorage.setItem(cacheKey, "{");
  try {
    render(<ExperienceBundleWorkspace owner={null}/>);
    await page.getByLabelText("Experience ZIP file").upload(new File([fixture.file], "original.zip", { type: "application/zip" }));
    await expect.element(page.getByRole("alert")).toBeVisible();
    expect(document.querySelector("audio")).toBeNull();
  } finally { if (retained !== null) localStorage.setItem(cacheKey, retained); }
});

it("discloses unsupported file versions and incomplete media using only authored refusal text", async () => {
  render(<ExperienceBundleWorkspace owner={null}/>);
  const input = page.getByLabelText("Experience ZIP file"), raw = new Uint8Array(await fixture.file.arrayBuffer());
  const future = raw.slice(), view = new DataView(future.buffer), directory = view.getUint32(future.length - 6, true), size = view.getUint32(directory + 24, true);
  const envelope = new TextDecoder().decode(future.slice(43, 43 + size)).replace("fluctara.experience-bundle.v1", "fluctara.experience-bundle.v9");
  future.set(new TextEncoder().encode(envelope), 43);
  await input.upload(new File([future], "future.zip", { type: "application/zip" }));
  await expect.element(page.getByRole("alert")).toHaveTextContent("Unsupported experience file version");
  const incomplete = raw.slice(), footer = new DataView(incomplete.buffer);
  footer.setUint16(incomplete.length - 14, 10, true); footer.setUint16(incomplete.length - 12, 10, true);
  await input.upload(new File([incomplete], "incomplete.zip", { type: "application/zip" }));
  await expect.element(page.getByRole("alert")).toHaveTextContent("missing or unsupported media roles");
  expect(document.querySelector("audio")).toBeNull();
});

it("preserves genuine account consistency errors during key loading and deliberate save", async () => {
  const other = await commands.selectCymaticsAccount(3); await commands.selectCymaticsAccount(1);
  const retained = localStorage.getItem(cacheKey); localStorage.removeItem(cacheKey);
  const wrong = render(<ExperienceBundleWorkspace owner={other.id}/>);
  try {
    await page.getByLabelText("Experience ZIP file").upload(new File([fixture.file], "original.zip", { type: "application/zip" }));
    await expect.element(page.getByRole("alert")).toHaveTextContent("retry identity changed");
  } finally { wrong.unmount(); if (retained !== null) localStorage.setItem(cacheKey, retained); }
  render(<ExperienceBundleWorkspace owner={fixture.owner}/>);
  await page.getByLabelText("Experience ZIP file").upload(new File([fixture.file], "original.zip", { type: "application/zip" }));
  const save = page.getByRole("button", { name: "Verify references and save as a new project" });
  await expect.element(save).toBeEnabled(); await commands.selectCymaticsAccount(3);
  try { await save.click(); await expect.element(page.getByRole("alert")).toHaveTextContent("retry identity changed"); }
  finally { await commands.selectCymaticsAccount(1); }
});

it("closes an in-flight local open without a late workspace or lost previous media custody", async () => {
  render(<ExperienceBundleWorkspace owner={fixture.owner}/>);
  const input = page.getByLabelText("Experience ZIP file");
  await input.upload(new File([fixture.file], "original.zip", { type: "application/zip" }));
  await expect.element(page.getByRole("heading", { name: fixture.archive.content.title })).toBeVisible();
  localStorage.removeItem(cacheKey);
  await commands.holdCymaticsResponse("experience-capabilities", "pending-local-open");
  try {
    await input.upload(new File([fixture.file], "replacement.zip", { type: "application/zip" }));
    expect(await commands.waitCymaticsResponse("pending-local-open")).toBe(200);
    await page.getByRole("button", { name: "Close local experience" }).click();
    await commands.releaseCymaticsResponse("pending-local-open");
    await expect.element(input).toBeEnabled();
    expect(document.querySelector("audio")).toBeNull();
    expect(document.querySelector('[role="alert"]')).toBeNull();
  } finally { await commands.releaseCymaticsResponse("pending-local-open"); await fixture.api.capabilities(new AbortController().signal); }
});

it("handles real capability transport refusal and aborted capability custody", async () => {
  await commands.failExperienceTransport("capabilities", true);
  try {
    const mounted = render(<ExperienceBundleWorkspace owner={fixture.owner}/>);
    await expect.element(page.getByRole("alert")).toBeVisible(); mounted.unmount();
  } finally { await commands.failExperienceTransport("capabilities", false); }
  await commands.holdCymaticsResponse("experience-capabilities", "abandoned-capability");
  const mounted = render(<ExperienceBundleWorkspace owner={fixture.owner}/>);
  try { expect(await commands.waitCymaticsResponse("abandoned-capability")).toBe(200); mounted.unmount(); }
  finally { await commands.releaseCymaticsResponse("abandoned-capability"); mounted.unmount(); }
});

it("keeps the same save identity across genuine wrong-operation refusal and an uncertain committed response", async () => {
  const file = await fixture.api.export(fixture.job.operation_id, "teaching", [], new AbortController().signal);
  const other = await studioProjects.save({ ...fixture.archive.content, title: "Different original native project" }, crypto.randomUUID(), null, new AbortController().signal);
  render(<ExperienceBundleWorkspace owner={fixture.owner}/>);
  const input = page.getByLabelText("Experience ZIP file");
  await input.upload(new File([file], "original.zip", { type: "application/zip" }));
  const save = page.getByRole("button", { name: "Verify references and save as a new project" });
  await expect.element(save).toBeEnabled();
  await commands.misrouteExperienceSave(other.project_id);
  try { await save.click(); await expect.element(page.getByRole("alert")).toBeVisible(); }
  finally { await commands.misrouteExperienceSave(null); }
  const before = (await studioProjects.list(new AbortController().signal)).length;
  await commands.holdCymaticsResponse("experience-import", "uncertain-save");
  try {
    await save.click(); expect(await commands.waitCymaticsResponse("uncertain-save")).toBe(201);
    await page.getByRole("button", { name: "Close local experience" }).click();
    await commands.releaseCymaticsResponse("uncertain-save");
    expect(document.querySelector("audio")).toBeNull();
    await input.upload(new File([file], "original.zip", { type: "application/zip" }));
    await expect.element(save).toBeEnabled(); await save.click();
    await expect.element(page.getByRole("status").filter({ hasText: "Saved independent project" })).toBeVisible();
    expect((await studioProjects.list(new AbortController().signal)).length).toBe(before + 1);
  } finally { await commands.releaseCymaticsResponse("uncertain-save"); }
}, 30000);

it("shows genuine original companions without retrieving paid bytes", async () => {
  await commands.seedExperiencePurchases(fixture.owner, 1);
  const choices = (await fixture.api.references(new AbortController().signal)).references;
  const source = choices.find(item => item.kind === "workspace")!, purchase = choices.find(item => item.kind === "purchase")!;
  if (purchase.kind !== "purchase") throw new Error("The original account-claimed purchase was not offered");
  const file = await fixture.api.export(fixture.job.operation_id, "private", [source, { kind: "purchase", purchase_id: purchase.purchase_id, asset_id: purchase.asset.asset_id }], new AbortController().signal);
  render(<ExperienceBundleWorkspace owner={fixture.owner}/>);
  await page.getByLabelText("Experience ZIP file").upload(new File([file], "companions.zip", { type: "application/zip" }));
  await expect.element(page.getByRole("region", { name: "Reference companions" })).toBeVisible();
  await expect.element(page.getByText(`Purchase ${purchase.purchase_id}:`, { exact: false })).toBeVisible();
  expect(document.querySelector("audio")?.paused).toBe(true);
}, 30000);

it("shows native timeline/AV profile metadata and actual decoder refusals without a codec-success claim", async () => {
  render(<ExperienceBundleWorkspace owner={null}/>);
  const input = page.getByLabelText("Experience ZIP file");
  const timeline = profiles.archives.find(row => row.timeline && row.projection === "teaching" && JSON.parse(JSON.parse(row.project_json).content_json).markers.length)!;
  for (const row of [timeline, ...["flac", "mp3", "audiovisual"].map(format => profiles.archives.find(item => item.format === format)!)]) {
    const raw = Uint8Array.from(atob(row.archive_b64), character => character.charCodeAt(0));
    await input.upload(new File([raw], "native-profile.zip", { type: "application/zip" }));
    const content = JSON.parse(JSON.parse(row.project_json).content_json);
    await expect.element(page.getByRole("heading", { name: content.title })).toBeVisible();
    const audio = document.querySelector("audio")!;
    await expect(audio.play()).rejects.toThrow();
    await expect.element(page.getByRole("alert")).toBeVisible();
    if (row === timeline) await expect.element(page.getByRole("region", { name: "Original timeline" })).toBeVisible();
    if (row.format === "audiovisual") {
      await expect.element(page.getByRole("link", { name: "Open motionless poster" })).toBeVisible();
      const video = document.querySelector("video")!; expect(video.muted).toBe(true);
      await expect(video.play()).rejects.toThrow();
      await expect.poll(() => video.error?.code ?? 0).toBeGreaterThan(0);
      await expect.element(page.getByRole("alert")).toHaveTextContent("This browser could not decode the original");
    }
    await page.getByRole("button", { name: "Close local experience" }).click();
    expect(document.querySelector("audio")).toBeNull();
  }
});


it.each(["flac", "mp3", "audiovisual"] as const)("manually decodes the actual native %s file without implicit output", async format => {
  const original = await nativeExperienceJob(fixture.owner, { format, duration_s: 0.2, title: `Actual native ${format} experience` });
  const file = await original.api.export(original.job.operation_id, "private", [], new AbortController().signal);
  render(<ExperienceBundleWorkspace owner={fixture.owner}/>);
  await page.getByLabelText("Experience ZIP file").upload(new File([file], `native-${format}.zip`, { type: "application/zip" }));
  await expect.element(page.getByRole("heading", { name: `Actual native ${format} experience` })).toBeVisible();
  const audio = document.querySelector("audio")!;
  expect(audio.paused).toBe(true); expect(audio.autoplay).toBe(false);
  await audio.play(); await expect.poll(() => audio.currentTime).toBeGreaterThan(0); audio.pause();
  if (format === "audiovisual") {
    const video = document.querySelector("video")!;
    expect(video.paused).toBe(true); expect(video.autoplay).toBe(false); expect(video.muted).toBe(true);
    const poster = new Image(); poster.src = video.poster; await poster.decode();
    expect([poster.naturalWidth, poster.naturalHeight]).toEqual([640, 360]);
    await video.play(); await expect.poll(() => video.currentTime).toBeGreaterThan(0);
    expect(video.videoWidth).toBe(640); expect(video.videoHeight).toBe(360);
    video.pause();
  }
  await page.getByRole("button", { name: "Close local experience" }).click();
  expect(audio.paused).toBe(true); expect(document.querySelector("audio,video")).toBeNull();
}, 30000);
