// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Ambient controller transport and PCM lifecycle tests
import { afterEach, expect, it, vi } from "vitest";
import { webcrypto } from "node:crypto";
import { nativePackets } from "../../../tests/ambient/fixtures";
import { processor } from "../../../tests/ambient/processor";
import { AmbientController } from "./controller";
import type { AmbientStatus } from "./controller";
import { HANGING_STEP_MS } from "../../../config/test/limits";

const fixture = nativePackets[0];
function setup() {
  vi.stubGlobal("crypto", webcrypto);
  const context = Object.assign(new EventTarget(), { sampleRate: 44100, currentTime: 0, state: "running" });
  const host = processor(44100);
  const messages: Record<string, unknown>[] = [];
  const port = {
    onmessage: null as ((event: MessageEvent) => void) | null,
    postMessage(message: Record<string, unknown>, transfer: Transferable[] = []) {
      messages.push(message);
      const count = host.reports.length;
      host.send(structuredClone(message, { transfer }));
      for (const data of host.reports.slice(count)) port.onmessage?.(new MessageEvent("message", { data }));
    },
    close: vi.fn(),
  };
  const node = { port, disconnect: vi.fn() };
  const states: AmbientStatus[] = [];
  const controller = new AmbientController(context as unknown as AudioContext, node as unknown as AudioWorkletNode, (state) => states.push(state));
  return { context, host, port, node, states, controller, messages };
}

function correlatedResponse(init: RequestInit): Response {
  const length = new DataView(fixture.packet).getUint32(0, true);
  const header = JSON.parse(new TextDecoder().decode(new Uint8Array(fixture.packet, 4, length)));
  const request = JSON.parse(String(init.body));
  expect(request.start_frame).toBe(fixture.request.start_frame);
  expect(request.frame_count).toBe(fixture.request.frame_count);
  header.request_id = request.request_id;
  const encoded = new TextEncoder().encode(JSON.stringify(header));
  const packet = new Uint8Array(4 + encoded.length + fixture.request.frame_count * 4);
  new DataView(packet.buffer).setUint32(0, encoded.length, true);
  packet.set(encoded, 4);
  packet.set(new Uint8Array(fixture.packet, length + 4), encoded.length + 4);
  return new Response(packet, { headers: { "Content-Type": "application/octet-stream" } });
}
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

it("takes actual native HTTP PCM through controller custody to the shipped processor", async () => {
  const h = setup();
  vi.stubGlobal("fetch", vi.fn((_url, init) => Promise.resolve(correlatedResponse(init))));
  h.controller.start(fixture.source, 2, 3, { contextFrame: 0, contentFrame: fixture.request.start_frame });
  await vi.waitFor(() => expect(h.states.some((state) => state.state === "playing")).toBe(true), { timeout: HANGING_STEP_MS });
  const output = h.host.render(8192);
  expect(output.some((value) => value !== 0)).toBe(true);
  expect(output.every(Number.isFinite)).toBe(true);
  expect(output.slice(4096).every((value) => value === 0)).toBe(true);
  for (const data of h.host.reports) h.port.onmessage?.(new MessageEvent("message", { data }));
  expect(h.states.at(-1)?.state).toBe("ended");
  h.controller.dispose();
  h.controller.dispose();
  expect(h.node.disconnect).toHaveBeenCalledTimes(1);
  expect(h.node.port.close).toHaveBeenCalledTimes(1);
  expect(() => h.controller.start(fixture.source, 2, 3, { contextFrame: 0, contentFrame: 0 })).toThrow(/disposed/);
});

it("re-buffers and arms again when the processor refuses an arm whose frame has passed", async () => {
  const h = setup();
  // The audio thread has rendered past the main thread's last clock reading; the
  // fixture's approved window ends 2048 frames after its first content frame.
  h.host.render(1024);
  vi.stubGlobal("fetch", vi.fn((_url, init: RequestInit) => {
    if (h.messages.some((message) => message.type === "arm")) h.context.currentTime = 1024 / 44100;
    return Promise.resolve(correlatedResponse(init));
  }));
  h.controller.start(fixture.source, 2, 3, { contextFrame: 0, contentFrame: fixture.request.start_frame });
  await vi.waitFor(() => expect(h.states.at(-1)?.state).toBe("playing"), { timeout: HANGING_STEP_MS });
  expect(h.host.reports).toContainEqual({ type: "late", generation: 1 });
  expect(h.host.reports).not.toContainEqual({ type: "armed", generation: 1 });
  expect(h.host.reports).toContainEqual({ type: "armed", generation: 2 });
  expect(h.messages.filter((message) => message.type === "reset").map((message) => message.generation)).toEqual([1, 2]);
  const arms = h.messages.filter((message) => message.type === "arm");
  expect(arms.map((message) => message.generation)).toEqual([1, 2]);
  expect(arms[0].contextFrame).toBe(256);
  expect(arms[1].contextFrame).toBeGreaterThanOrEqual(1024 + 256);
  const output = h.host.render(2048);
  expect(output.slice(0, 256).every((value) => value === 0)).toBe(true);
  expect(output.slice(256, 1024).some((value) => value !== 0)).toBe(true);
  expect(output.slice(1024).every((value) => value === 0)).toBe(true);
  expect(output.every(Number.isFinite)).toBe(true);
  h.controller.dispose();
});

