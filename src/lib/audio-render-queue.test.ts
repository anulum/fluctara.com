// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Durable audio render queue client behaviour
//
// Transport doubles replay the exact response shapes of the backend queue routes
// (tests/integration/test_audio_render_queue.py pins them against the real
// application); the native WAV fixture provenance is in tests/fixtures/STUDIO.md.
// Real compiled-browser queue qualification is tests/e2e/audio-queue.real.spec.ts.
import { webcrypto } from "node:crypto";
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { AudioGeneration } from "./audio-generation";
import { clearAudioIntents } from "./audio-intents";
import {
  AudioGenerationError,
  acceptedProgress,
  followAudioOperation,
  renderProgressMessage,
  type AudioRenderProgress,
} from "./audio-render-queue";
import { UNEXPLAINED_REFUSAL } from "./failure-text";
import { generateAudio } from "./generators";

const wav = new Uint8Array(readFileSync("tests/fixtures/studio-binaural.wav"));
const id = "c".repeat(32);
const body = { duration_s: 0.1, sample_rate: 44100 };

/** Build one operation status exactly as the backend serialises it. */
function status(state: string, extra: Record<string, unknown> = {}): Response {
  const statusByState: Record<string, string> = {
    queued: "reserved", waiting: "reserved", running: "started", completed: "succeeded", released: "released",
  };
  return Response.json({
    operation_id: id, owner: "owner", intent: "intent", resource: "audio_generations", status: statusByState[state],
    units: 1, window_start: 1, window_end: 86401, artifact: null, artifact_sha256: null,
    state, queued_ahead: null, failure: null, ...extra,
  });
}

function audio(): Response {
  return new Response(wav, { headers: { "Content-Type": "audio/wav" } });
}

function accepted(state = "queued", ahead: number | null = 1): Response {
  return Response.json({ operation_id: id, status: state === "running" ? "started" : "reserved", state, queued_ahead: ahead }, {
    status: 202, headers: { "X-Fluctara-Operation-ID": id, "X-Fluctara-Operation-State": state, "Retry-After": "2" },
  });
}

beforeEach(() => {
  vi.stubGlobal("crypto", webcrypto);
  sessionStorage.clear();
  clearAudioIntents();
});
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

it("follows queue progress with long polls and downloads the retained result once", async () => {
  const transport = vi.fn()
    .mockResolvedValueOnce(status("queued", { queued_ahead: 2 }))
    .mockResolvedValueOnce(status("queued", { queued_ahead: 2 }))
    .mockResolvedValueOnce(status("queued", { queued_ahead: 0 }))
    .mockResolvedValueOnce(status("running"))
    .mockResolvedValueOnce(status("completed"))
    .mockResolvedValueOnce(audio());
  vi.stubGlobal("fetch", transport);
  const progress: AudioRenderProgress[] = [];
  const blob = await followAudioOperation(id, { owner: "owner", onProgress: update => progress.push(update) });
  expect(new Uint8Array(await blob.arrayBuffer())).toEqual(wav);
  expect(progress.map(update => [update.state, update.queuedAhead])).toEqual([["queued", 2], ["queued", 0], ["running", null]]);
  const urls = transport.mock.calls.map(call => String(call[0]));
  expect(urls.slice(0, 5).every(url => url.endsWith(`/api/v1/audio/operations/${id}?wait=25`))).toBe(true);
  expect(urls[5]).toContain(`/operations/${id}/result`);
  for (const call of transport.mock.calls) {
    expect(new Headers((call[1] as RequestInit).headers).get("X-Fluctara-Account-ID")).toBe("owner");
  }
});

