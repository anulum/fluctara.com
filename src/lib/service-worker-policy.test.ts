// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Service-worker cache policy and recovery regression tests.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import vm from "node:vm";
import { describe, expect, it, vi } from "vitest";

const serviceWorkerSource = readFileSync(join(process.cwd(), "public", "sw.js"), "utf8");
const finalizedServiceWorkerSource = serviceWorkerSource
  .replace("fluctara-shell-build-placeholder", "fluctara-shell-0123456789abcdef")
  .replace(
    'const PRECACHE_ASSETS = ["/offline.html"];',
    'const PRECACHE_ASSETS = ["/", "/session", "/offline.html", "/_next/static/chunks/session.js"];',
  );

type WorkerEvent = {
  request: { method: string; mode: string; url: string };
  respondWith: (value: Promise<unknown>) => void;
};

function loadWorker(source = finalizedServiceWorkerSource) {
  const listeners = new Map<string, EventListener>();
  const cache = { addAll: vi.fn(), match: vi.fn(), put: vi.fn() };
  const origin = "https://app.fluctara.com";
  const context = {
    URL,
    Request: class extends Request {
      constructor(asset: string, options: RequestInit) {
        super(new URL(asset, origin), options);
      }
    },
    caches: {
      keys: vi.fn(),
      open: vi.fn().mockResolvedValue(cache),
      delete: vi.fn(),
    },
    fetch: vi.fn(),
    self: {
      location: { origin },
      clients: { claim: vi.fn() },
      skipWaiting: vi.fn(),
      addEventListener: (type: string, listener: EventListener) => listeners.set(type, listener),
    },
  };
  vm.runInNewContext(source, context);
  return { cache, context, listeners };
}

function fetchEvent(url: string, mode = "cors") {
  let response: Promise<unknown> | undefined;
  return {
    event: {
      request: { method: "GET", mode, url },
      respondWith: (value: Promise<unknown>) => {
        response = value;
      },
    } satisfies WorkerEvent,
    response: () => response,
  };
}

describe("service worker cache policy", () => {
  it("uses the governed cache namespace", () => {
    expect(serviceWorkerSource).toContain('const CACHE_PREFIX = "fluctara-shell-"');
    expect(serviceWorkerSource).toContain('const CACHE_NAME = "fluctara-shell-build-placeholder"');
  });

  it("pre-caches the complete shell before activating", async () => {
    const { cache, context, listeners } = loadWorker();
    cache.addAll.mockResolvedValue(undefined);
    let completion: Promise<unknown> | undefined;
    listeners.get("install")?.({
      waitUntil: (value: Promise<unknown>) => {
        completion = value;
      },
    } as unknown as Event);
    await completion;
    const requests = cache.addAll.mock.calls[0]?.[0] as Request[];
    expect(requests.map((request) => new URL(request.url).pathname)).toEqual([
      "/", "/session", "/offline.html", "/_next/static/chunks/session.js",
    ]);
    expect(requests.map((request) => request.cache)).toEqual(["reload", "reload", "reload", "reload"]);
    expect(context.self.skipWaiting).toHaveBeenCalledOnce();
  });

  it("removes only obsolete Fluctara shell caches", async () => {
    const { context, listeners } = loadWorker();
    context.caches.keys.mockResolvedValue([
      "fluctara-shell-v2",
      "fluctara-shell-0123456789abcdef",
      "another-product-cache",
    ]);
    context.caches.delete.mockResolvedValue(true);
    let completion: Promise<unknown> | undefined;
    listeners.get("activate")?.({
      waitUntil: (value: Promise<unknown>) => {
        completion = value;
      },
    } as unknown as Event);
    await completion;
    expect(context.caches.delete).toHaveBeenCalledOnce();
    expect(context.caches.delete).toHaveBeenCalledWith("fluctara-shell-v2");
    expect(context.self.clients.claim).toHaveBeenCalledOnce();
  });

  it("leaves API, cross-origin, and unlisted same-origin requests outside worker caching", () => {
    const { listeners } = loadWorker();
    const handler = listeners.get("fetch") as unknown as (event: WorkerEvent) => void;
    for (const url of [
      "https://app.fluctara.com/api/v1/auth/me",
      "https://other.example.test/api/v1/protocols",
      "https://app.fluctara.com/unlisted-image.png",
    ]) {
      const { event } = fetchEvent(url);
      const respondWith = vi.spyOn(event, "respondWith");
      handler(event);
      expect(respondWith).not.toHaveBeenCalled();
    }
  });

  it("serves a precached Next build request without growing the cache", async () => {
    const { cache, listeners } = loadWorker();
    const cached = { status: 200 };
    cache.match.mockResolvedValue(cached);
    const { event, response } = fetchEvent(
      "https://app.fluctara.com/_next/static/chunks/session.js?cache-bust=1",
    );
    (listeners.get("fetch") as unknown as (value: WorkerEvent) => void)(event);
    expect(await response()).toBe(cached);
    expect(cache.match).toHaveBeenCalledWith(event.request, { ignoreSearch: true });
    expect(cache.put).not.toHaveBeenCalled();
  });

  it("does not cache an unsuccessful navigation response", async () => {
    const { cache, context, listeners } = loadWorker();
    const failed = { ok: false, status: 503, type: "basic", clone: vi.fn() };
    context.fetch.mockResolvedValue(failed);
    const { event, response } = fetchEvent("https://app.fluctara.com/session", "navigate");
    (listeners.get("fetch") as unknown as (value: WorkerEvent) => void)(event);
    expect(await response()).toBe(failed);
    expect(cache.put).not.toHaveBeenCalled();
  });

  it("falls back within the governed cache when navigation is offline", async () => {
    const { cache, context, listeners } = loadWorker();
    const offline = { status: 200 };
    context.fetch.mockRejectedValue(new TypeError("offline"));
    cache.match.mockResolvedValueOnce(undefined).mockResolvedValueOnce(offline);
    const { event, response } = fetchEvent("https://app.fluctara.com/uncached", "navigate");
    (listeners.get("fetch") as unknown as (value: WorkerEvent) => void)(event);
    expect(await response()).toBe(offline);
    expect(cache.match).toHaveBeenNthCalledWith(1, "/uncached", { ignoreSearch: true });
    expect(cache.match).toHaveBeenNthCalledWith(2, "/offline.html");
  });
});
