// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Audio resource client recovery behaviour
import { afterEach, expect, it, vi } from "vitest";
import { readAudioOperations, readAudioResult, readAudioUsage, reconcileAudioOperation } from "./audio-resources";

// Controlled transport failures supplement the real native/browser suite.
// These cases do not establish server ownership or process-quiescence proof.
const id = "a".repeat(32);
const capacity = {
  scope: "technical-audio-operations.v1", tier: "member", limit: 100, remaining: 93,
  reserved: 1, running: 2, completed: 4, window_start: 1_000, resets_at: 87_400,
};
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals(); localStorage.clear(); });

it("returns internally consistent account capacity and sends the account boundary", async () => {
  const transport = vi.fn().mockResolvedValue(Response.json(capacity));
  vi.stubGlobal("fetch", transport);
  await expect(readAudioUsage("owner")).resolves.toEqual(capacity);
  expect(transport).toHaveBeenCalledWith(expect.stringContaining("/audio/usage"), expect.objectContaining({
    credentials: "include", method: "GET", headers: { "X-Fluctara-Account-ID": "owner" },
  }));
});

it.each([
  null, [], { ...capacity, scope: "unknown" }, { ...capacity, tier: 3 },
  ...["limit", "remaining", "reserved", "running", "completed"].map(field => ({ ...capacity, [field]: -1 })),
  { ...capacity, window_start: "yesterday" }, { ...capacity, resets_at: 1.5 },
])("refuses malformed capacity %#", async value => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json(value)));
  await expect(readAudioUsage("owner")).rejects.toThrow("Audio capacity response is unavailable");
});

it.each([
  { ...capacity, remaining: 94 },
  { ...capacity, window_start: null },
  { ...capacity, resets_at: 87_401 },
])("refuses internally inconsistent capacity %#", async value => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json(value)));
  await expect(readAudioUsage("owner")).rejects.toThrow("Audio capacity response is inconsistent");
});

it("accepts an unused capacity window", async () => {
  const unused = { ...capacity, remaining: 100, reserved: 0, running: 0, completed: 0, window_start: null, resets_at: null };
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json(unused)));
  await expect(readAudioUsage("owner")).resolves.toEqual(unused);
});

/** Build a server receipt with its queue projection. */
function receipt(status: string, state: string, extra: Record<string, unknown> = {}): Record<string, unknown> {
  return { operation_id: id, status, state, queued_ahead: null, failure: null, ...extra };
}

it("returns a validated operation page with queue states and encodes its cursor", async () => {
  const rows = [
    ["reserved", "queued", { queued_ahead: 2 }], ["reserved", "waiting", {}], ["started", "running", {}],
    ["succeeded", "completed", {}], ["released", "released", { failure: { status: 503, detail: "Generative model is not configured" } }],
    ["released", "released", { failure: { status: 422, detail: { environmental_mix_receipt: { passed: false } } } }],
  ] as const;
  const operations = rows.map(([status, state, extra], index) => ({
    ...receipt(status, state, extra), operation_id: index.toString(16).padStart(32, "0"),
  }));
  const transport = vi.fn().mockResolvedValue(Response.json({ operations, next_cursor: id }));
  vi.stubGlobal("fetch", transport);
  const page = await readAudioOperations("owner", "a cursor");
  expect(page.next_cursor).toBe(id);
  expect(page.operations.map(row => [row.status, row.state, row.queued_ahead, row.failure_detail])).toEqual([
    ["reserved", "queued", 2, null], ["reserved", "waiting", null, null], ["started", "running", null, null],
    ["succeeded", "completed", null, null], ["released", "released", null, "Generative model is not configured"],
    ["released", "released", null, "The render failed."],
  ]);
  expect(transport.mock.calls[0][0]).toContain("after=a%20cursor");
});

it.each([
  null,
  { operations: {}, next_cursor: null },
  { operations: [], next_cursor: "not-a-cursor" },
  { operations: [{ operation_id: "short", status: "succeeded" }], next_cursor: null },
  { operations: [{ operation_id: id, status: "unknown" }], next_cursor: null },
  { operations: [{ operation_id: id, status: "succeeded" }], next_cursor: null },
  { operations: [receipt("reserved", "completed")], next_cursor: null },
  { operations: [receipt("started", "running", { queued_ahead: 1 })], next_cursor: null },
  { operations: [receipt("reserved", "queued", { queued_ahead: -1 })], next_cursor: null },
  { operations: [receipt("reserved", "queued")], next_cursor: null },
  { operations: [receipt("reserved", "waiting", { queued_ahead: 0 })], next_cursor: null },
  { operations: [receipt("released", "released", { failure: { detail: 7 } })], next_cursor: null },
])("refuses an invalid operation page %#", async value => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json(value)));
  await expect(readAudioOperations("owner")).rejects.toThrow(/result (list|receipt) is unavailable/);
});

