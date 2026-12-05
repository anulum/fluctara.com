// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Project library caller-text and actual HTTP qualification
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, expect, it } from "vitest";
import { commands, page } from "vitest/browser";
import { StudioProjectLibrary } from "../src/components/studio/StudioProjectLibrary";
import { studioProjects, type PortableStudioProject } from "../src/lib/studio-projects";
import timelineFixture from "./fixtures/studio-timeline.json";

beforeEach(async () => { await commands.selectCymaticsAccount(2); });
afterEach(async () => { cleanup(); await commands.projectTransport("pass"); });
/** Upload through the actual file input, including browser File.text and digest validation. */
async function upload(value: string): Promise<void> {
  const input = document.querySelector<HTMLInputElement>('input[type="file"]')!;
  const transfer = new DataTransfer(); transfer.items.add(new File([value], "project.json", { type: "application/json" }));
  input.files = transfer.files;
  await act(async () => { input.dispatchEvent(new Event("change", { bubbles: true })); });
}
/** Construct an exact digest for adversarial portable input, never a server response. */
async function portable(content: string): Promise<PortableStudioProject> {
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(content));
  return { schema_version: "fluctara.studio-export.v2", content_json: content, sha256: Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, "0")).join("") };
}
it("hides genuine catalogue network and HTML parser diagnostics and refreshes successfully", async () => {
  await commands.projectTransport("abort");
  render(<StudioProjectLibrary onDirty={() => {}}/>);
  await expect.poll(() => document.querySelector('[role="alert"]')?.textContent, { timeout: 5000 }).toBe("Could not load projects.");
  cleanup();
  await commands.projectTransport("html"); render(<StudioProjectLibrary onDirty={() => {}}/>);
  await expect.poll(() => document.querySelector('[role="alert"]')?.textContent, { timeout: 5000 }).toBe("Could not load projects.");
  await commands.projectTransport("pass"); await page.getByRole("button", { name: "Refresh projects" }).click();
  await expect.element(page.getByRole("alert")).not.toBeInTheDocument();
});
it("refuses malformed outer and hash-correct inner JSON without writing, then imports real content", async () => {
  const signal = new AbortController().signal;
  const saved = await studioProjects.save({ schema_version: "fluctara.studio-project.v1", title: "Real project refusal recovery", settings: { generator_schema: "audio-generators.v1", generator: "binaural", parameters: { duration_s: 4 } }, source_refs: [] }, crypto.randomUUID(), null, signal);
  const exported = await studioProjects.export(saved, signal);
  const before = await studioProjects.list(signal);
  render(<StudioProjectLibrary onDirty={() => {}}/>);
  await expect.element(page.getByRole("button", { name: saved.content.title + " · revision 1" })).toBeVisible();
  await upload('{"private-parser-marker":');
  await expect.poll(() => document.querySelector('[role="alert"]')?.textContent, { timeout: 5000 }).toBe("Project operation failed.");
  await upload(JSON.stringify(await portable('{"private-inner-marker":')));
  await expect.poll(() => document.querySelector('[role="alert"]')?.textContent, { timeout: 5000 }).toBe("Project operation failed.");
  expect(await studioProjects.list(signal)).toEqual(before);
  await upload(JSON.stringify({ ...exported, sha256: "0".repeat(64) }));
  await expect.poll(() => document.querySelector('[role="alert"]')?.textContent, { timeout: 5000 }).toBe("Project content does not match its digest.");
  await upload(JSON.stringify(exported));
  await expect.element(page.getByRole("textbox", { name: "Project title" })).toHaveValue(saved.content.title);
  expect((await studioProjects.list(signal)).length).toBe(before.length + 1);
  await commands.projectTransport("abort");
  await page.getByRole("button", { name: "Duplicate project", exact: true }).click();
  await expect.poll(() => document.querySelector('[role="alert"]')?.textContent, { timeout: 5000 }).toBe("Project operation failed.");
  await expect.element(page.getByRole("textbox", { name: "Project title" })).toHaveValue(saved.content.title);
  await commands.projectTransport("pass");
  await page.getByRole("button", { name: "Duplicate project", exact: true }).click();
  // Same 5 s bound as the other real-backend round trips in this file. The
  // default poll is 1 s, which the export-plus-import pair can outlast.
  await expect.poll(async () => (await studioProjects.list(signal)).length, { timeout: 5000 }).toBe(before.length + 2);
});
it("preserves typed timeline and workspace refusals and actual signed-out HTTP status", async () => {
  const saved = await studioProjects.save({ schema_version: "fluctara.studio-project.v1", title: "Typed refusal owner", settings: { generator_schema: "audio-generators.v1", generator: "binaural", parameters: { duration_s: 4 } }, source_refs: [] }, crypto.randomUUID(), null, new AbortController().signal);
  render(<StudioProjectLibrary onDirty={() => {}}/>);
  await expect.element(page.getByRole("button", { name: saved.content.title + " · revision 1" })).toBeVisible();
  await upload(JSON.stringify(await portable(JSON.stringify({ ...timelineFixture, sample_rate_hz: 7 }))));
  await expect.poll(() => document.querySelector('[role="alert"]')?.textContent, { timeout: 5000 }).toBe("Unsupported timeline version or sample rate.");
  const content = { schema_version: "fluctara.studio-project.v1", title: "Invalid reference", settings: { generator_schema: "audio-generators.v1", generator: "binaural", parameters: { duration_s: 4 } }, source_refs: [{}] };
  await upload(JSON.stringify({ ...await portable(JSON.stringify(content)), schema_version: "fluctara.studio-export.v1" }));
  await expect.poll(() => document.querySelector('[role="alert"]')?.textContent, { timeout: 5000 }).toBe("Invalid workspace contract fields.");
  await upload(JSON.stringify({ ...await portable(JSON.stringify({ ...content, title: 5, source_refs: [] })), schema_version: "fluctara.studio-export.v1" }));
  await expect.poll(() => document.querySelector('[role="alert"]')?.textContent, { timeout: 5000 }).toBe("Unsupported project document.");
  await commands.clearProjectCookies();
  await page.getByRole("button", { name: "Refresh projects" }).click();
  await expect.poll(() => document.querySelector('[role="alert"]')?.textContent, { timeout: 5000 }).toBe("Sign in again to access your projects.");
});
