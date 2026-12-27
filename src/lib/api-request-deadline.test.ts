// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Finite API deadline through real HTTP response bodies
import { createServer, type Server, type ServerResponse } from "node:http";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { combineAbortSignals } from "./abort-signals";
import { api, API_REQUEST_TIMEOUT_MS, authenticatedFetch, authenticatedJson } from "./api";
import { followAudioOperation } from "./audio-render-queue";
import { readAudioResult, readAudioUsage } from "./audio-resources";
import { FindingsClient, findingSessionGeneration } from "./evidence-findings/client";
import { loadOverview } from "./progress/client";
import { sessionEpoch } from "./session-transition";
import { SleepClient } from "./sleep/client";
import { fetchRoomSnapshot } from "./together/client";
import { HANGING_STEP_MS } from "../../config/test/limits";

const TIMEOUT_MESSAGE = "Request timed out. Please try again.";
const EXPORT = "/api/v1/privacy/sovereignty/export";
const REFRESH = "/api/v1/auth/refresh";
const ACCOUNT = "compat-owner";
const DELIVERED = "a".repeat(32);
const DENIED = "b".repeat(32);
const RETAINED = "c".repeat(32);
const DELIVERED_RESULT = `/api/v1/audio/operations/${DELIVERED}/result`;
const DENIED_RESULT = `/api/v1/audio/operations/${DENIED}/result`;
const WAV = Buffer.from("524946462600000057415645666d74201000000001000100401f0000803e00000200100064617461020000000000", "hex");
const signalAny = Object.getOwnPropertyDescriptor(AbortSignal, "any");

let server: Server;
let requested: Map<string, number>;
let observedHeaders: Set<string>;
let cancelledBodies: Set<string>;
let trickleExport: boolean;
let afterRefreshBody: (() => void) | undefined;

function disableNativeSignalAny(): void {
  Reflect.deleteProperty(AbortSignal, "any");
  expect(Reflect.get(AbortSignal, "any")).toBeUndefined();
}

function stall(response: ServerResponse, status: number, type = "application/json"): void {
  response.writeHead(status, { "Content-Type": type });
  response.write("{");
}

function sendJson(response: ServerResponse, payload: object = { csrf: "rotated", ok: true }): void {
  response.writeHead(200, { "Content-Type": "application/json" });
  response.end(JSON.stringify(payload));
}

async function waitForHeader(path: string): Promise<void> {
  await vi.waitFor(() => expect(observedHeaders.has(path)).toBe(true), { timeout: HANGING_STEP_MS });
}

beforeEach(async () => {
  localStorage.clear();
  requested = new Map();
  observedHeaders = new Set();
  cancelledBodies = new Set();
  trickleExport = false;
  afterRefreshBody = undefined;
  let brokenRetry: ServerResponse | undefined;
  server = createServer((request, response) => {
    const url = new URL(request.url ?? "/", "http://localhost");
    const path = url.pathname;
    const count = (requested.get(path) ?? 0) + 1;
    requested.set(path, count);
    request.resume();
    response.once("close", () => {
      if (!response.writableEnded) cancelledBodies.add(path);
    });

    if (path === "/api/v1/auth/me") {
      sendJson(response, { id: ACCOUNT });
      return;
    }
    if (path === DELIVERED_RESULT) {
      response.writeHead(200, { "Content-Type": "audio/wav" });
      response.end(WAV);
      return;
    }
    if (path === DENIED_RESULT) {
      response.writeHead(403, { "Content-Type": "application/json" });
      response.end(JSON.stringify({ detail: "Result is unavailable" }));
      return;
    }
    if (path === REFRESH && brokenRetry) {
      brokenRetry.destroy();
      setTimeout(() => sendJson(response), 60);
      return;
    }
    if (path === REFRESH && requested.has("/cancel-rotation")) {
      stall(response, 200);
      return;
    }
    if (path === "/fast" || path === REFRESH || (path === "/broken-retry" && count > 1)) {
      sendJson(response);
      return;
    }
    if (path === "/no-headers") return;
    if ((path === "/retry" && count === 1) || path === "/cancel-queued-refresh"
      || path === "/cancel-rotation" || path === "/cancel-after-rotation") {
      stall(response, 401);
      return;
    }
    if (path === "/broken-retry") {
      brokenRetry = response;
      stall(response, 401);
      return;
    }
    if (path === EXPORT) {
      if (trickleExport && url.searchParams.get("format") === "human") {
        response.writeHead(200, { "Content-Type": "text/plain" });
        response.write("privacy ");
        const middle = setTimeout(() => response.write("export "), 8_000);
        const end = setTimeout(() => response.end("complete"), 16_000);
        response.once("close", () => {
          clearTimeout(middle);
          clearTimeout(end);
        });
        return;
      }
      stall(response, url.searchParams.get("format") === "human" ? 403 : 200, "application/octet-stream");
      return;
    }
    stall(response, path === "/error" ? 503 : 200);
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Missing loopback port");
  const origin = `http://127.0.0.1:${address.port}`;
  const fetchFromNetwork = globalThis.fetch.bind(globalThis);
  vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input), origin);
    // Only the destination is redirected into the disposable listener.
    const response = await fetchFromNetwork(origin + url.pathname + url.search, init);
    observedHeaders.add(url.pathname);
    const notify = afterRefreshBody;
    if (url.pathname === REFRESH && notify) {
      const readBody = response.json.bind(response);
      vi.spyOn(response, "json").mockImplementation(async () => {
        const value: unknown = await readBody();
        notify();
        return value;
      });
    }
    return response;
  });

  let tail = Promise.resolve<unknown>(undefined);
  Object.defineProperty(navigator, "locks", {
    configurable: true,
    value: {
      request: (_name: string, action: () => unknown) => {
        const pending = tail.then(action);
        tail = pending.catch(() => undefined);
        return pending;
      },
    },
  });
});

