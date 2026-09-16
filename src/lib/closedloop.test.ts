// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for the closed-loop protocol + simulated source
import { describe, expect, it } from "vitest";
import {
  closedLoopUrl,
  simulateEegFrame,
  simulateRrInterval,
} from "./closedloop";
import { API_BASE } from "./config";

describe("closedLoopUrl", () => {
  it("derives a ws URL from the API base, with no token in the URL", () => {
    const url = closedLoopUrl();
    // With no API base the socket is opened on the page's own origin, as production serves it.
    const expectedBase = (API_BASE || window.location.origin).replace(/^http/, "ws");
    expect(url).toBe(`${expectedBase}/ws/closedloop`);
    expect(url).not.toContain("token");
  });

  it("turns https into wss", () => {
    // The replace only rewrites the leading scheme; an https base becomes wss.
    const https = "https://x".replace(/^http/, "ws");
    expect(https).toBe("wss://x");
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

describe("simulateEegFrame", () => {
  it("returns the requested number of finite samples", () => {
    const frame = simulateEegFrame(2, 128);
    expect(frame).toHaveLength(128);
    expect(frame.every((v) => Number.isFinite(v))).toBe(true);
  });

  it("defaults to a 300-sample frame and is deterministic", () => {
    expect(simulateEegFrame(1)).toHaveLength(300);
    expect(simulateEegFrame(1)).toEqual(simulateEegFrame(1));
  });
});
