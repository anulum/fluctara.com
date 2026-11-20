// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Production scheduler seam regression.
import { describe, expect, it, vi } from "vitest";
import { createSessionPlayer } from "./session-player";
import { loopFrequencies, loopableDurationS } from "./scene-render";
import { PLAN_CATALOGUE, getBuiltInPlan, scene, type SessionPlan } from "./session-plans";

class Param {
  value = 0;
  setValueAtTime = vi.fn();
  setValueCurveAtTime = vi.fn();
  cancelScheduledValues = vi.fn();
  linearRampToValueAtTime = vi.fn();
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
class ChannelNode {
  connect = vi.fn();
  disconnect = vi.fn();
}
class Context extends EventTarget {
  currentTime = 0;
  sampleRate = 48_000;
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
  createChannelSplitter() {
    return new ChannelNode();
  }
  createChannelMerger() {
    return new ChannelNode();
  }
  resume = vi.fn().mockResolvedValue(undefined);
  suspend = vi.fn().mockResolvedValue(undefined);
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

describe("audio-clock scheduler seam", () => {
  it("arms the production-path boundary before any main-thread tick", async () => {
    const context = new Context();
    const allTonalSources = [new Source(), new Source()];
    const tonalSources = [...allTonalSources];
    const tonalSource = vi.fn(async () => tonalSources.shift()!);
    const player = createSessionPlayer(plan(), {
      contextFactory: () => context as unknown as AudioContext,
      prepareTonal: vi.fn().mockResolvedValue(undefined),
      tonalSource,
      intervalMs: 60_000,
    });
    await player.start();

    expect(tonalSource).toHaveBeenCalledTimes(2);
    expect(tonalSources).toHaveLength(0);
    expect(allTonalSources[0].start).toHaveBeenCalledWith(0.05);
    expect(allTonalSources[1].start).toHaveBeenCalledWith(1.05);
    expect(context.gains[1].gain.setValueCurveAtTime).toHaveBeenLastCalledWith(
      expect.any(Float32Array),
      1.05,
      0.2,
    );
    expect(context.gains[2].gain.setValueCurveAtTime).toHaveBeenCalledWith(
      expect.any(Float32Array),
      1.05,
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
