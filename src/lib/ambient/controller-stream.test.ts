// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Native HTTP controller refill and recovery tests
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";
import { webcrypto } from "node:crypto";
import { packetServer } from "../../../tests/ambient/packet-server";
import { controllerHost } from "../../../tests/ambient/controller-host";
import { HANGING_STEP_MS } from "../../../config/test/limits";

let server: Awaited<ReturnType<typeof packetServer>>;
let host: Awaited<ReturnType<typeof controllerHost>>;
beforeAll(async () => {
  vi.stubGlobal("crypto", webcrypto);
  server = await packetServer();
  vi.stubEnv("NEXT_PUBLIC_API_BASE", server.url);
});
afterEach(() => host?.controller.dispose());
afterAll(async () => { await server.close(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

it("holds reversed responses, fills only four slots and refills after actual consumption", async () => {
  const base = server.requests.length;
  host = await controllerHost();
  host.controller.start(server.source, 2, 3, { contextFrame: 0, contentFrame: 0 });
  await vi.waitFor(() => expect(server.requests.length).toBe(base + 2), { timeout: HANGING_STEP_MS });
  server.respond(base + 1);
  await vi.waitFor(() => expect(server.requests.length).toBe(base + 3), { timeout: HANGING_STEP_MS });
  expect(host.messages.some((message) => message.type === "chunk")).toBe(false);
  expect(host.states.some((state) => state.state === "playing")).toBe(false);
  server.respond(base);
  server.respond(base + 2);
  await vi.waitFor(() => expect(server.requests.length).toBe(base + 4), { timeout: HANGING_STEP_MS });
  server.respond(base + 3);
  await vi.waitFor(() => expect(host.messages.filter((message) => message.type === "chunk").length).toBe(4), { timeout: HANGING_STEP_MS });
  expect(host.states.at(-1)?.state).toBe("playing");
  expect(server.requests.length).toBe(base + 4);
  const output = host.render(2 * 44100 + 5000);
  expect(output.subarray(2000)).toEqual(server.pcm.subarray(2000, output.length));
  await vi.waitFor(() => expect(server.requests.length).toBe(base + 5), { timeout: HANGING_STEP_MS });
  expect(server.requests[base + 4].request.start_frame).toBe(8 * 44100);
  for (let interval = 4; interval < 6; interval++) {
    server.respond(base + interval);
    await vi.waitFor(() => expect(host.messages.filter((message) => message.type === "chunk").length).toBe(interval + 1), { timeout: HANGING_STEP_MS });
    const start = Math.round(host.context.currentTime * 44100);
    expect(host.render(2 * 44100)).toEqual(server.pcm.subarray(start, start + 2 * 44100));
    await vi.waitFor(() => expect(server.requests.length).toBe(base + interval + 2), { timeout: HANGING_STEP_MS });
  }
  expect(host.states.every((state) => state.reservedBytes <= 4 * 88200 * 4 && state.pendingRequests <= 2)).toBe(true);
});

it("recovers after an actual underrun using current frames and rejects cancelled old delivery", async () => {
  const base = server.requests.length;
  host = await controllerHost();
  host.controller.start(server.source, 2, 3, { contextFrame: 0, contentFrame: 0 });
  await vi.waitFor(() => expect(server.requests.length).toBe(base + 2), { timeout: HANGING_STEP_MS });
  server.respond(base);
  server.respond(base + 1);
  await vi.waitFor(() => expect(server.requests.length).toBe(base + 4), { timeout: HANGING_STEP_MS });
  // Keep the third interval pending: four seconds minus the future anchor is insufficient.
  expect(host.states.at(-1)?.state).toBe("buffering");
  host.render(128);
  // Force the requested shared anchor to frame zero by starting in the future.
  host.controller.start(server.source, 2, 4, { contextFrame: 128 + 256, contentFrame: 0 });
  await vi.waitFor(() => expect(server.requests.length).toBe(base + 6), { timeout: HANGING_STEP_MS });
  server.respond(base + 4);
  server.respond(base + 5);
  await vi.waitFor(() => expect(host.states.at(-1)?.state).toBe("playing"), { timeout: HANGING_STEP_MS });
  const output = host.render(4 * 44100 + 4410);
  expect(output.some((sample) => sample !== 0)).toBe(true);
  expect(output.subarray(output.length - 2000).every((sample) => sample === 0)).toBe(true);
  await vi.waitFor(() => expect(server.requests.some(({ request }) => request.selection_revision === 4 && request.start_frame > 4 * 44100)).toBe(true), { timeout: HANGING_STEP_MS });
  expect(host.states.at(-1)?.state).toBe("buffering");
  const resets = host.messages.filter((message) => message.type === "reset");
  const restart = Number(resets.at(-1)?.startFrame);
  expect(restart).toBeGreaterThanOrEqual(4 * 44100);
  const generation = resets.at(-1)?.generation;
  // Late replies from the discarded selection cannot add chunks to this generation.
  server.respond(base + 2);
  server.respond(base + 3);
  const recovery = () => server.requests.map((entry, index) => ({ ...entry, index }))
    .filter(({ request }) => request.selection_revision === 4 && request.start_frame >= restart &&
      (request.start_frame - restart) % 88200 === 0)
    .sort((left, right) => left.request.start_frame - right.request.start_frame);
  await vi.waitFor(() => expect(recovery().length).toBe(2), { timeout: HANGING_STEP_MS });
  recovery().forEach(({ index }) => server.respond(index));
  await vi.waitFor(() => expect(recovery().length).toBe(4), { timeout: HANGING_STEP_MS });
  expect(host.states.at(-1)?.state).toBe("buffering");
  server.respond(recovery()[2].index);
  await vi.waitFor(() => expect(host.states.at(-1)?.state).toBe("playing"), { timeout: HANGING_STEP_MS });
  expect(host.messages.filter((message) => message.type === "chunk" && message.generation === generation)
    .every((message) => Number(message.startFrame) >= restart)).toBe(true);
  const currentContent = Math.round(host.context.currentTime * 44100) - 384;
  const recovered = host.render(4000);
  expect(recovered.subarray(1500)).toEqual(server.pcm.subarray(currentContent + 1500, currentContent + 4000));
  expect(host.states.every((state) => state.pendingRequests <= 2)).toBe(true);
});

it("retains pending HTTP through pause and releases it on stop across 100 cycles", async () => {
  host = await controllerHost();
  for (let cycle = 0; cycle < 100; cycle++) {
    const base = server.requests.length;
    host.controller.start(server.source, 2, cycle, { contextFrame: 0, contentFrame: 0 });
    await vi.waitFor(() => expect(server.requests.length).toBe(base + 2), { interval: 1 });
    host.context.state = "suspended";
    host.context.dispatchEvent(new Event("statechange"));
    expect(host.states.at(-1)?.state).toBe("interrupted");
    expect(server.requests.slice(base).every(({ response }) => !response.destroyed)).toBe(true);
    const resetCount = host.messages.filter((message) => message.type === "reset").length;
    host.context.state = "running";
    host.context.dispatchEvent(new Event("statechange"));
    expect(server.requests.length).toBe(base + 2);
    expect(host.messages.filter((message) => message.type === "reset")).toHaveLength(resetCount);
    host.controller.stop();
    await vi.waitFor(() => expect(server.requests.slice(base).every(({ response }) => response.destroyed)).toBe(true), { interval: 1 });
    expect(host.states.at(-1)).toMatchObject({ state: "stopped", reservedBytes: 0 });
  }
  expect(host.messages.some((message) => message.type === "chunk")).toBe(false);
  expect(host.states.every((state) => state.reservedBytes <= 4 * 88200 * 4 && state.pendingRequests <= 2)).toBe(true);
});

it("recovers a missed worklet anchor instead of reporting a silent playing state", async () => {
  const base = server.requests.length;
  host = await controllerHost();
  host.holdNextArm();
  host.controller.start(server.source, 2, 3, { contextFrame: 0, contentFrame: 0 });
  await vi.waitFor(() => expect(server.requests.length).toBe(base + 2), { timeout: HANGING_STEP_MS });
  server.respond(base);
  server.respond(base + 1);
  await vi.waitFor(() => expect(server.requests.length).toBe(base + 4), { timeout: HANGING_STEP_MS });
  // Concurrent HTTP requests can arrive in either order. Deliver the fourth
  // interval first, then the third interval required to arm contiguous PCM.
  const interval = (frame: number) => server.requests.findIndex(
    ({ request }, index) => index >= base && request.start_frame === frame,
  );
  server.respond(interval(3 * 88200));
  server.respond(interval(2 * 88200));
  await vi.waitFor(() => expect(host.messages.some((message) => message.type === "arm")).toBe(true), { timeout: HANGING_STEP_MS });
  expect(host.states.at(-1)?.state).toBe("buffering");
  expect(host.render(512).every((sample) => sample === 0)).toBe(true);
  host.releaseArm();
  await vi.waitFor(() => expect(server.requests.length).toBe(base + 6), { timeout: HANGING_STEP_MS });
  expect(host.messages.filter((message) => message.type === "reset").at(-1)?.startFrame).toBe(512);
  server.respond(base + 4);
  server.respond(base + 5);
  await vi.waitFor(() => expect(server.requests.length).toBe(base + 8), { timeout: HANGING_STEP_MS });
  const next = server.requests.findIndex(({ request }, index) => index >= base && request.start_frame === 512 + 176400);
  server.respond(next);
  await vi.waitFor(() => expect(host.states.at(-1)?.state).toBe("playing"), { timeout: HANGING_STEP_MS });
  const output = host.render(4096);
  expect(output.subarray(1500)).toEqual(server.pcm.subarray(512 + 1500, 512 + 4096));
});

it("discards an expired preparation buffer and fetches current content without replay", async () => {
  const base = server.requests.length;
  host = await controllerHost();
  host.controller.start(server.source, 2, 3, { contextFrame: 0, contentFrame: 0 });
  await vi.waitFor(() => expect(server.requests.length).toBe(base + 2), { timeout: HANGING_STEP_MS });
  for (let interval = 0; interval < 4; interval++) {
    expect(host.render(2 * 44100).every((sample) => sample === 0)).toBe(true);
    const index = server.requests.findIndex(({ request }, offset) =>
      offset >= base && request.start_frame === interval * 88200);
    expect(index).toBeGreaterThanOrEqual(base);
    server.respond(index);
    await vi.waitFor(() => expect(host.messages.filter((message) => message.type === "chunk").length).toBe(interval + 1), { timeout: HANGING_STEP_MS });
    expect(host.states.some((state) => state.state === "playing")).toBe(false);
  }
  expect(server.requests.length).toBe(base + 4);
  expect(host.render(5000).every((sample) => sample === 0)).toBe(true);
  await vi.waitFor(() => expect(server.requests.length).toBe(base + 6), { timeout: HANGING_STEP_MS });
  const reset = host.messages.filter((message) => message.type === "reset").at(-1)!;
  expect(Number(reset.startFrame)).toBeGreaterThanOrEqual(8 * 44100);
  expect(server.requests.slice(base + 4).map(({ request }) => request.start_frame).sort((a, b) => a - b))
    .toEqual([Number(reset.startFrame), Number(reset.startFrame) + 88200]);
  expect(host.messages.some((message) => message.type === "arm")).toBe(false);
  expect(host.states.every((state) => state.pendingRequests <= 2 && state.reservedBytes <= 4 * 88200 * 4)).toBe(true);
});
