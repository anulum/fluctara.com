// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Deterministic browser scheduler seam probe (diagnostic, not a fix).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createSessionPlayer } from "./session-player";
import { loopFrequencies, loopableDurationS } from "./scene-render";
import { PLAN_CATALOGUE, getBuiltInPlan, scene, type SessionPlan } from "./session-plans";

class Param {
  value = 0;
  setValueAtTime = vi.fn();
  setValueCurveAtTime = vi.fn();
  cancelScheduledValues = vi.fn();
}

class Gain {
  gain = new Param();
  connect = vi.fn();
  disconnect = vi.fn();
}

class Source {
  buffer: AudioBuffer | null = null;
  loop = false;
  connect = vi.fn();
  disconnect = vi.fn();
  start = vi.fn();
  stop = vi.fn();
}

class Analyser {
  fftSize = 2048;
  connect = vi.fn();
  disconnect = vi.fn();
  getFloatTimeDomainData = vi.fn();
}

class Context {
  currentTime = 0;
  state: AudioContextState = "running";
  destination = {};
  gains: Gain[] = [];
  sources: Source[] = [];
  createGain() {
    const node = new Gain();
    this.gains.push(node);
    return node;
  }
  createBufferSource() {
    const node = new Source();
    this.sources.push(node);
    return node;
  }
  createAnalyser() {
    return new Analyser();
  }
  resume = vi.fn().mockResolvedValue(undefined);
  close = vi.fn().mockResolvedValue(undefined);
}

function plan(): SessionPlan {
  return {
    id: "scheduler-seam",
    name: "Scheduler seam",
    description: "",
    targetLayer: 0,
    loop: false,
    masterVolume: 0.8,
    scenes: [
      scene("one", "One", { type: "binaural", carrierHz: 200, beatHz: 10, amplitude: 0.6 }, { durationMs: 1_000, transitionInMs: 200 }),
      scene("two", "Two", { type: "binaural", carrierHz: 220, beatHz: 12, amplitude: 0.6 }, { durationMs: 1_000, transitionInMs: 200 }),
    ],
  };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("200 ms session-player driver hypothesis", () => {
  it("starts a boundary crossfade only on the next coarse tick", async () => {
    const ctx = new Context();
    const clock = { ms: 0 };
    const player = createSessionPlayer(plan(), {
      contextFactory: () => ctx as unknown as AudioContext,
      render: vi.fn().mockResolvedValue(new Blob(["wav"])),
      decode: vi.fn().mockResolvedValue({ duration: 1 } as AudioBuffer),
      now: () => clock.ms,
      // Deliberately omit intervalMs: this probes the production 200 ms default.
    });
    await player.start();

    // Four ticks see the first scene. The boundary occurs 1 ms after tick 800.
    clock.ms = 999;
    await vi.advanceTimersByTimeAsync(800);
    expect(ctx.sources).toHaveLength(1);

    clock.ms = 1_001;
    ctx.currentTime = 1.199;
    await vi.advanceTimersByTimeAsync(199);
    expect(ctx.sources).toHaveLength(1);

    // At the next 200 ms tick the crossfade is scheduled at currentTime, not at
    // the ideal 1.000 s boundary: deterministic scheduling latency is 0..<200 ms.
    await vi.advanceTimersByTimeAsync(1);
    expect(ctx.sources).toHaveLength(2);
    const incoming = ctx.gains.at(-1)!;
    expect(incoming.gain.setValueCurveAtTime).toHaveBeenCalledWith(
      expect.any(Float32Array),
      1.199,
      0.2,
    );
    player.dispose();
  });

  it("keeps every periodic built-in scene on a whole-cycle loop control", () => {
    for (const catalogueItem of PLAN_CATALOGUE) {
      const builtIn = getBuiltInPlan(catalogueItem.id)!;
      for (const item of builtIn.scenes) {
        const duration = loopableDurationS(item.body);
        for (const frequency of loopFrequencies(item.body)) {
          expect(
            Math.abs(frequency * duration - Math.round(frequency * duration)),
            `${builtIn.id}/${item.id} ${frequency} Hz × ${duration} s`,
          ).toBeLessThan(1e-6);
        }
      }
    }
  });
});