it("limits outstanding requests across rapid switches and aborts obsolete delivery", async () => {
  const h = setup();
  const signals: AbortSignal[] = [];
  vi.stubGlobal("fetch", vi.fn((_url, init: RequestInit) => new Promise<Response>((_resolve, reject) => {
    const signal = init.signal!;
    signals.push(signal);
    signal.addEventListener("abort", () => reject(signal.reason), { once: true });
  })));
  h.controller.start(fixture.source, 2, 3, { contextFrame: 0, contentFrame: 0 });
  await vi.waitFor(() => expect(signals).toHaveLength(2), { timeout: HANGING_STEP_MS });
  h.controller.start(fixture.source, 2, 4, { contextFrame: 0, contentFrame: 100 });
  expect(signals.every((signal) => signal.aborted)).toBe(true);
  await vi.waitFor(() => expect(signals.length).toBe(4), { timeout: HANGING_STEP_MS });
  expect(signals.filter((signal) => !signal.aborted).length).toBe(2);
  h.controller.stop();
  await vi.waitFor(() => expect(signals.every((signal) => signal.aborted)).toBe(true), { timeout: HANGING_STEP_MS });
  expect(h.messages.some((message) => message.type === "chunk")).toBe(false);
  expect(h.states.at(-1)?.reservedBytes).toBe(0);
  h.controller.dispose();
});

it("reports terminal errors without carrier commands and re-arms after context suspension", async () => {
  const h = setup();
  vi.stubGlobal("fetch", vi.fn(() => Promise.resolve(new Response(null, { status: 410 }))));
  h.controller.start(fixture.source, 2, 3, { contextFrame: 0, contentFrame: 0 });
  await vi.waitFor(() => expect(h.states.at(-1)?.state).toBe("error"), { timeout: HANGING_STEP_MS });
  expect(h.states.at(-1)?.message).toContain("This is no longer available. Reload the page.");
  h.context.state = "suspended";
  h.controller.start(fixture.source, 2, 3, { contextFrame: 0, contentFrame: 0 });
  h.context.dispatchEvent(new Event("statechange"));
  expect(h.states.at(-1)?.state).toBe("interrupted");
  h.context.state = "running";
  h.context.dispatchEvent(new Event("statechange"));
  await vi.waitFor(() => expect(h.states.at(-1)?.state).toBe("error"), { timeout: HANGING_STEP_MS });
  h.controller.start(fixture.source, 2, 3, { contextFrame: 0, contentFrame: 0 });
  h.context.state = "closed";
  h.context.dispatchEvent(new Event("statechange"));
  expect(h.states.at(-1)?.state).toBe("stopped");
  h.controller.dispose();
});

it("rejects unsupported rates/anchors/windows and ends immediately beyond the source window", () => {
  expect(() => new AmbientController({ sampleRate: 96000 } as AudioContext, {} as AudioWorkletNode, () => {})).toThrow(/sample rate/);
  const h = setup();
  expect(() => h.controller.start(fixture.source, 2, 3, { contextFrame: -1, contentFrame: 0 })).toThrow(/anchor/);
  expect(() => h.controller.start({ ...fixture.source, approved_use_window_seconds: -1 }, 2, 3, { contextFrame: 0, contentFrame: 0 })).toThrow(/window/);
  h.controller.start(fixture.source, 2, 3, { contextFrame: 0, contentFrame: 1800 * 44100 });
  expect(h.states.at(-1)?.state).toBe("ended");
  h.controller.dispose();
});