it("refuses an invalid result identity before transport", async () => {
  const transport = vi.fn(); vi.stubGlobal("fetch", transport);
  await expect(readAudioResult("owner", "short")).rejects.toThrow("Invalid audio result");
  expect(transport).not.toHaveBeenCalled();
});

it("keeps a result without a declared media type as an untyped download", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(new ReadableStream({
    start(controller) { controller.enqueue(new Uint8Array([82, 73, 70, 70])); controller.close(); },
  }))));
  await expect(readAudioResult("owner", id)).resolves.toMatchObject({ size: 4, type: "" });
});

it("cancels quietly when the caller aborts after the connection has already failed", async () => {
  let stream!: ReadableStreamDefaultController<Uint8Array>;
  let reading!: () => void;
  const readStarted = new Promise<void>(resolve => { reading = resolve; });
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(new ReadableStream({
    start(controller) { stream = controller; },
    pull() { reading(); return new Promise(() => undefined); },
  }, { highWaterMark: 0 }))));
  const unhandled = vi.fn();
  process.on("unhandledRejection", unhandled);
  try {
    const controller = new AbortController();
    const pending = readAudioResult("owner", id, controller.signal);
    await readStarted;
    stream.error(new TypeError("network connection lost"));
    controller.abort();
    await expect(pending).rejects.toMatchObject({ name: "AbortError" });
    await new Promise(resolve => setTimeout(resolve, 10));
    expect(unhandled).not.toHaveBeenCalled();
  } finally {
    process.off("unhandledRejection", unhandled);
  }
});

it("preserves a result endpoint refusal", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ detail: "Result is unavailable" }, { status: 503 })));
  await expect(readAudioResult("owner", id)).rejects.toThrow("Result is unavailable");
});

it("retains the result endpoint status when its detail is not text", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ detail: 503 }, { status: 503 })));
  await expect(readAudioResult("owner", id)).rejects.toThrow("Your stored audio is not available. The server cannot answer at the moment.");
});

it("times out when result headers never arrive", async () => {
  vi.useFakeTimers();
  vi.stubGlobal("fetch", vi.fn().mockImplementation((_url: string, options: RequestInit) => new Promise((_resolve, reject) => {
    options.signal?.addEventListener("abort", () => reject(options.signal?.reason), { once: true });
  })));
  const pending = readAudioResult("owner", id);
  const rejected = expect(pending).rejects.toMatchObject({ name: "TimeoutError" });
  await vi.advanceTimersByTimeAsync(15_000);
  await rejected;
});

it("returns an empty typed result when the response has no body stream", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { headers: { "Content-Type": "audio/wav" } })));
  await expect(readAudioResult("owner", id)).resolves.toMatchObject({ size: 0, type: "audio/wav", carrier: null });
});

it("keeps the carrier and delivered level a tonal render names, streamed or whole", async () => {
  const headers = { "Content-Type": "audio/wav", "X-Fluctara-Carrier-Hz": "432.5", "X-Fluctara-Carrier-Level-dBFS": "-7.25" };
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(new ReadableStream({
    start(controller) { controller.enqueue(new Uint8Array([82, 73, 70, 70])); controller.close(); },
  }), { headers })));
  const streamed = await readAudioResult("owner", id);
  expect(streamed).toBeInstanceOf(Blob);
  expect(streamed).toMatchObject({ size: 4, type: "audio/wav", carrier: { carrierHz: 432.5, levelDbfs: -7.25 } });

  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { headers: { ...headers, "X-Fluctara-Carrier-Level-dBFS": "silent" } })));
  await expect(readAudioResult("owner", id)).resolves.toMatchObject({ size: 0, carrier: { carrierHz: 432.5, levelDbfs: null } });
});

it("returns the response's own blob, marked with its carrier, when there is no body stream", async () => {
  const whole = new Blob(["RIFF"], { type: "audio/wav" });
  const response = new Response(null, { headers: { "X-Fluctara-Carrier-Hz": "200", "X-Fluctara-Carrier-Level-dBFS": "-12" } });
  vi.spyOn(response, "blob").mockResolvedValueOnce(whole);
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(response));
  const result = await readAudioResult("owner", id);
  expect(result).toBe(whole);
  expect(result.carrier).toEqual({ carrierHz: 200, levelDbfs: -12 });
});

it("propagates a result stream failure", async () => {
  const failure = new Error("connection reset");
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(new ReadableStream({ pull(controller) { controller.error(failure); } }))));
  await expect(readAudioResult("owner", id)).rejects.toBe(failure);
});

