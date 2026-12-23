// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for the closed-loop protocol + simulated source
import { afterEach, describe, expect, it, vi } from "vitest";
import { simulateRrInterval } from "./closedloop";

/** Load the module as a build with this API base contains it. */
async function urlForBase(base: string): Promise<string> {
  vi.resetModules();
  vi.stubEnv("NEXT_PUBLIC_API_BASE", base);
  return (await import("./closedloop")).closedLoopUrl();
}

describe("closedLoopUrl", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it("opens the socket on the page's own origin, as production serves it", async () => {
    // This page has no encryption, so its socket has none either; the host and the port are the page's.
    expect(window.location.protocol).toBe("http:");
    const url = new URL(await urlForBase(""));
    expect([url.protocol, url.host, url.pathname + url.search]).toEqual(["ws:", window.location.host, "/ws/closedloop"]);
  });

  it("follows a configured base and keeps its encryption", async () => {
    expect(await urlForBase("https://api.example.test/")).toBe("wss://api.example.test/ws/closedloop");
    expect(await urlForBase("http://127.0.0.1:8000")).toBe("ws://127.0.0.1:8000/ws/closedloop");
  });
});

describe("simulateRrInterval", () => {
  it("is deterministic for the same inputs", () => {
    expect(simulateRrInterval(0.6, 3)).toBe(simulateRrInterval(0.6, 3));
  });

  it("clamps coherence and stays near a plausible RR range", () => {
    for (let t = 0; t < 40; t += 1) {
      const high = simulateRrInterval(5, t); // clamped to 1
      const low = simulateRrInterval(-5, t); // clamped to 0
      expect(high).toBeGreaterThan(400);
      expect(high).toBeLessThan(1600);
      expect(low).toBeGreaterThan(400);
      expect(low).toBeLessThan(1600);
    }
  });

  it("smooth high coherence has less step jitter than erratic low coherence", () => {
    const maxStep = (c: number) => {
      const vals = Array.from({ length: 30 }, (_, t) => simulateRrInterval(c, t));
      const diffs = vals.slice(1).map((v, i) => Math.abs(v - vals[i]));
      return Math.max(...diffs);
    };
    // Smooth 0.1 Hz resonance steps gently; erratic jitter jumps further.
    expect(maxStep(1)).toBeLessThan(maxStep(0));
  });
});