it("ignores malformed and obsolete port reports and inactive context events", () => {
  const h = setup();
  h.context.state = "suspended";
  h.context.dispatchEvent(new Event("statechange"));
  expect(h.states).toEqual([]);
  h.controller.start(fixture.source, 2, 3, { contextFrame: 0, contentFrame: 0 });
  const generation = h.messages.at(-1)!.generation;
  const states = h.states.slice();
  const messages = h.messages.slice();
  for (const data of [null, "progress", { type: "late", generation: -1 },
    { type: "unknown", generation },
    { type: "progress", generation, contentFrame: -1, underrunFrames: 0 },
    { type: "progress", generation, contentFrame: 0, underrunFrames: NaN }]) {
    h.port.onmessage?.(new MessageEvent("message", { data }));
  }
  expect(h.states).toEqual(states);
  expect(h.messages).toEqual(messages);
  h.controller.stop();
  const stoppedStates = h.states.slice();
  h.context.state = "running";
  h.context.dispatchEvent(new Event("statechange"));
  h.port.onmessage?.(new MessageEvent("message", { data: { type: "late", generation } }));
  expect(h.states).toEqual(stoppedStates);
  h.controller.dispose();
});

it("ends without arming when the source window expires during delivery", async () => {
  const h = setup();
  let deliver: (() => void) | undefined;
  vi.stubGlobal("fetch", vi.fn((_url, init: RequestInit) => new Promise<Response>((resolve) => {
    deliver = () => resolve(correlatedResponse(init));
  })));
  h.controller.start(fixture.source, 2, 3, { contextFrame: 0, contentFrame: fixture.request.start_frame });
  await vi.waitFor(() => expect(deliver).toBeTypeOf("function"), { timeout: HANGING_STEP_MS });
  h.context.currentTime = 1;
  deliver!();
  await vi.waitFor(() => expect(h.states.at(-1)?.state).toBe("ended"), { timeout: HANGING_STEP_MS });
  expect(h.messages.some((message) => message.type === "arm")).toBe(false);
  expect(h.states.at(-1)?.reservedBytes).toBe(0);
  expect(h.states.some((state) => state.state === "playing")).toBe(false);
  h.controller.dispose();
});

it("reports an actionable bed error after non-Error transport retries are exhausted", async () => {
  vi.useFakeTimers();
  const h = setup();
  const fetch = vi.fn().mockRejectedValue("transport unavailable");
  vi.stubGlobal("fetch", fetch);
  h.controller.start(fixture.source, 2, 3, { contextFrame: 0, contentFrame: fixture.request.start_frame });
  await vi.advanceTimersByTimeAsync(3500);
  expect(fetch).toHaveBeenCalledTimes(4);
  expect(h.states.at(-1)).toMatchObject({
    state: "error", message: "Ambient delivery failed. Select the source again.", reservedBytes: 0,
  });
  expect(h.messages.some((message) => message.type === "arm" || message.type === "chunk")).toBe(false);
  expect(h.context.state).toBe("running");
  expect(vi.getTimerCount()).toBe(0);
  h.controller.dispose();
});

it("preserves buffered PCM and its cursor across a stopped audio clock", async () => {
  const paused = setup();
  const continuous = setup();
  const fetch = vi.fn((_url, init: RequestInit) => Promise.resolve(correlatedResponse(init)));
  vi.stubGlobal("fetch", fetch);
  for (const h of [paused, continuous]) {
    h.controller.start(fixture.source, 2, 3, { contextFrame: 0, contentFrame: fixture.request.start_frame });
    await vi.waitFor(() => expect(h.states.at(-1)?.state).toBe("playing"), { timeout: HANGING_STEP_MS });
    h.host.render(768);
    h.context.currentTime = 768 / 44100;
  }
  const messageCount = paused.messages.length;
  const reservedBytes = paused.states.at(-1)!.reservedBytes;
  paused.context.state = "suspended";
  paused.context.dispatchEvent(new Event("statechange"));
  expect(paused.states.at(-1)).toMatchObject({ state: "interrupted", reservedBytes });
  paused.context.state = "running";
  paused.context.dispatchEvent(new Event("statechange"));
  expect(paused.states.at(-1)?.state).toBe("playing");
  expect(paused.messages).toHaveLength(messageCount);
  expect(fetch).toHaveBeenCalledTimes(2);
  expect(paused.host.render(512)).toEqual(continuous.host.render(512));
  paused.controller.dispose();
  continuous.controller.dispose();
});

it("accepts bounded pending PCM while paused without aborting its identity", async () => {
  const h = setup();
  let deliver: (() => void) | undefined;
  let signal: AbortSignal | null | undefined;
  vi.stubGlobal("fetch", vi.fn((_url, init: RequestInit) => new Promise<Response>((resolve) => {
    signal = init.signal;
    deliver = () => resolve(correlatedResponse(init));
  })));
  h.controller.start(fixture.source, 2, 3, { contextFrame: 0, contentFrame: fixture.request.start_frame });
  await vi.waitFor(() => expect(deliver).toBeTypeOf("function"), { timeout: HANGING_STEP_MS });
  h.context.state = "suspended";
  h.context.dispatchEvent(new Event("statechange"));
  expect(signal?.aborted).toBe(false);
  deliver!();
  await vi.waitFor(() => expect(h.messages.some((message) => message.type === "chunk")).toBe(true), { timeout: HANGING_STEP_MS });
  expect(h.messages.some((message) => message.type === "arm")).toBe(false);
  h.context.state = "running";
  h.context.dispatchEvent(new Event("statechange"));
  expect(h.messages.filter((message) => message.type === "reset")).toHaveLength(1);
  expect(h.states.at(-1)?.state).toBe("playing");
  expect(h.host.render(1024).some((sample) => sample !== 0)).toBe(true);
  h.controller.dispose();
});

