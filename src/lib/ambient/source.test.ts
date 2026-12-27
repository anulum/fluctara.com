// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Ambient catalogue freshness HTTP tests
import { createServer, type ServerResponse } from "node:http";
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";
import { nativePackets } from "../../../tests/ambient/fixtures";
import { refusalText } from "../failure-text";
import type { AmbientSource } from "./contracts";
import { HANGING_STEP_MS } from "../../../config/test/limits";
let revalidateAmbientSource: typeof import("./source").revalidateAmbientSource;

// Actual get_soundscape_source("procedural-gentle-rain", "1.0.0") response.
const catalogue = {
  schema_version: "fluctara.soundscape-library.v1", library_version: "2026.07.30",
  source_id: "procedural-gentle-rain", version: "1.0.0", lifecycle: "active",
  supersedes: "0.9.0", superseded_by: null, kind: "rain", title: "Gentle procedural rain",
  source_class: "procedural_synthetic", generator_algorithm: "fluctara-procedural-environment-v1",
  seed: 2703024129, third_party_assets: false, field_recording: false, capture_location: null,
  microphone: null, approved_use_window_seconds: 1800, loop_points: null,
  loop_strategy: "absolute_frame_continuation_without_loop",
  default_exclusions: ["sudden_thunder", "alarms", "voices", "wildlife_distress", "startling_events"],
  codec_variants: ["wav_pcm_s16le", "wav_pcm_s24le", "wav_ieee_float32le"],
};
const source = nativePackets[0].source;
let reply: (response: ServerResponse) => void;
const requests: { url?: string; method?: string; cache?: string }[] = [];
const server = createServer((request, response) => {
  requests.push({ url: request.url, method: request.method, cache: request.headers["cache-control"] });
  reply(response);
});
function respond(value: unknown = catalogue): void {
  reply = (response) => response.writeHead(200, { "Content-Type": "application/json; charset=utf-8" }).end(JSON.stringify(value));
}
beforeAll(async () => {
  respond();
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Missing loopback address");
  vi.stubEnv("NEXT_PUBLIC_API_BASE", `http://127.0.0.1:${address.port}`);
  ({ revalidateAmbientSource } = await import("./source"));
});
afterEach(() => { respond(); requests.length = 0; vi.unstubAllGlobals(); vi.useRealTimers(); });
afterAll(async () => {
  server.closeAllConnections();
  await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  vi.unstubAllEnvs();
});

it("revalidates real catalogue metadata against a native packet identity without caching", async () => {
  await revalidateAmbientSource(source, new AbortController().signal);
  expect(requests).toEqual([{
    method: "GET", url: "/api/v1/audio/soundscape-library/procedural-gentle-rain/versions/1.0.0",
    cache: "no-cache",
  }]);
});

it.each([
  ["schema_version", "future"], ["lifecycle", "withdrawn"], ["lifecycle", "superseded"],
  ["source_class", "field_recording"], ["source_id", "procedural-gentle-ocean"],
  ["version", "2.0.0"], ["kind", "wind"], ["seed", 2703024130],
  ["seed", 2 ** 53], ["seed", "2703024129"], ["generator_algorithm", "replacement"],
  ["approved_use_window_seconds", 1801],
])("refuses changed %s=%s even when the endpoint returns HTTP 200", async (key, value) => {
  respond({ ...catalogue, [key]: value });
  await expect(revalidateAmbientSource(source, new AbortController().signal)).rejects.toThrow(/no longer active/);
  expect(requests).toHaveLength(1);
});

it.each(["source_id", "source_version"])("rejects missing persisted %s before HTTP", async (key) => {
  const malformed = { ...source } as Partial<AmbientSource>;
  delete malformed[key as keyof AmbientSource];
  await expect(revalidateAmbientSource(malformed as AmbientSource, new AbortController().signal)).rejects.toThrow(/identity/);
  expect(requests).toHaveLength(0);
});

it.each([null, [], true, 3, "text"].map((value) => [value]))("rejects non-record JSON %s", async (value) => {
  respond(value);
  await expect(revalidateAmbientSource(source, new AbortController().signal)).rejects.toThrow(/catalogue record/);
});

it.each([403, 404, 410, 429, 503])("does not silently retry HTTP %s during resume", async (status) => {
  reply = (response) => response.writeHead(status).end("private diagnostic");
  await expect(revalidateAmbientSource(source, new AbortController().signal)).rejects.toThrow(refusalText(status));
  expect(requests).toHaveLength(1);
});