const boundedClients: {
  name: string;
  paths: string[];
  request: (signal: AbortSignal) => Promise<unknown>;
}[] = [
  {
    name: "audio render status",
    paths: ["/api/v1/audio/operations/pending"],
    request: (signal) => followAudioOperation("pending", { owner: ACCOUNT, signal }),
  },
  {
    name: "audio usage",
    paths: ["/api/v1/audio/usage"],
    request: (signal) => readAudioUsage(ACCOUNT, signal),
  },
  {
    name: "retained audio result",
    paths: [`/api/v1/audio/operations/${RETAINED}/result`],
    request: (signal) => readAudioResult(ACCOUNT, RETAINED, signal),
  },
  {
    name: "evidence findings",
    paths: ["/api/v1/evidence-findings"],
    request: (signal) => new FindingsClient(ACCOUNT, findingSessionGeneration(), signal).list("", "", 10),
  },
  {
    name: "progress fan-out",
    paths: ["summary", "achievements", "level"].map((resource) => `/api/v1/progress/${resource}`),
    request: (signal) => loadOverview(ACCOUNT, signal),
  },
  {
    name: "sleep fan-out",
    paths: ["sessions", "dreams", "circadian", "stages"].map((resource) => `/api/v1/sleep/${resource}`),
    request: (signal) => new SleepClient(ACCOUNT).load(signal),
  },
  {
    name: "Together room",
    paths: ["/api/v1/sessions/group/rooms/active"],
    request: (signal) => fetchRoomSnapshot("active", signal),
  },
];

describe("browser cancellation compatibility", () => {
  it.each(boundedClients)("cancels the real $name HTTP body without the native combiner", async ({ paths, request }) => {
    disableNativeSignalAny();
    const lifetime = new AbortController();
    const rejected = expect(request(lifetime.signal)).rejects.toBeDefined();
    await Promise.all(paths.map(waitForHeader));
    lifetime.abort(new Error("Leave workspace"));
    await rejected;
    await vi.waitFor(() => {
      for (const path of paths) expect(cancelledBodies).toContain(path);
    }, { timeout: HANGING_STEP_MS });
  });

  it("disconnects the retained audio caller after success and refusal", async () => {
    disableNativeSignalAny();
    const lifetime = new AbortController();
    const remove = vi.spyOn(lifetime.signal, "removeEventListener");
    const result = await readAudioResult(ACCOUNT, DELIVERED, lifetime.signal);
    expect(result.type).toBe("audio/wav");
    expect(new Uint8Array(await result.arrayBuffer())).toEqual(new Uint8Array(WAV));
    expect(remove).toHaveBeenCalledWith("abort", expect.any(Function));
    remove.mockClear();
    await expect(readAudioResult(ACCOUNT, DENIED, lifetime.signal)).rejects.toThrow("Result is unavailable");
    expect(remove).toHaveBeenCalledWith("abort", expect.any(Function));
  });

  it("preserves an already-aborted operation lifetime without dispatching", async () => {
    disableNativeSignalAny();
    const caller = new AbortController();
    const deadline = new AbortController();
    deadline.abort(new Error("Previous deadline elapsed"));
    const { signal } = combineAbortSignals(caller.signal, deadline.signal);
    await expect(authenticatedFetch("/unused-deadline", { signal })).rejects.toBe(deadline.signal.reason);
    expect(requested.size).toBe(0);
  });
});

