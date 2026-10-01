// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Real browser workspace audio-result custody and invalid editing
import { cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { commands, page } from "vitest/browser";
import { cymaticsApi } from "@/lib/cymatics/client";
import { cymaticsMessages } from "@/lib/cymatics/messages";
import { localTone } from "../../../tests/cymatics-browser";
import { Workspace } from "./Workspace";
import { startTransition, Suspense, use, useState } from "react";

const m = cymaticsMessages("en");
const input = (name: string) => page.getByLabelText(name, { exact: true });
const button = (name: string) => page.getByRole("button", { name, exact: true });
const replay = () => page.getByRole("link", { name: m.json, exact: true });

beforeEach(async () => {
  await commands.selectCymaticsAccount(0);
  await cymaticsApi.remove(new AbortController().signal);
});
afterEach(async () => { cleanup(); vi.restoreAllMocks(); await commands.failCymaticsWorkspaceRead(false); });

/** Mount the production workspace and wait for actual catalogue and owner SQL reads. */
async function openWorkspace() {
  render(<Workspace m={m} />);
  await expect.element(button(m.render)).toBeEnabled();
  await input(m.width).fill("32"); await input(m.height).fill("16");
}

it("discards an actual observed image while a suspended transition owns a pending manual render", async () => {
  const transport = vi.spyOn(globalThis, "fetch");
  function AwaitResponse({ response }: { response: Promise<PromiseSettledResult<Response>[]> }) { use(response); return null; }
  function Owner() {
    const [pending, setPending] = useState<Promise<PromiseSettledResult<Response>[]> | null>(null);
    return <Suspense fallback={<p>Waiting for manual image</p>}>
      <Workspace m={m} />{pending && <AwaitResponse response={pending} />}
      <button onClick={() => startTransition(() => {
        document.querySelector("form")!.requestSubmit();
        const index = transport.mock.calls.findLastIndex(([url]) => String(url).endsWith("/api/v1/cymatics/images"));
        const result = transport.mock.results[index];
        if (result.type !== "return") throw new Error("Actual manual image fetch did not return its response promise");
        setPending(Promise.allSettled([result.value]));
      })}>Render during pending transition</button>
    </Suspense>;
  }
  render(<Owner />);
  await expect.element(button(m.render)).toBeEnabled();
  await input(m.width).fill("32"); await input(m.height).fill("16");
  await input(m.kind).selectOptions("spectrum");
  await button(m.render).click(); await expect.element(replay()).toBeVisible();
  const original = await (await fetch((replay().element() as HTMLAnchorElement).href)).json();
  const previous = (replay().element() as HTMLAnchorElement).href;
  await input(m.audioFile).upload(localTone(440)); await button(m.play).click();
  await expect.poll(() => document.querySelector("audio")!.currentTime).toBeGreaterThan(0);
  await commands.holdCymaticsResponse("images");
  try {
    await input(m.consent).click(); expect(await commands.waitCymaticsResponse()).toBe(200);
    const observedIndex = transport.mock.calls.findLastIndex(([url]) => String(url).endsWith("/api/v1/cymatics/images"));
    const observed = transport.mock.results[observedIndex].value;
    await commands.holdCymaticsResponse("images", "manual");
    await button("Render during pending transition").click();
    expect(await commands.waitCymaticsResponse("manual")).toBe(200);
    expect(await commands.releaseCymaticsResponse()).toEqual({ status: 200, delivered: true });
    await expect(observed).rejects.toHaveProperty("name", "AbortError");
    await expect.element(replay()).toHaveAttribute("href", previous);
    expect(await (await fetch(previous)).json()).toEqual(original);
    await commands.releaseCymaticsResponse("manual");
    await expect.poll(() => (replay().element() as HTMLAnchorElement).href).not.toBe(previous);
    await expect.element(button(m.render)).toBeEnabled();
    const exported = await (await fetch((replay().element() as HTMLAnchorElement).href)).json();
    expect(exported.image).toEqual(original.image);
    expect(document.querySelector('[role="alert"]')).toBeNull();
  } finally {
    await commands.releaseCymaticsResponse(); await commands.releaseCymaticsResponse("manual");
  }
});

it("preserves explicit controls when a suspended parent transition cancels observed audio", async () => {
  let observed: Promise<Response> | null = null;
  function AwaitResponse({ response }: { response: Promise<PromiseSettledResult<Response>[]> }) { use(response); return null; }
  function Owner() {
    const [pending, setPending] = useState<Promise<PromiseSettledResult<Response>[]> | null>(null);
    return <Suspense fallback={<p>Waiting for actual image</p>}>
      <Workspace m={m} />{pending && <AwaitResponse response={pending} />}
      <button onClick={() => { const response = observed; if (response) startTransition(() => {
        setPending(Promise.allSettled([response]));
        document.querySelector("form")!.requestSubmit();
      }); }}>Render during response transition</button>
    </Suspense>;
  }
  render(<Owner />);
  await expect.element(button(m.render)).toBeEnabled();
  await input(m.kind).selectOptions("spectrum");
  await button(m.render).click(); await expect.element(replay()).toBeVisible();
  const original = await (await fetch((replay().element() as HTMLAnchorElement).href)).json();
  const previous = (replay().element() as HTMLAnchorElement).href;
  const transport = vi.spyOn(globalThis, "fetch");
  await input(m.audioFile).upload(localTone(440)); await button(m.play).click();
  await expect.poll(() => document.querySelector("audio")!.currentTime).toBeGreaterThan(0);
  await commands.holdCymaticsResponse("images");
  try {
    await input(m.consent).click();
    expect(await commands.waitCymaticsResponse()).toBe(200);
    const index = transport.mock.calls.findIndex(([url]) => String(url).endsWith("/api/v1/cymatics/images"));
    expect(index).toBeGreaterThanOrEqual(0);
    const result = transport.mock.results[index];
    expect(result.type).toBe("return");
    if (result.type !== "return") throw new Error("Actual image fetch did not return its response promise");
    observed = result.value;
    await button("Render during response transition").click();
    await commands.releaseCymaticsResponse();
    await expect(observed).rejects.toHaveProperty("name", "AbortError");
    await expect.poll(() => (replay().element() as HTMLAnchorElement).href, { timeout: 5000 }).not.toBe(previous);
    await expect.element(button(m.render)).toBeEnabled();
    await expect.element(input(m.consent)).not.toBeChecked();
    const exported = await (await fetch((replay().element() as HTMLAnchorElement).href)).json();
    expect(exported.image).toEqual(original.image);
    expect(document.querySelector('[role="alert"]')).toBeNull();
  } finally { await commands.releaseCymaticsResponse(); }
});

it("refuses save and deletion with unverified owner state even when disabled native buttons are tampered with", async () => {
  await commands.failCymaticsWorkspaceRead(true);
  render(<Workspace m={m} />);
  await expect.element(page.getByRole("alert")).toHaveTextContent(m.failed);
  await expect.element(button(m.render)).toBeEnabled();
  const transport = vi.spyOn(globalThis, "fetch");
  for (const label of [m.save, m.remove]) {
    const control = button(label).element() as HTMLButtonElement;
    expect(control.disabled).toBe(true);
    control.disabled = false;
    await button(label).click();
    await expect.element(page.getByRole("alert")).toHaveTextContent(m.failed);
    await expect.element(page.getByText(m.unknown, { exact: true })).toBeVisible();
    expect(transport).not.toHaveBeenCalled();
  }
  await commands.failCymaticsWorkspaceRead(false);
  expect(await cymaticsApi.load(new AbortController().signal)).toBeNull();
});

it.each(["lissajous", "scpn"] as const)("preserves %s study parameters when its disabled frequency preset is tampered with", async (kind) => {
  await openWorkspace(); await input(m.kind).selectOptions(kind);
  await button(m.render).click(); await expect.element(replay()).toBeVisible();
  const original = await (await fetch((replay().element() as HTMLAnchorElement).href)).json();
  const select = input(m.preset).element() as HTMLSelectElement;
  expect(select.disabled).toBe(true);
  select.disabled = false;
  await input(m.preset).selectOptions("solfeggio_396");
  const before = (replay().element() as HTMLAnchorElement).href;
  await button(m.render).click();
  await expect.poll(() => (replay().element() as HTMLAnchorElement).href).not.toBe(before);
  const actual = await (await fetch((replay().element() as HTMLAnchorElement).href)).json();
  expect(actual.image.study).toEqual(original.image.study);
  expect(document.querySelector('[role="alert"]')).toBeNull();
});

it("receives actual playing PCM into a decoded downloadable result and replays explicitly saved owner controls", async () => {
  await openWorkspace(); await input(m.kind).selectOptions("spectrum");
  await input(m.audioFile).upload(localTone(440));
  await button(m.play).click();
  const audio = document.querySelector("audio")!;
  await expect.poll(() => audio.currentTime).toBeGreaterThan(0);
  await input(m.consent).click();
  await expect.element(replay()).toBeVisible();
  await button(m.pause).click();
  await expect.element(input(m.consent)).not.toBeChecked();
  const exported = await (await fetch((replay().element() as HTMLAnchorElement).href)).json();
  expect(exported.image.study.signal).toHaveLength(2048);
  expect(exported.image.study.signal.some((value: number) => value !== 0)).toBe(true);
  expect(exported.image.width).toBe(32); expect(exported.image.height).toBe(16);
  await expect.element(button(m.save)).toBeEnabled(); await button(m.save).click();
  await expect.element(page.getByText(m.saved, { exact: true })).toBeVisible();
  expect((await cymaticsApi.load(new AbortController().signal))!.image).toEqual(exported.image);
  await input(m.kind).selectOptions("lissajous");
  await expect.element(page.getByText(m.edited, { exact: true })).toBeVisible();
  await button(m.load).click();
  await expect.element(input(m.kind)).toHaveValue("spectrum");
  await expect.element(input(m.consent)).not.toBeChecked();
  expect(audio.paused).toBe(true);
  await button(m.remove).click(); await expect.element(page.getByText(m.removed, { exact: true })).toBeVisible();
});

it("keeps the last still during incomplete numeric and malformed list edits, and refuses oversized private imports", async () => {
  await openWorkspace(); await button(m.render).click(); await expect.element(replay()).toBeVisible();
  const original = (replay().element() as HTMLAnchorElement).href;
  const transport = vi.spyOn(globalThis, "fetch");
  await input(m.width).fill("");
  expect((input(m.width).element() as HTMLInputElement).validity.valueMissing).toBe(true);
  await expect.element(page.getByText(m.edited, { exact: true })).toBeVisible();
  await button(m.render).click();
  expect(transport).not.toHaveBeenCalled();
  await input(m.width).fill("32");
  await input(m.kind).selectOptions("oscilloscope");
  await input(m.tones).fill(""); await button(m.render).click();
  await expect.element(page.getByRole("alert")).toHaveTextContent(m.failed);
  await input(m.tones).fill("440, "); await button(m.render).click();
  await expect.element(page.getByRole("alert")).toHaveTextContent(m.failed);
  await input(m.kind).selectOptions("spectrum");
  await input(m.tones).fill(""); await button(m.render).click();
  await expect.element(page.getByRole("alert")).toHaveTextContent(m.failed);
  await input(m.source).selectOptions("pcm"); await input(m.pcm).fill(""); await button(m.render).click();
  await expect.element(page.getByRole("alert")).toHaveTextContent(m.failed);
  expect((replay().element() as HTMLAnchorElement).href).toBe(original);
  const oversized = new File([new Uint8Array(8 * 1024 * 1024 + 1)], "oversized-private.json", { type: "application/json" });
  await input(m.import).upload(oversized);
  await expect.element(page.getByRole("alert")).toHaveTextContent(m.failed);
  expect(transport).not.toHaveBeenCalled();
  await input(m.kind).selectOptions("chladni");
  await input(m.preset).selectOptions("solfeggio_396");
  await expect.element(input(m.frequency)).toHaveValue(396);
  await input(m.preset).selectOptions("");
  await expect.element(input(m.frequency)).toHaveValue(396);
  await button(m.render).click(); await expect.element(page.getByRole("alert")).not.toBeInTheDocument();
  await expect.element(replay()).toBeVisible();
});

it("ignores undeclared native select values and renders the last admitted controls unchanged", async () => {
  await openWorkspace(); await button(m.render).click(); await expect.element(replay()).toBeVisible();
  const original = await (await fetch((replay().element() as HTMLAnchorElement).href)).json();
  for (const label of [m.kind, m.palette]) {
    const select = input(label).element() as HTMLSelectElement;
    const previous = select.value;
    const foreign = new Option("Undeclared selection", "undeclared");
    select.add(foreign);
    await input(label).selectOptions("undeclared");
    await expect.element(input(label)).toHaveValue(previous);
    const before = (replay().element() as HTMLAnchorElement).href;
    await button(m.render).click();
    await expect.poll(() => (replay().element() as HTMLAnchorElement).href).not.toBe(before);
    const actual = await (await fetch((replay().element() as HTMLAnchorElement).href)).json();
    expect(actual.image).toEqual(original.image);
    expect(document.querySelector('[role="alert"]')).toBeNull();
    foreign.remove();
  }
});
