// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for the Web Audio crossfading session player
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { scene, type SessionPlan } from "./session-plans";
import { createSessionPlayer, type SessionPlayerDeps } from "./session-player";

class FakeParam {
  value = 0;
  setValueAtTime = vi.fn();
  setValueCurveAtTime = vi.fn();
  cancelScheduledValues = vi.fn();
}
class FakeGain {
  gain = new FakeParam();
  connect = vi.fn();
  disconnect = vi.fn();
}
class FakeSource {
  buffer: unknown = null;
  loop = false;
  connect = vi.fn();
  disconnect = vi.fn();
  start = vi.fn();
  stop = vi.fn();
}
class FakeContinuousSource {
  connect = vi.fn();
  disconnect = vi.fn();
  stop = vi.fn();
}
class FakeAnalyser {
  fftSize = 2048;
  connect = vi.fn();
  disconnect = vi.fn();
  getFloatTimeDomainData = vi.fn((arr: Float32Array) => {
    arr[0] = 0.5;
  });
}

class FakeContext {
  currentTime = 0;
  state: "running" | "suspended" | "closed" = "running";
  destination = {};
  gains: FakeGain[] = [];
  sources: FakeSource[] = [];
  analysers: FakeAnalyser[] = [];
  resume = vi.fn().mockResolvedValue(undefined);
  close = vi.fn(() => {
    this.state = "closed";
    return Promise.resolve();
  });
  createGain() {
    const g = new FakeGain();
    this.gains.push(g);
    return g;
  }
  createBufferSource() {
    const s = new FakeSource();
    this.sources.push(s);
    return s;
  }
  createAnalyser() {
    const a = new FakeAnalyser();
    this.analysers.push(a);
    return a;
  }
}

function twoScenePlan(loop = false): SessionPlan {
  return {
    id: "p",
    name: "P",
    description: "",
    targetLayer: 0,
    loop,
    masterVolume: 0.8,
    scenes: [
      scene("a", "A", { type: "binaural", carrierHz: 200, beatHz: 10, amplitude: 0.6 }, { durationMs: 1000, transitionInMs: 100 }),
      scene("b", "B", { type: "noise", color: "pink", amplitude: 0.3 }, { durationMs: 1000, transitionInMs: 200 }),
    ],
  };
}

interface Harness {
  ctx: FakeContext;
  clock: { t: number };
  render: ReturnType<typeof vi.fn>;
  noiseSource: ReturnType<typeof vi.fn>;
  deps: SessionPlayerDeps;
}

