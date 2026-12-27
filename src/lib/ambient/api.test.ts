// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Ambient HTTP delivery boundary tests
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { webcrypto } from "node:crypto";
import { nativePackets } from "../../../tests/ambient/fixtures";
import { refusalText } from "../failure-text";
import { fetchAmbientChunk } from "./api";

const fixture = nativePackets[0];
function packetResponse(): Response {
  return new Response(fixture.packet.slice(0), { headers: { "Content-Type": "application/octet-stream" } });
}
beforeEach(() => {
  // Session rotation is serialised through the origin Web Lock; JSDOM has none, so queue in order.
  let tail = Promise.resolve<unknown>(undefined);
  Object.defineProperty(navigator, "locks", { configurable: true, value: {
    request: (_name: string, action: () => unknown) => {
      const result = tail.then(action); tail = result.catch(() => undefined); return result;
    },
  } });
});
afterEach(() => {
  vi.unstubAllGlobals(); vi.useRealTimers(); localStorage.clear(); Reflect.deleteProperty(navigator, "locks");
});

it("uses actual cookie/CSRF client and one shared login refresh before decoding native PCM", async () => {
  vi.stubGlobal("crypto", webcrypto);
  localStorage.setItem("fluctara_csrf", "test-csrf");
  const fetch = vi.fn().mockResolvedValueOnce(new Response(null, { status: 401 }))
    .mockResolvedValueOnce(Response.json({ csrf: "rotated-test-csrf" })).mockImplementationOnce(packetResponse);
  vi.stubGlobal("fetch", fetch);
  const chunk = await fetchAmbientChunk(fixture.request, fixture.source, new AbortController().signal);
  expect(chunk.pcm.some((value) => value !== 0)).toBe(true);
  expect(fetch).toHaveBeenCalledTimes(3);
  expect(fetch.mock.calls[0][1]).toMatchObject({ credentials: "include", cache: "no-store", headers: { "X-CSRF-Token": "test-csrf" } });
  expect(fetch.mock.calls[1][0]).toMatch(/auth\/refresh$/);
  expect(fetch.mock.calls[2][1].headers["X-CSRF-Token"]).toBe("rotated-test-csrf");
});

it.each([403, 404, 410, 422, 500])("does not retry terminal HTTP %s", async (status) => {
  const fetch = vi.fn().mockResolvedValue(new Response(null, { status }));
  vi.stubGlobal("fetch", fetch);
  await expect(fetchAmbientChunk(fixture.request, fixture.source, new AbortController().signal)).rejects.toThrow(`The ambient sound is not available. ${refusalText(status)}`);
  expect(fetch).toHaveBeenCalledTimes(1);
});

it("retries transient network/503 failures with bounded delays, but never corrupt PCM", async () => {
  vi.useFakeTimers();
  vi.stubGlobal("crypto", webcrypto);
  const fetch = vi.fn().mockRejectedValueOnce(new TypeError("offline"))
    .mockResolvedValueOnce(new Response(null, { status: 503 })).mockImplementationOnce(packetResponse);
  vi.stubGlobal("fetch", fetch);
  const promise = fetchAmbientChunk(fixture.request, fixture.source, new AbortController().signal);
  await vi.advanceTimersByTimeAsync(499);
  expect(fetch).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(1);
  expect(fetch).toHaveBeenCalledTimes(2);
  await vi.advanceTimersByTimeAsync(1000);
  expect((await promise).pcm.length).toBe(2048);
  fetch.mockReset().mockResolvedValue(new Response(new ArrayBuffer(4), { headers: { "Content-Type": "application/octet-stream" } }));
  await expect(fetchAmbientChunk(fixture.request, fixture.source, new AbortController().signal)).rejects.toThrow(/integrity/);
  expect(fetch).toHaveBeenCalledTimes(1);
});

it("caps Retry-After and stops after three retries", async () => {
  vi.useFakeTimers();
  const fetch = vi.fn().mockImplementation(() => Promise.resolve(new Response(null, { status: 429, headers: { "Retry-After": "120" } })));
  vi.stubGlobal("fetch", fetch);
  const result = expect(fetchAmbientChunk(fixture.request, fixture.source, new AbortController().signal)).rejects.toThrow("The server is busy. Wait a minute and try again.");
  await vi.advanceTimersByTimeAsync(29999);
  expect(fetch).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(60001);
  await result;
  expect(fetch).toHaveBeenCalledTimes(4);
});

it.each([null, "invalid", "0", "-1", "Wed, 01 Jan 2031 00:00:00 GMT"])("handles Retry-After %s without an unbounded wait", async (value) => {
  vi.useFakeTimers();
  vi.stubGlobal("crypto", webcrypto);
  const fetch = vi.fn().mockResolvedValueOnce(new Response(null, { status: 429,
    headers: value === null ? {} : { "Retry-After": value } })).mockImplementationOnce(packetResponse);
  vi.stubGlobal("fetch", fetch);
  const result = fetchAmbientChunk(fixture.request, fixture.source, new AbortController().signal);
  await vi.advanceTimersByTimeAsync(value?.startsWith("Wed") ? 30000 : 500);
  expect((await result).pcm.length).toBe(2048);
  expect(fetch).toHaveBeenCalledTimes(2);
});