it.each(["{private diagnostic", Buffer.from([0xff])])("sanitises malformed JSON or UTF-8", async (body) => {
  reply = (response) => response.writeHead(200, { "Content-Type": "application/json" }).end(body);
  await expect(revalidateAmbientSource(source, new AbortController().signal)).rejects.toThrow("Invalid ambient catalogue JSON");
});

it.each([undefined, "text/html"])("rejects missing or incorrect content type %s", async (contentType) => {
  reply = (response) => response.writeHead(200, contentType ? { "Content-Type": contentType } : {}).end("{}");
  await expect(revalidateAmbientSource(source, new AbortController().signal)).rejects.toThrow(/catalogue response/);
});

it.each([true, false])("bounds oversized bodies with declared length=%s", async (declared) => {
  reply = (response) => {
    response.writeHead(200, { "Content-Type": "application/json", ...(declared ? { "Content-Length": "65537" } : {}) });
    response.write(" ".repeat(32768));
    response.end(" ".repeat(32769));
  };
  await expect(revalidateAmbientSource(source, new AbortController().signal)).rejects.toThrow(/response/);
});

it("freezes the expected identity before the asynchronous lookup", async () => {
  let waiting: ServerResponse | undefined;
  reply = (response) => { waiting = response; };
  const mutable = { ...source };
  const result = revalidateAmbientSource(mutable, new AbortController().signal);
  await vi.waitFor(() => expect(waiting).toBeDefined(), { timeout: HANGING_STEP_MS });
  mutable.kind = "wind";
  waiting!.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify(catalogue));
  await result;
});

it("aborts a stalled HTTP body and releases the socket", async () => {
  let waiting: ServerResponse | undefined;
  reply = (response) => { waiting = response; response.writeHead(200, { "Content-Type": "application/json" }); response.write("{"); };
  const controller = new AbortController();
  const result = expect(revalidateAmbientSource(source, controller.signal)).rejects.toThrow("selection replaced");
  await vi.waitFor(() => expect(waiting).toBeDefined(), { timeout: HANGING_STEP_MS });
  controller.abort(new Error("selection replaced"));
  await result;
  await vi.waitFor(() => expect(waiting!.destroyed).toBe(true), { timeout: HANGING_STEP_MS });
});

it.each([
  { source_id: "../private" }, { source_version: "latest" }, { source_version: `${"1".repeat(33)}.0.0` },
])("rejects invalid path identity %s before HTTP", async (override) => {
  await expect(revalidateAmbientSource({ ...source, ...override }, new AbortController().signal)).rejects.toThrow(/identity/);
  expect(requests).toHaveLength(0);
});

it("rejects already cancelled lookups before HTTP", async () => {
  const controller = new AbortController();
  controller.abort(new Error("stopped"));
  await expect(revalidateAmbientSource(source, controller.signal)).rejects.toThrow("stopped");
  expect(requests).toHaveLength(0);
});

it("times out stalled response bodies and clears its timer", async () => {
  vi.useFakeTimers();
  const cancel = vi.fn();
  vi.stubGlobal("fetch", vi.fn(async () => new Response(new ReadableStream({ cancel }), { headers: { "Content-Type": "application/json" } })));
  const result = expect(revalidateAmbientSource(source, new AbortController().signal)).rejects.toThrow(/timed out/);
  await vi.advanceTimersByTimeAsync(15000);
  await result;
  expect(cancel).toHaveBeenCalledTimes(1);
  expect(vi.getTimerCount()).toBe(0);
});

it("preserves a body read failure when reader cleanup also rejects", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => new Response(new ReadableStream({
    start(controller) { controller.error(new Error("connection lost")); },
  }), { headers: { "Content-Type": "application/json" } })));
  await expect(revalidateAmbientSource(source, new AbortController().signal)).rejects.toThrow("connection lost");
});

it("preserves timeout refusal when cancelling a broken stream rejects", async () => {
  vi.useFakeTimers();
  vi.stubGlobal("fetch", vi.fn(async () => new Response(new ReadableStream({
    cancel() { return Promise.reject(new Error("broken stream")); },
  }), { headers: { "Content-Type": "application/json" } })));
  const result = expect(revalidateAmbientSource(source, new AbortController().signal)).rejects.toThrow(/timed out/);
  await vi.advanceTimersByTimeAsync(15000);
  await result;
  expect(vi.getTimerCount()).toBe(0);
});