function harness(extra: Partial<SessionPlayerDeps> = {}): Harness {
  const ctx = new FakeContext();
  const clock = { t: 0 };
  const render = vi.fn().mockResolvedValue(new Blob(["wav"]));
  const noiseSource = vi.fn().mockResolvedValue(new FakeContinuousSource());
  const decode = vi.fn().mockResolvedValue({ duration: 1 } as AudioBuffer);
  const deps: SessionPlayerDeps = {
    contextFactory: () => ctx as unknown as AudioContext,
    render,
    decode,
    now: () => clock.t,
    intervalMs: 100,
    noiseSource,
    ...extra,
  };
  return { ctx, clock, render, noiseSource, deps };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("createSessionPlayer", () => {
  it("starts, fades the first scene in and pre-warms the rest", async () => {
    const h = harness();
    const player = createSessionPlayer(twoScenePlan(), h.deps);
    await player.start();
    expect(player.isPlaying).toBe(true);
    // Only periodic scene 0 renders; noise uses bounded procedural state.
    expect(h.render).toHaveBeenCalledTimes(1);
    // master + scene-0 gain; one looping source started with a fade-in curve.
    expect(h.ctx.sources).toHaveLength(1);
    expect(h.ctx.sources[0].loop).toBe(true);
    expect(h.ctx.sources[0].start).toHaveBeenCalled();
    const sceneGain = h.ctx.gains[1];
    expect(sceneGain.gain.setValueCurveAtTime).toHaveBeenCalled();
  });

  it("crossfades to the next scene at the boundary without re-rendering", async () => {
    const h = harness();
    const player = createSessionPlayer(twoScenePlan(), h.deps);
    await player.start();
    h.clock.t = 1000; // into scene B
    h.ctx.currentTime = 1;
    await vi.advanceTimersByTimeAsync(100);

    expect(h.ctx.sources).toHaveLength(1); // no finite buffer was created for noise
    expect(h.noiseSource).toHaveBeenCalledTimes(1);
    expect(h.render).toHaveBeenCalledTimes(1);
    const incoming = h.ctx.gains.at(-1)!;
    const outgoing = h.ctx.gains.at(-2)!;
    expect(incoming.gain.setValueCurveAtTime).toHaveBeenCalled(); // fade-in
    expect(outgoing.gain.cancelScheduledValues).toHaveBeenCalled(); // fade-out re-armed
    expect(player.getPosition()?.sceneIndex).toBe(1);
  });

  it("uses deterministic non-repeating seeds when a plan revisits a noise scene", async () => {
    const h = harness();
    const player = createSessionPlayer(twoScenePlan(true), h.deps);
    await player.start();

    for (const elapsed of [1_000, 2_000, 3_000]) {
      h.clock.t = elapsed;
      h.ctx.currentTime = elapsed / 1_000;
      await vi.advanceTimersByTimeAsync(100);
    }

    expect(h.noiseSource).toHaveBeenCalledTimes(2);
    const firstSeed = h.noiseSource.mock.calls[0][2];
    const secondSeed = h.noiseSource.mock.calls[1][2];
    expect(firstSeed).not.toBe(secondSeed);
    expect(firstSeed).toBe(1_013_904_268);
    expect(secondSeed).toBe(1_013_904_269);
    player.dispose();
  });

  it("ends a non-looping plan once past its total duration", async () => {
    const onEnded = vi.fn();
    const h = harness({ onEnded });
    const player = createSessionPlayer(twoScenePlan(), h.deps);
    await player.start();
    h.clock.t = 2500; // past the 2000 ms total
    await vi.advanceTimersByTimeAsync(100);
    expect(onEnded).toHaveBeenCalledTimes(1);
    expect(player.isPlaying).toBe(false);
  });

  it("reports position each tick and exposes the live position", async () => {
    const onPosition = vi.fn();
    const h = harness({ onPosition });
    const player = createSessionPlayer(twoScenePlan(), h.deps);
    await player.start();
    h.clock.t = 500;
    await vi.advanceTimersByTimeAsync(100);
    expect(onPosition).toHaveBeenCalled();
    expect(player.getPosition()?.sceneIndex).toBe(0);
  });

  it("returns no position once stopped", async () => {
    const h = harness();
    const player = createSessionPlayer(twoScenePlan(), h.deps);
    await player.start();
    player.stop();
    expect(player.isPlaying).toBe(false);
    expect(player.getPosition()).toBeNull();
  });

  it("applies volume to the master gain, clamped to [0,1]", async () => {
    const h = harness();
    const player = createSessionPlayer(twoScenePlan(), h.deps);
    await player.start();
    player.setVolume(2);
    expect(player.volume).toBe(1);
    expect(h.ctx.gains[0].gain.value).toBe(1);
    player.setVolume(-1);
    expect(player.volume).toBe(0);
  });

  it("reads a waveform frame off the analyser", async () => {
    const h = harness();
    const player = createSessionPlayer(twoScenePlan(), h.deps);
    await player.start();
    const frame = player.getWaveform();
    expect(frame).toHaveLength(2048);
    expect(frame?.[0]).toBeCloseTo(0.5);
  });

  it("getWaveform is null before playback", () => {
    const h = harness();
    const player = createSessionPlayer(twoScenePlan(), h.deps);
    expect(player.getWaveform()).toBeNull();
  });

  it("dispose closes the context and is start-idempotent-safe", async () => {
    const h = harness();
    const player = createSessionPlayer(twoScenePlan(), h.deps);
    await player.start();
    await player.start(); // already playing → no second context
    player.dispose();
    expect(h.ctx.close).toHaveBeenCalled();
    expect(player.isPlaying).toBe(false);
  });

  it("resumes a suspended context on start", async () => {
    const h = harness();
    h.ctx.state = "suspended";
    const player = createSessionPlayer(twoScenePlan(), h.deps);
    await player.start();
    expect(h.ctx.resume).toHaveBeenCalled();
  });

  it("clamps a non-finite volume to 0", async () => {
    const h = harness();
    const player = createSessionPlayer(twoScenePlan(), h.deps);
    await player.start();
    player.setVolume(NaN);
    expect(player.volume).toBe(0);
  });

  it("cleans up the outgoing source after the fade, swallowing a double stop", async () => {
    const h = harness();
    const player = createSessionPlayer(twoScenePlan(), h.deps);
    await player.start();
    const outgoing = h.ctx.sources[0];
    outgoing.stop.mockImplementation(() => {
      throw new Error("already stopped");
    });
    h.clock.t = 1000;
    h.ctx.currentTime = 1;
    await vi.advanceTimersByTimeAsync(100); // crossfade starts (fade = 200 ms)
    await vi.advanceTimersByTimeAsync(400); // cleanup timer (200 + 60 ms) fires
    expect(outgoing.disconnect).toHaveBeenCalled();
  });

  it("aborts an in-flight crossfade when playback stops mid-fetch", async () => {
    const ctx = new FakeContext();
    let resolveNoise!: (source: FakeContinuousSource) => void;
    const noiseSource = vi.fn(
      () => new Promise<FakeContinuousSource>((resolve) => (resolveNoise = resolve)),
    );
    const clock = { t: 0 };
    const player = createSessionPlayer(twoScenePlan(), {
      contextFactory: () => ctx as unknown as AudioContext,
      render: vi.fn().mockResolvedValue(new Blob(["wav"])),
      decode: vi.fn().mockResolvedValue({ duration: 1 } as AudioBuffer),
      noiseSource,
      now: () => clock.t,
      intervalMs: 100,
    });
    await player.start();
    const sourcesAtStart = ctx.sources.length;
    clock.t = 1000;
    ctx.currentTime = 1;
    vi.advanceTimersByTime(100); // pump → crossfade awaits the worklet source
    await Promise.resolve();
    player.stop(); // user stops before the worklet source resolves
    const incoming = new FakeContinuousSource();
    resolveNoise(incoming);
    await Promise.resolve();
    await Promise.resolve();
    expect(player.isPlaying).toBe(false);
    expect(ctx.sources.length).toBe(sourcesAtStart); // no incoming source attached
    expect(incoming.stop).toHaveBeenCalled();
  });

  it("falls back to default decode / clock / interval / quality", async () => {
    const ctx = new FakeContext();
    const decodeAudioData = vi.fn().mockResolvedValue({ duration: 1 } as AudioBuffer);
    (ctx as unknown as { decodeAudioData: typeof decodeAudioData }).decodeAudioData =
      decodeAudioData;
    const player = createSessionPlayer(twoScenePlan(), {
      contextFactory: () => ctx as unknown as AudioContext,
      render: vi.fn().mockResolvedValue(new Blob(["wav"])),
    });
    await player.start();
    expect(player.isPlaying).toBe(true);
    expect(decodeAudioData).toHaveBeenCalled();
    player.dispose();
  });

  it("uses window.AudioContext when no factory is injected", async () => {
    const ctx = new FakeContext();
    (ctx as unknown as { decodeAudioData: () => Promise<AudioBuffer> }).decodeAudioData =
      vi.fn().mockResolvedValue({ duration: 1 } as AudioBuffer);
    const Ctor = vi.fn(function () {
      return ctx;
    } as unknown as () => FakeContext);
    vi.stubGlobal("AudioContext", Ctor);
    const player = createSessionPlayer(twoScenePlan(), {
      render: vi.fn().mockResolvedValue(new Blob(["wav"])),
      now: () => 0,
    });
    await player.start();
    expect(Ctor).toHaveBeenCalled();
    player.dispose();
    vi.unstubAllGlobals();
  });

  it("is inert when stopped, disposed or volume-set before starting", () => {
    const h = harness();
    const player = createSessionPlayer(twoScenePlan(), h.deps);
    expect(() => player.stop()).not.toThrow(); // no graph / timer yet
    player.setVolume(0.5); // no master yet
    expect(player.volume).toBe(0.5);
    expect(() => player.dispose()).not.toThrow(); // no context yet
    expect(h.ctx.close).not.toHaveBeenCalled();
  });

  it("swallows a throwing source during teardown", async () => {
    const h = harness();
    const player = createSessionPlayer(twoScenePlan(), h.deps);
    await player.start();
    h.ctx.sources[0].stop.mockImplementation(() => {
      throw new Error("already stopped");
    });
    expect(() => player.stop()).not.toThrow();
    expect(h.ctx.sources[0].disconnect).toHaveBeenCalled();
  });

  it("throws when the Web Audio API is unavailable", async () => {
    vi.stubGlobal("AudioContext", undefined);
    vi.stubGlobal("webkitAudioContext", undefined);
    const player = createSessionPlayer(twoScenePlan(), {
      render: vi.fn(),
      now: () => 0,
    });
    await expect(player.start()).rejects.toThrow(/Web Audio/);
    vi.unstubAllGlobals();
  });
});