it("allows a result transfer to outlive the request timeout while bytes keep arriving", async () => {
  vi.useFakeTimers();
  let stream!: ReadableStreamDefaultController<Uint8Array>;
  const response = new Response(new ReadableStream({ start(controller) { stream = controller; } }), {
    headers: { "Content-Type": "audio/wav" },
  });
  vi.stubGlobal("fetch", vi.fn().mockImplementation((_url: string, options: RequestInit) => {
    options.signal?.addEventListener("abort", () => stream.error(options.signal?.reason), { once: true });
    return Promise.resolve(response);
  }));
  const pending = readAudioResult("owner", id);
  await vi.advanceTimersByTimeAsync(14_000); stream.enqueue(new Uint8Array([1, 2]));
  await vi.advanceTimersByTimeAsync(14_000); stream.enqueue(new Uint8Array([3])); stream.close();
  await expect(pending).resolves.toMatchObject({ size: 3, type: "audio/wav" });
  vi.useRealTimers();
});

it("cancels a result transfer that stops producing bytes", async () => {
  vi.useFakeTimers();
  const cancelled = vi.fn();
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(new ReadableStream({ cancel: cancelled }))));
  const pending = readAudioResult("owner", id);
  const rejected = expect(pending).rejects.toMatchObject({ name: "TimeoutError" });
  await vi.advanceTimersByTimeAsync(15_000);
  await rejected;
  expect(cancelled).toHaveBeenCalledTimes(1);
  vi.useRealTimers();
});

it("preserves caller cancellation while a result transfer is active", async () => {
  let reading!: () => void;
  const readStarted = new Promise<void>(resolve => { reading = resolve; });
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(new ReadableStream({
    pull() { reading(); return new Promise(() => undefined); },
  }, { highWaterMark: 0 }))));
  const controller = new AbortController();
  const pending = readAudioResult("owner", id, controller.signal);
  await readStarted;
  controller.abort();
  await expect(pending).rejects.toMatchObject({ name: "AbortError" });
});

it("sends a bound CSRF-protected recovery request and accepts the exact terminal receipt", async () => {
  localStorage.setItem("fluctara_csrf", "synthetic-csrf");
  const transport = vi.fn().mockResolvedValue(Response.json(receipt("released", "released")));
  vi.stubGlobal("fetch", transport);
  await expect(reconcileAudioOperation("owner", id)).resolves.toEqual({
    operation_id: id, status: "released", state: "released", queued_ahead: null, failure_detail: null,
  });
  expect(transport).toHaveBeenCalledTimes(1);
  const [url, options] = transport.mock.calls[0];
  expect(url).toContain(`/operations/${id}/reconcile`);
  expect(options).toMatchObject({ method: "POST", credentials: "include", headers: {
    "X-Fluctara-Account-ID": "owner", "X-CSRF-Token": "synthetic-csrf",
  } });
});

it.each([
  [409, { detail: "Worker quiescence provenance is unavailable" }, "Worker quiescence provenance is unavailable"],
  [503, { detail: "Audio result custody is unavailable" }, "Audio result custody is unavailable"],
])("preserves server refusal %s without retry or false completion", async (status, body, message) => {
  const transport = vi.fn().mockResolvedValue(Response.json(body, { status }));
  vi.stubGlobal("fetch", transport);
  await expect(reconcileAudioOperation("owner", id)).rejects.toThrow(message);
  expect(transport).toHaveBeenCalledTimes(1);
});

it("retains intermediary HTTP status when the failure is not JSON", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("unavailable", { status: 502 })));
  await expect(reconcileAudioOperation("owner", id)).rejects.toThrow("Your stored audio is not available. The server cannot answer at the moment.");
});

it.each([
  [{ ...receipt("released", "released"), operation_id: "b".repeat(32) }, "different operation"],
  [{ operation_id: id, status: "unknown" }, "receipt is unavailable"],
  [receipt("released", "running"), "receipt is unavailable"],
])("refuses an inconsistent recovery receipt", async (body, message) => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json(body)));
  await expect(reconcileAudioOperation("owner", id)).rejects.toThrow(message);
});

it("refuses an invalid recovery identity before transport", async () => {
  const transport = vi.fn(); vi.stubGlobal("fetch", transport);
  await expect(reconcileAudioOperation("owner", "../usage")).rejects.toThrow("Invalid audio result");
  expect(transport).not.toHaveBeenCalled();
});

it("rejects a pre-aborted action without issuing recovery", async () => {
  const transport = vi.fn().mockResolvedValue(Response.json(receipt("released", "released")));
  vi.stubGlobal("fetch", transport);
  const controller = new AbortController(); controller.abort();
  await expect(reconcileAudioOperation("owner", id, controller.signal)).rejects.toMatchObject({ name: "AbortError" });
  expect(transport).not.toHaveBeenCalled();
});

it("discards a receipt whose body finishes after the caller aborts", async () => {
  const response = Response.json(receipt("released", "released"));
  const parsed = await response.clone().json();
  let finish!: () => void;
  const gate = new Promise<void>(resolve => { finish = resolve; });
  vi.spyOn(response, "json").mockImplementation(async () => { await gate; return parsed; });
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(response));
  const controller = new AbortController();
  const pending = reconcileAudioOperation("owner", id, controller.signal);
  await Promise.resolve();
  controller.abort(); finish();
  await expect(pending).rejects.toMatchObject({ name: "AbortError" });
});
