// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Real editor navigation and missing-host-metadata recovery
import { cleanup, render } from "@testing-library/react";
import { flushSync } from "react-dom";
import { afterEach, expect, it } from "vitest";
import { commands, page, userEvent } from "vitest/browser";
import { TimelineEditor } from "../src/components/studio/TimelineEditor";
import { SignalInspector } from "../src/components/inspection/SignalInspector";
import { StructureMap } from "../src/components/inspection/StructureMap";
import { studioProjects } from "../src/lib/studio-projects";
import { compileStudioTimeline, parseStudioTimeline } from "../src/lib/studio-timeline";
import { createSessionPlayer } from "../src/lib/session-player";
import { ListeningClient } from "../src/lib/listening-client";
import { TimelinePreview } from "../src/components/studio/TimelinePreview";
import type { PlaybackSignalSnapshot } from "../src/lib/inspection/signal";
import fixture from "./fixtures/studio-timeline.json";

afterEach(cleanup);

it("ignores route commands when a disabled DOM control is externally reenabled without playback", async () => {
  const account = await commands.selectCymaticsAccount(1), listening = new ListeningClient(account.id);
  const content = parseStudioTimeline(fixture);
  const before = (await listening.refresh()).usage.used;
  const view = render(<TimelinePreview owner={account.id} revision={null} draft={content} selectedFrame={0}/>);
  try {
    const fieldset = view.getByRole("group", { name: "Studio preview route" }) as HTMLFieldSetElement;
    expect(fieldset.disabled).toBe(true);
    // Negative DOM-boundary injection: presentation must never supply playback authority.
    fieldset.disabled = false;
    await page.getByRole("button", { name: "Apply preview route", exact: true }).click();
    await page.getByRole("button", { name: "Show signal inspector", exact: true }).click();
    await expect.element(page.getByRole("status", { name: "Signal inspection status" })).toHaveTextContent("No active native graph");
    expect((await listening.refresh()).usage.used).toBe(before);
  } finally { view.unmount(); }
});

it("stops the affected real player when a native routing command fails unexpectedly", async () => {
  const account = await commands.selectCymaticsAccount(1);
  const content = parseStudioTimeline({ ...fixture, markers: [], scenes: [{ ...fixture.scenes[0], duration_frames: 5_292_000,
    body: { type: "noise", color: "pink", amplitude: 0.25 } }] });
  const revision = await studioProjects.save(content, crypto.randomUUID(), null, new AbortController().signal);
  const view = render(<TimelinePreview owner={account.id} revision={revision} selectedFrame={0}/>);
  const original = AudioParam.prototype.linearRampToValueAtTime;
  let failed = false;
  try {
    await commands.watchRoutingAdmission();
    await page.getByRole("button", { name: "Play saved timeline r1", exact: true }).click();
    expect(await commands.waitRoutingAdmission()).toBe(200);
    await page.getByRole("button", { name: "Show signal inspector", exact: true }).click();
    await expect.element(page.getByRole("status", { name: "Signal inspection status" })).toHaveTextContent("Observed epoch 1");
    // Negative native-device injection after actual admission/playback; every other native call remains real.
    AudioParam.prototype.linearRampToValueAtTime = function(...args) {
      if (!failed) { failed = true; throw new Error("Injected native routing failure"); }
      return original.apply(this, args);
    };
    await page.getByRole("button", { name: "Apply preview route", exact: true }).click();
    expect(failed).toBe(true);
    await expect.element(page.getByRole("alert")).toHaveTextContent("Preview routing failed");
    await expect.element(page.getByRole("status", { name: "Timeline transport" })).toHaveTextContent("No timeline playing");
    await expect.element(page.getByRole("status", { name: "Signal inspection status" })).toHaveTextContent("No active native graph");
  } finally { AudioParam.prototype.linearRampToValueAtTime = original; view.unmount(); }
});