it.each([false, true])("does not revive interrupted data when subsequently suspended: %s", async (suspendAfter) => {
  const h = setup();
  const signals: AbortSignal[] = [];
  vi.stubGlobal("fetch", vi.fn((_url, init: RequestInit) => new Promise<Response>((_resolve, reject) => {
    const signal = init.signal!;
    signals.push(signal);
    signal.addEventListener("abort", () => reject(signal.reason), { once: true });
  })));
  h.controller.start(fixture.source, 2, 3, { contextFrame: 0, contentFrame: fixture.request.start_frame });
  await vi.waitFor(() => expect(signals.length).toBeGreaterThan(0), { timeout: HANGING_STEP_MS });
  h.context.state = "suspended";
  h.context.dispatchEvent(new Event("statechange"));
  h.context.state = "interrupted";
  h.context.dispatchEvent(new Event("statechange"));
  expect(signals.every((signal) => signal.aborted)).toBe(true);
  if (suspendAfter) {
    h.context.state = "suspended";
    h.context.dispatchEvent(new Event("statechange"));
  }
  h.context.state = "running";
  h.context.dispatchEvent(new Event("statechange"));
  await vi.waitFor(() => expect(signals.some((signal) => !signal.aborted)).toBe(true), { timeout: HANGING_STEP_MS });
  expect(h.messages.filter((message) => message.type === "reset")).toHaveLength(2);
  h.controller.dispose();
});

it("records what was played, not what was fetched", async () => {
  // A3 asks for runtime consumed-frame evidence recorded separately from source
  // and probe qualification. Fetching always runs ahead of playback, so the two
  // numbers differ and only the played one can be held against the approved
  // use window.
  const h = setup();
  expect(h.controller.consumption()).toBeNull();

  vi.stubGlobal("fetch", vi.fn((_url, init) => Promise.resolve(correlatedResponse(init))));
  const start = fixture.request.start_frame;
  h.controller.start(fixture.source, 2, 3, { contextFrame: 0, contentFrame: start });
  await vi.waitFor(() => expect(h.states.some((state) => state.state === "playing")).toBe(true), { timeout: HANGING_STEP_MS });

  const beforePlayback = h.controller.consumption();
  expect(beforePlayback).not.toBeNull();
  expect(beforePlayback!.sourceId).toBe(fixture.source.source_id);
  expect(beforePlayback!.sourceVersion).toBe(fixture.source.source_version);
  expect(beforePlayback!.sampleRateHz).toBe(44_100);
  expect(beforePlayback!.startFrame).toBe(start);
  expect(beforePlayback!.consumedFrames).toBe(0);
  expect(beforePlayback!.approvedFrames).toBe(
    fixture.source.approved_use_window_seconds * 44_100,
  );
  expect(beforePlayback!.remainingApprovedFrames).toBe(beforePlayback!.approvedFrames);

  // Bytes are already reserved at this point; nothing has been played.
  expect(h.states.at(-1)!.reservedBytes).toBeGreaterThan(0);

  h.host.render(4096);
  for (const data of h.host.reports) h.port.onmessage?.(new MessageEvent("message", { data }));

  const afterPlayback = h.controller.consumption();
  expect(afterPlayback!.consumedFrames).toBeGreaterThan(0);
  expect(afterPlayback!.consumedFrame).toBe(start + afterPlayback!.consumedFrames);
  expect(afterPlayback!.remainingApprovedFrames).toBe(
    afterPlayback!.approvedFrames - afterPlayback!.consumedFrames,
  );
  expect(afterPlayback!.remainingApprovedFrames).toBeLessThan(afterPlayback!.approvedFrames);
  h.controller.dispose();
});

it("loses the evidence with the custody it describes", () => {
  // Consumption is a statement about a bed that exists. Once the bed is gone
  // there is nothing to report, and reporting a stale number would be worse.
  const h = setup();
  expect(h.controller.consumption()).toBeNull();
  h.controller.stop();
  expect(h.controller.consumption()).toBeNull();
  h.controller.dispose();
});