afterEach(async () => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  if (signalAny) Object.defineProperty(AbortSignal, "any", signalAny);
  Reflect.deleteProperty(navigator, "locks");
  server.closeAllConnections();
  await new Promise<void>((resolve, reject) =>
    server.close((error) => error ? reject(error) : resolve()));
});

describe("finite authenticated transport", () => {
  it("gives a request fifteen seconds", () => {
    // The clients of the journals, the findings, the rooms and the audio use the same limit.
    expect(API_REQUEST_TIMEOUT_MS).toBe(15_000);
  });

  it("ends a completed JSON operation and clears its deadline", async () => {
    const start = vi.spyOn(window, "setTimeout");
    const stop = vi.spyOn(window, "clearTimeout");
    await expect(authenticatedJson("/fast")).resolves.toMatchObject({ ok: true });
    const index = start.mock.calls.findIndex(([, delay]) => delay === API_REQUEST_TIMEOUT_MS);
    expect(index).toBeGreaterThanOrEqual(0);
    expect(stop).toHaveBeenCalledWith(start.mock.results[index].value);
  });

  it.each([false, true])("preserves cancellation after headers, compatibility fallback %s", async (fallback) => {
    if (fallback) disableNativeSignalAny();
    const cause = new Error("Navigation cancelled");
    const jsonAbort = new AbortController();
    const json = authenticatedJson("/cancel-json", { signal: jsonAbort.signal });
    const failedJson = expect(json).rejects.toBe(cause);
    await waitForHeader("/cancel-json");
    jsonAbort.abort(cause);
    await failedJson;

    const rawAbort = new AbortController();
    const response = await authenticatedFetch("/cancel-raw", { signal: rawAbort.signal });
    expect(response.body).not.toBeNull();
    const body = response.text();
    const failedBody = expect(body).rejects.toBeDefined();
    rawAbort.abort(cause);
    await failedBody;
    await vi.waitFor(() => {
      expect(cancelledBodies).toContain("/cancel-json");
      expect(cancelledBodies).toContain("/cancel-raw");
    }, { timeout: HANGING_STEP_MS });
  });

  it("completes signalled JSON and native raw requests without AbortSignal.any", async () => {
    disableNativeSignalAny();
    const caller = new AbortController();
    const remove = vi.spyOn(caller.signal, "removeEventListener");
    await expect(authenticatedJson("/fast", { signal: caller.signal })).resolves.toMatchObject({ ok: true });
    expect(remove).toHaveBeenCalledWith("abort", expect.any(Function));
    const response = await authenticatedFetch("/fast", { signal: caller.signal });
    await expect(response.json()).resolves.toMatchObject({ ok: true });
  });

  it("discards an unread error body when an export is refused", async () => {
    await expect(api.downloadPrivacyExport("human")).rejects.toThrow("The export could not be downloaded. This account is not allowed to do this.");
    await vi.waitFor(() => expect(cancelledBodies).toContain(EXPORT), { timeout: HANGING_STEP_MS });
  });

  it("completes an authenticated retry after the original body breaks", async () => {
    await expect(authenticatedJson("/broken-retry")).resolves.toMatchObject({ ok: true });
    expect(requested.get("/broken-retry")).toBe(2);
    expect(requested.get(REFRESH)).toBe(1);
    expect(cancelledBodies).toContain("/broken-retry");
  });

  it.each([false, true])("refuses pre-aborted dispatch, compatibility fallback %s", async (fallback) => {
    if (fallback) disableNativeSignalAny();
    const caller = new AbortController();
    caller.abort(new Error("Already abandoned"));
    await expect(authenticatedJson("/unused-json", { signal: caller.signal }))
      .rejects.toBe(caller.signal.reason);
    await expect(authenticatedFetch("/unused-raw", { signal: caller.signal }))
      .rejects.toBe(caller.signal.reason);
    expect(requested.size).toBe(0);
  });

  it("does not dispatch a timed-out session mutation when the browser lock opens", async () => {
    vi.useFakeTimers();
    let unlock: () => void = () => { throw new Error("Session action was not queued"); };
    Object.defineProperty(navigator, "locks", {
      configurable: true,
      value: {
        request: (_name: string, action: () => unknown) =>
          new Promise<void>((resolve) => { unlock = resolve; }).then(action),
      },
    });
    const settled = expect(api.logout()).rejects.toThrow(TIMEOUT_MESSAGE);
    await vi.advanceTimersByTimeAsync(API_REQUEST_TIMEOUT_MS);
    await settled;
    unlock();
    await vi.advanceTimersByTimeAsync(0);
    expect(requested.size).toBe(0);
  });

  it("prevents a queued refresh from starting after caller cancellation", async () => {
    let open: () => void = () => undefined;
    let markQueued: () => void = () => undefined;
    const waiting = new Promise<void>((resolve) => { open = resolve; });
    const queued = new Promise<void>((resolve) => { markQueued = resolve; });
    let locked: Promise<unknown> | undefined;
    Object.defineProperty(navigator, "locks", {
      configurable: true,
      value: {
        request: (_name: string, action: () => unknown) => {
          locked = waiting.then(action);
          markQueued();
          return locked;
        },
      },
    });
    const caller = new AbortController();
    const pending = authenticatedJson("/cancel-queued-refresh", { signal: caller.signal });
    const rejected = expect(pending).rejects.toMatchObject({ name: "AbortError" });
    await queued;
    caller.abort();
    await rejected;
    open();
    await expect(locked).rejects.toBe(caller.signal.reason);
    expect(requested.get("/cancel-queued-refresh")).toBe(1);
    expect(requested.has(REFRESH)).toBe(false);
    expect(sessionEpoch()).toBe("initial");
  });

  it("aborts the active refresh body and keeps the original request from being replayed", async () => {
    const caller = new AbortController();
    const pending = authenticatedJson("/cancel-rotation", { signal: caller.signal });
    const cause = new Error("Stop cookie rotation");
    const rejected = expect(pending).rejects.toBe(cause);
    await waitForHeader(REFRESH);
    caller.abort(cause);
    await rejected;
    await vi.waitFor(() => expect(cancelledBodies).toContain(REFRESH), { timeout: HANGING_STEP_MS });
    expect(requested.get("/cancel-rotation")).toBe(1);
  });

  it("remembers the fallback CSRF token when cancellation follows a parsed refresh body", async () => {
    localStorage.setItem("fluctara_csrf", "old-csrf");
    const caller = new AbortController();
    const cause = new Error("Leave after rotation");
    afterRefreshBody = () => caller.abort(cause);
    await expect(authenticatedJson("/cancel-after-rotation", { signal: caller.signal }))
      .rejects.toBe(cause);
    await vi.waitFor(() => expect(localStorage.getItem("fluctara_csrf")).toBe("rotated"), { timeout: HANGING_STEP_MS });
    expect(requested.get("/cancel-after-rotation")).toBe(1);
  });

  it("keeps progressing exports alive and bounds stalls, raw bodies and retries", async () => {
    disableNativeSignalAny();
    trickleExport = true;
    const deadline = new AbortController();
    const download = api.downloadPrivacyExport("human");
    const delayedReads = [
      expect(authenticatedJson("/json", { signal: deadline.signal })).rejects.toThrow(TIMEOUT_MESSAGE),
      expect(authenticatedJson("/error")).rejects.toThrow(TIMEOUT_MESSAGE),
      expect(api.downloadPrivacyExport("machine")).rejects.toThrow(TIMEOUT_MESSAGE),
      expect(authenticatedJson("/write", { method: "POST", body: "{}" }))
        .rejects.toThrow(TIMEOUT_MESSAGE),
      expect(authenticatedJson("/retry")).rejects.toThrow(TIMEOUT_MESSAGE),
      expect(authenticatedFetch("/no-headers", { signal: deadline.signal })).rejects.toThrow(TIMEOUT_MESSAGE),
    ];
    const raw = await authenticatedFetch("/raw", { signal: deadline.signal });
    delayedReads.push(expect(raw.arrayBuffer()).rejects.toBeDefined());
    await Promise.all(delayedReads);
    const blob = await download;
    expect(blob.type).toBe("text/plain");
    await expect(blob.text()).resolves.toBe("privacy export complete");

    expect(requested.get("/retry")).toBe(2);
    expect(requested.get(REFRESH)).toBe(1);
    expect(requested.get("/write")).toBe(1);
    expect(observedHeaders).toEqual(new Set(["/json", "/error", EXPORT, "/write", "/retry", REFRESH, "/raw"]));
    await vi.waitFor(() => {
      for (const path of ["/json", "/error", EXPORT, "/write", "/retry", "/raw", "/no-headers"]) {
        expect(cancelledBodies).toContain(path);
      }
    }, { timeout: HANGING_STEP_MS });
  }, API_REQUEST_TIMEOUT_MS + 12_000);
});