it("times out body reads on every bounded attempt and releases the readers", async () => {
  vi.useFakeTimers();
  const cancelled = vi.fn();
  vi.stubGlobal("fetch", vi.fn(() => Promise.resolve(new Response(new ReadableStream({ cancel: cancelled }), {
    headers: { "Content-Type": "application/octet-stream" },
  }))));
  const result = expect(fetchAmbientChunk(fixture.request, fixture.source, new AbortController().signal)).rejects.toThrow(/timed out/);
  await vi.advanceTimersByTimeAsync(63500);
  await result;
  expect(cancelled).toHaveBeenCalledTimes(4);
  expect(vi.getTimerCount()).toBe(0);
});

it("aborts stalled bodies and retry delays without retaining readers or requests", async () => {
  vi.useFakeTimers();
  const cancelled = vi.fn();
  const fetch = vi.fn().mockResolvedValue(new Response(new ReadableStream({ cancel: cancelled }), { headers: { "Content-Type": "application/octet-stream" } }));
  vi.stubGlobal("fetch", fetch);
  const controller = new AbortController();
  const result = expect(fetchAmbientChunk(fixture.request, fixture.source, controller.signal)).rejects.toThrow();
  await vi.advanceTimersByTimeAsync(1);
  controller.abort();
  await result;
  expect(cancelled).toHaveBeenCalledTimes(1);
  fetch.mockImplementation(() => Promise.reject(new TypeError("offline")));
  const retry = new AbortController();
  const retried = expect(fetchAmbientChunk(fixture.request, fixture.source, retry.signal)).rejects.toThrow();
  await vi.advanceTimersByTimeAsync(1);
  retry.abort();
  await retried;
  expect(vi.getTimerCount()).toBe(0);
});

it("refuses oversized or mislabeled bodies before PCM allocation grows", async () => {
  for (const response of [new Response("bad"), new Response(null, { headers: { "Content-Type": "application/octet-stream" } }),
    new Response("bad", { headers: { "Content-Type": "application/octet-stream", "Content-Length": "99999999" } }),
    new Response(new Uint8Array(500000), { headers: { "Content-Type": "application/octet-stream" } })]) {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(response));
    await expect(fetchAmbientChunk(fixture.request, fixture.source, new AbortController().signal)).rejects.toThrow(/integrity/);
  }
});

it.each([404, 410, 422, 200])("preserves refusal when HTTP %s body cancellation rejects", async (status) => {
  vi.useFakeTimers();
  const fetch = vi.fn(() => Promise.resolve(new Response(new ReadableStream({
    cancel() { return Promise.reject(new Error("body cleanup failed")); },
  }), { status, headers: { "Content-Type": "text/plain" } })));
  vi.stubGlobal("fetch", fetch);
  const result = expect(fetchAmbientChunk(fixture.request, fixture.source, new AbortController().signal))
    .rejects.toThrow(status === 200 ? /integrity/ : refusalText(status));
  await vi.advanceTimersByTimeAsync(3500);
  await result;
  expect(fetch).toHaveBeenCalledTimes(1);
});

it("retains cancellation custody when the underlying reader's cancel hook rejects", async () => {
  vi.useFakeTimers();
  const cancelled = vi.fn(() => Promise.reject(new Error("cleanup failed")));
  const body = new ReadableStream({ cancel: cancelled });
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(body, { headers: { "Content-Type": "application/octet-stream" } })));
  const controller = new AbortController();
  const reason = new Error("owner stopped playback");
  const result = expect(fetchAmbientChunk(fixture.request, fixture.source, controller.signal)).rejects.toBe(reason);
  await vi.advanceTimersByTimeAsync(1);
  controller.abort(reason);
  await result;
  expect(cancelled).toHaveBeenCalledTimes(1);
  expect(body.locked).toBe(false);
  expect(vi.getTimerCount()).toBe(0);
});

it("releases errored readers without replacing the transport failure", async () => {
  vi.useFakeTimers();
  const reason = new Error("body transport failed");
  const bodies: ReadableStream[] = [];
  vi.stubGlobal("fetch", vi.fn(() => {
    const body = new ReadableStream({ start(controller) { controller.error(reason); } });
    bodies.push(body);
    return Promise.resolve(new Response(body, { headers: { "Content-Type": "application/octet-stream" } }));
  }));
  const result = expect(fetchAmbientChunk(fixture.request, fixture.source, new AbortController().signal)).rejects.toBe(reason);
  await vi.advanceTimersByTimeAsync(3500);
  await result;
  expect(bodies.length).toBe(4);
  expect(bodies.every((body) => !body.locked)).toBe(true);
  expect(vi.getTimerCount()).toBe(0);
});