it.each([
  [{ failure: { status: 503, detail: "Generative model is not configured" } }, 503, "Generative model is not configured"],
  [{ failure: { status: 422, detail: { environmental_mix_receipt: { passed: false } } } }, 422, "The previous render did not complete"],
  [{}, 409, "The previous render did not complete"],
])("reports a confirmed release with its recorded reason %#", async (extra, code, message) => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(status("released", extra)));
  const failure = await followAudioOperation(id).catch((error: unknown) => error);
  expect(failure).toBeInstanceOf(AudioGenerationError);
  expect(failure).toMatchObject({ released: true, status: code });
  expect((failure as Error).message).toContain(message);
});

it("keeps outcomes uncertain for server errors, unreadable status and waiting work", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ detail: "Audio result custody is unavailable" }, { status: 503 })));
  await expect(followAudioOperation(id)).rejects.toMatchObject({ released: false, status: 503, message: "Audio result custody is unavailable" });
  for (const response of [
    Response.json({ operation_id: "d".repeat(32), state: "queued", queued_ahead: 0 }),
    Response.json({ operation_id: id, state: "invented", queued_ahead: null }),
    Response.json({ operation_id: id, state: "queued", queued_ahead: -1 }),
    Response.json({ operation_id: id, state: "queued", queued_ahead: null }),
    Response.json({ operation_id: id, state: "running", queued_ahead: 0 }),
    Response.json({ operation_id: id, state: "released", queued_ahead: null, failure: { status: 200, detail: "ok" } }),
  ]) {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(response));
    await expect(followAudioOperation(id)).rejects.toThrow("Audio render status is unavailable.");
  }
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(status("waiting")));
  const progress: AudioRenderProgress[] = [];
  await expect(followAudioOperation(id, { onProgress: update => progress.push(update) })).rejects.toMatchObject({ released: false, status: 409 });
  expect(progress).toEqual([{ operation: id, state: "waiting", queuedAhead: null }]);
});

it("honours request throttling before polling again", async () => {
  vi.useFakeTimers();
  const transport = vi.fn()
    .mockResolvedValueOnce(new Response("slow down", { status: 429, headers: { "Retry-After": "7" } }))
    .mockResolvedValueOnce(status("completed"))
    .mockResolvedValueOnce(audio());
  vi.stubGlobal("fetch", transport);
  const pending = followAudioOperation(id);
  await vi.advanceTimersByTimeAsync(6_900);
  expect(transport).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(200);
  await expect(pending).resolves.toBeInstanceOf(Blob);
  expect(transport).toHaveBeenCalledTimes(3);
});

it("stops local waiting on abort without another request or a released claim", async () => {
  vi.useFakeTimers();
  const transport = vi.fn().mockResolvedValueOnce(new Response("", { status: 429, headers: { "Retry-After": "30" } }));
  vi.stubGlobal("fetch", transport);
  const controller = new AbortController();
  const pending = followAudioOperation(id, { signal: controller.signal });
  await vi.advanceTimersByTimeAsync(10);
  controller.abort();
  await expect(pending).rejects.toMatchObject({ name: "AbortError" });
  await vi.advanceTimersByTimeAsync(60_000);
  expect(transport).toHaveBeenCalledTimes(1);
});

it("treats a failed retained download as uncertain rather than released", async () => {
  vi.stubGlobal("fetch", vi.fn()
    .mockResolvedValueOnce(status("completed"))
    .mockResolvedValueOnce(Response.json({ detail: "Audio result custody is unavailable" }, { status: 503 })));
  await expect(followAudioOperation(id)).rejects.toMatchObject({ released: false, message: "Audio result custody is unavailable" });
});

it("validates accepted responses and describes progress", () => {
  expect(acceptedProgress({ operation_id: id, state: "queued", queued_ahead: 3 })).toEqual({ operation: id, state: "queued", queuedAhead: 3 });
  for (const value of [null, { operation_id: "short", state: "queued", queued_ahead: 0 }, { operation_id: id, state: "completed", queued_ahead: null }]) {
    expect(() => acceptedProgress(value)).toThrow(AudioGenerationError);
  }
  expect(renderProgressMessage({ operation: id, state: "queued", queuedAhead: 0 })).toBe("Queued · next to render…");
  expect(renderProgressMessage({ operation: id, state: "queued", queuedAhead: 1 })).toBe("Queued · 1 render ahead…");
  expect(renderProgressMessage({ operation: id, state: "queued", queuedAhead: 4 })).toBe("Queued · 4 renders ahead…");
  expect(renderProgressMessage({ operation: id, state: "running", queuedAhead: null })).toContain("Rendering on the server");
  expect(renderProgressMessage({ operation: id, state: "waiting", queuedAhead: null })).toContain("resubmitted");
});

