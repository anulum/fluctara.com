// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Service-worker cache policy regression tests
import { readFileSync } from "node:fs";
import { join } from "node:path";
import vm from "node:vm";
import { describe, expect, it, vi } from "vitest";

const serviceWorkerSource = readFileSync(
  join(process.cwd(), "public", "sw.js"),
  "utf8",
);

function loadFetchHandler(): (event: { request: Request; respondWith: (value: unknown) => void }) => void {
  const listeners = new Map<string, EventListener>();
  const context = {
    URL,
    caches: {
      keys: vi.fn(),
      open: vi.fn(),
      match: vi.fn(),
      delete: vi.fn(),
    },
    fetch: vi.fn(),
    self: {
      location: { origin: "https://app.fluctara.com" },
      clients: { claim: vi.fn() },
      skipWaiting: vi.fn(),
      addEventListener: (type: string, listener: EventListener) => {
        listeners.set(type, listener);
      },
    },
  };

  vm.runInNewContext(serviceWorkerSource, context);

  const fetchHandler = listeners.get("fetch");
  if (!fetchHandler) throw new Error("service worker did not register a fetch handler");
  return fetchHandler as unknown as (event: {
    request: Request;
    respondWith: (value: unknown) => void;
  }) => void;
}

describe("service worker cache policy", () => {
  it("uses a cache name that invalidates pre-audio-fix installed PWA caches", () => {
    expect(serviceWorkerSource).toContain('const CACHE_NAME = "fluctara-shell-v3"');
  });

  it("lets Next build chunks bypass the runtime cache", () => {
    const fetchHandler = loadFetchHandler();
    const event = {
      request: new Request("https://app.fluctara.com/_next/static/chunks/session.js"),
      respondWith: vi.fn(),
    };

    fetchHandler(event);

    expect(event.respondWith).not.toHaveBeenCalled();
  });
});