it("uses the ordinary saved editor and keyboard close when browser latency metadata is unavailable", async () => {
  const account = await commands.selectCymaticsAccount(1);
  const content = parseStudioTimeline({ ...fixture, markers: [], scenes: [{ ...fixture.scenes[0], duration_frames: 5_292_000 }] });
  const revision = await studioProjects.save(content, crypto.randomUUID(), null, new AbortController().signal);
  const descriptors = ["baseLatency", "outputLatency"].map(key => ({ key, descriptor: Object.getOwnPropertyDescriptor(AudioContext.prototype, key) }));
  const createGain = AudioContext.prototype.createGain;
  let nativeContext: AudioContext | null = null;
  // Observe the context returned by the real factory without substituting any native node.
  AudioContext.prototype.createGain = function() {
    const gain = createGain.call(this);
    if (gain.context instanceof AudioContext) nativeContext = gain.context;
    return gain;
  };
  // Negative host-compatibility injection: omit metadata only; actual API, admission and audio remain native.
  for (const { key } of descriptors) Object.defineProperty(AudioContext.prototype, key, { configurable: true, value: undefined });
  const view = render(<TimelineEditor owner={account.id} initial={revision} busy={false}
    onSaved={() => undefined} onPhase={() => undefined} onExport={() => undefined}
    onDuplicate={() => undefined} onDelete={() => undefined} onReload={() => undefined}/>);
  try {
    await commands.watchRoutingAdmission();
    await page.getByRole("button", { name: "Play saved timeline r1", exact: true }).click();
    expect(await commands.waitRoutingAdmission()).toBe(200);
    await page.getByRole("button", { name: "Show signal inspector", exact: true }).click();
    await expect.element(page.getByRole("status", { name: "Signal inspection status" })).toHaveTextContent("Observed epoch 1");
    await expect.element(page.getByText(/Browser latency estimate:/)).toHaveTextContent("graph-to-host Unavailable; host-to-output Unavailable");
    await page.getByRole("button", { name: "Parameters", exact: true }).click();
    await page.getByRole("button", { name: "Edit selected scene in Studio", exact: true }).click();
    expect(document.activeElement).toBe(view.getByLabelText("Scene title", { exact: true }));
    await page.getByRole("button", { name: "Parameters", exact: true }).click();
    await userEvent.keyboard("{Tab}");
    await userEvent.keyboard("{Escape}");
    await expect.element(page.getByRole("button", { name: "Show signal inspector", exact: true })).toHaveFocus();
    await expect.element(page.getByRole("button", { name: "Pause timeline", exact: true })).toBeEnabled();
    expect(nativeContext).not.toBeNull();
    await nativeContext!.close();
    await page.getByRole("button", { name: "Show signal inspector", exact: true }).click();
    await expect.element(page.getByRole("status", { name: "Signal inspection status" })).toHaveTextContent("No active native graph");
  } finally {
    view.unmount();
    AudioContext.prototype.createGain = createGain;
    for (const { key, descriptor } of descriptors) {
      if (descriptor) Object.defineProperty(AudioContext.prototype, key, descriptor);
      else Reflect.deleteProperty(AudioContext.prototype, key);
    }
  }
});

it("cancels a queued first observation when its inspector is synchronously unmounted", async () => {
  let reads = 0;
  const view = render(<SignalInspector read={() => { reads++; return null; }}
    draft={parseStudioTimeline(fixture)} saved={null} selectedFrame={0} refusal={null}/>);
  const original = globalThis.queueMicrotask, pending: VoidFunction[] = [];
  // Negative scheduling injection holds native callbacks across teardown; it never supplies a graph.
  globalThis.queueMicrotask = callback => { pending.push(callback); };
  try {
    await page.getByRole("button", { name: "Show signal inspector", exact: true }).click();
    expect(pending.length).toBeGreaterThan(0);
    flushSync(() => view.unmount());
  } finally { globalThis.queueMicrotask = original; }
  for (const callback of pending) original(callback);
  await Promise.resolve();
  expect(reads).toBe(0);
});

it("keeps a missing generated reference unavailable even when real admission and playback exist", async () => {
  const account = await commands.selectCymaticsAccount(3);
  const content = parseStudioTimeline({ ...fixture, markers: [], scenes: [{ ...fixture.scenes[0], duration_frames: 5_292_000 }] });
  const revision = await studioProjects.save(content, crypto.randomUUID(), null, new AbortController().signal);
  const listening = new ListeningClient(account.id);
  const lease = await listening.local(crypto.randomUUID(), `${revision.project_id}.r1.${revision.sha256}`, 10);
  const context = new AudioContext({ sampleRate: content.sample_rate_hz }), silent = context.createGain();
  silent.gain.value = 0; silent.connect(context.destination);
  const compiled = compileStudioTimeline(content);
  const player = createSessionPlayer(compiled.plan, { contextFactory: () => context, outputNode: silent, sceneVolume: compiled.sceneVolume });
  const button = document.createElement("button"); button.textContent = "Start missing-reference qualification";
  const started = new Promise<void>((resolve, reject) => { button.onclick = () => { void player.start().then(resolve, reject); }; });
  document.body.append(button);
  let view: ReturnType<typeof render> | undefined;
  try {
    await page.getByRole("button", { name: button.textContent, exact: true }).click();
    await started; await lease.started();
    const native = player.getSignalGraph()!;
    expect(native.nodes.some(node => node.role === "generator" && node.source === "/tonal-worklet.js")).toBe(true);
    const playback: PlaybackSignalSnapshot = { graph: native, revision, latency: player.getOutputLatency(), admission: "local-listening-lease" };
    view = render(<StructureMap draft={content} saved={revision} playback={playback}/>);
    await expect.element(page.getByRole("table", { name: "Project scene and source relationships" })).toHaveTextContent("/tonal-worklet.js");
    // Negative observation-boundary injection removes metadata from a copy, leaving the native source intact.
    const missing = { ...playback, graph: { ...native, nodes: native.nodes.map(node => node.role === "generator" ? { ...node, source: null } : node) } };
    view.rerender(<StructureMap draft={content} saved={revision} playback={missing}/>);
    await expect.element(page.getByRole("table", { name: "Project scene and source relationships" })).toHaveTextContent("Unavailable on this native graph page");
    expect(player.getSignalGraph()!.nodes.some(node => node.source === "/tonal-worklet.js")).toBe(true);
  } finally {
    view?.unmount(); button.remove(); player.dispose(); silent.disconnect(); await lease.cancel();
    if (context.state !== "closed") await context.close();
  }
});