it("follows an accepted generation request and surfaces a released refusal reason", async () => {
  const transport = vi.fn().mockResolvedValueOnce(accepted("queued", 1)).mockResolvedValueOnce(status("completed")).mockResolvedValueOnce(audio());
  vi.stubGlobal("fetch", transport);
  const progress: AudioRenderProgress[] = [];
  const blob = await generateAudio("binaural", body, undefined, "intent-one", "owner", update => progress.push(update));
  expect(new Uint8Array(await blob.arrayBuffer())).toEqual(wav);
  expect(progress).toEqual([{ operation: id, state: "queued", queuedAhead: 1 }]);
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ detail: "Generative model is not configured" }, {
    status: 409, headers: { "X-Fluctara-Operation-State": "released", "X-Fluctara-Failure-Recorded": "true" },
  })));
  await expect(generateAudio("generative", body, undefined, "intent-two")).rejects.toMatchObject({
    released: true, status: 409,
    message: "The render ended without a result: Generative model is not configured Generate again to start a new render.",
  });
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ detail: "Released resource intent requires a new deliberate operation" }, {
    status: 409, headers: { "X-Fluctara-Operation-State": "released" },
  })));
  await expect(generateAudio("binaural", body, undefined, "intent-three")).rejects.toMatchObject({
    released: true, message: "The previous render did not complete. Generate again to start a new render.",
  });
});

it("keeps the render identity across stopped waiting and clears it only on confirmed release", async () => {
  const controller = new AbortController();
  const transport = vi.fn().mockImplementationOnce(async () => accepted("running", null)).mockImplementationOnce(async () => {
    controller.abort();
    return status("running");
  });
  vi.stubGlobal("fetch", transport);
  const generation = new AudioGeneration("owner");
  await expect(generation.generate("binaural", body, controller.signal)).rejects.toMatchObject({ name: "AbortError" });
  const first = new Headers((transport.mock.calls[0][1] as RequestInit).headers).get("Idempotency-Key");
  expect(first).toMatch(/^[0-9a-f-]{36}$/);
  expect(sessionStorage.getItem("fluctara_audio_intents_v1")).toContain(first);
  transport.mockReset();
  transport.mockResolvedValueOnce(accepted("running", null)).mockResolvedValueOnce(status("released", {
    failure: { status: 500, detail: "Audio generation failed" },
  }));
  await expect(generation.generate("binaural", body)).rejects.toMatchObject({ released: true, status: 500 });
  expect(new Headers((transport.mock.calls[0][1] as RequestInit).headers).get("Idempotency-Key")).toBe(first);
  transport.mockReset();
  transport.mockResolvedValueOnce(audio());
  await generation.generate("binaural", body);
  expect(new Headers((transport.mock.calls[0][1] as RequestInit).headers).get("Idempotency-Key")).not.toBe(first);
  expect(sessionStorage.getItem("fluctara_audio_intents_v1")).toBeNull();
});

it("keeps a gateway failure status, bounds unreadable throttling and omits an absent account", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("<html>bad gateway</html>", { status: 502 })));
  await expect(followAudioOperation(id)).rejects.toMatchObject({ released: false, status: 502, message: "The audio could not be generated. The server cannot answer at the moment. Try again in a few minutes." });
  vi.useFakeTimers();
  const transport = vi.fn()
    .mockResolvedValueOnce(new Response("", { status: 429, headers: { "Retry-After": "soon" } }))
    .mockResolvedValueOnce(status("completed"))
    .mockResolvedValueOnce(audio());
  vi.stubGlobal("fetch", transport);
  const pending = followAudioOperation(id);
  await vi.advanceTimersByTimeAsync(900);
  expect(transport).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(200);
  await expect(pending).resolves.toBeInstanceOf(Blob);
  for (const call of transport.mock.calls) {
    expect(new Headers((call[1] as RequestInit).headers).has("X-Fluctara-Account-ID")).toBe(false);
  }
});

it("keeps the status when a refusal names no readable reason", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ detail: [{ loc: ["query", "wait"], msg: "Input should be less than or equal to 25" }] }, { status: 422 })));
  await expect(followAudioOperation(id)).rejects.toMatchObject({ released: false, status: 422, message: `The audio could not be generated. ${UNEXPLAINED_REFUSAL}` });
});

it("stops a throttled download on abort without retrying", async () => {
  const controller = new AbortController();
  const transport = vi.fn()
    .mockResolvedValueOnce(status("completed"))
    .mockImplementationOnce(async () => {
      controller.abort();
      return Response.json({ detail: "Rate limit exceeded" }, { status: 429, headers: { "Retry-After": "5" } });
    });
  vi.stubGlobal("fetch", transport);
  await expect(followAudioOperation(id, { signal: controller.signal })).rejects.toMatchObject({ status: 429 });
  expect(transport).toHaveBeenCalledTimes(2);
});

it("waits one second when a throttled download names no retry time", async () => {
  vi.useFakeTimers();
  const transport = vi.fn()
    .mockResolvedValueOnce(status("completed"))
    .mockResolvedValueOnce(Response.json({ detail: "Rate limit exceeded" }, { status: 429 }))
    .mockResolvedValueOnce(audio());
  vi.stubGlobal("fetch", transport);
  const pending = followAudioOperation(id);
  await vi.advanceTimersByTimeAsync(900);
  expect(transport).toHaveBeenCalledTimes(2);
  await vi.advanceTimersByTimeAsync(200);
  await expect(pending).resolves.toBeInstanceOf(Blob);
});

it.each([
  ["a network error", () => Promise.reject(new TypeError("Failed to fetch")), "Failed to fetch"],
  ["a stream failing without an error object", async () => new Response(new ReadableStream({ pull(controller) { controller.error("reset"); } })), "The generated audio could not be downloaded. Check your connection and try again."],
])("reports %s during download as an uncertain outcome", async (_name, download, message) => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(status("completed")).mockImplementationOnce(download));
  await expect(followAudioOperation(id)).rejects.toMatchObject({ released: false, status: 0, message });
});

it("waits out throttling of a completed download, then reports persistent refusal as uncertain", async () => {
  vi.useFakeTimers();
  const throttled = () => Response.json({ detail: "Rate limit exceeded" }, { status: 429, headers: { "Retry-After": "21" } });
  const transport = vi.fn().mockResolvedValueOnce(status("completed")).mockResolvedValueOnce(throttled()).mockResolvedValueOnce(audio());
  vi.stubGlobal("fetch", transport);
  const pending = followAudioOperation(id);
  await vi.advanceTimersByTimeAsync(20_900);
  expect(transport).toHaveBeenCalledTimes(2);
  await vi.advanceTimersByTimeAsync(200);
  await expect(pending).resolves.toBeInstanceOf(Blob);
  const refusals = vi.fn().mockResolvedValueOnce(status("completed")).mockImplementation(async () => throttled());
  vi.stubGlobal("fetch", refusals);
  const refused = followAudioOperation(id).catch((error: unknown) => error);
  await vi.advanceTimersByTimeAsync(70_000);
  expect(await refused).toMatchObject({ released: false, status: 429, message: "Rate limit exceeded" });
  expect(refusals).toHaveBeenCalledTimes(5);
});
