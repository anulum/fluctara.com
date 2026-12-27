// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Audio-clock session-player tests.
import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { scene, type SessionPlan } from "./session-plans";
import {
  createSessionPlayer,
  type ArmedScene,
  type SessionPlayer,
  type SessionPlayerDeps,
} from "./session-player";
import { CHANNEL_ROUTE_VERSION, MULTICHANNEL_ROUTE_VERSION } from "./channel-route";
import {
  PEAK_SUM_CEILING_LINEAR,
  maxAdmissibleBedGainDb,
  type BedAdmission,
} from "./ambient/headroom";
import type { AmbientStatus } from "./ambient/controller";
import { AMBIENT_NOT_APPROVED_MESSAGE } from "./ambient/listening-approval";
import { HANGING_STEP_MS } from "../../config/test/limits";

// These tests drive the bed with procedural fixture sources; which sources a listener may
// hear is tested on its own, without this override, in the listening-approval tests.
vi.mock("./ambient/listening-approval", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./ambient/listening-approval")>()),
  isApprovedForListening: () => true,
}));

const integrity = vi.hoisted(() => ({ verifyRuntimeModule: vi.fn(async (path: string) => path) }));
vi.mock("./module-integrity", () => integrity);
const custodyFailure = vi.hoisted(() => ({ enabled: false }));

// Only the controller is stubbed. The ambient worklet load stays real, so the
// tests that assert a failing load leaves the carrier alone keep asserting it;
// this merely lets the one test that needs an attached bed reach one without
// opening a network connection.
vi.mock("./ambient/controller", () => ({
  AmbientController: class {
    constructor(_context: AudioContext, _node: AudioWorkletNode, private observe: (status: AmbientStatus) => void) {}
    start = vi.fn(() => {
      if (custodyFailure.enabled) this.observe({ state: "error", message: "Custody service unavailable", reservedBytes: 0, pendingRequests: 0 });
    });
    stop = vi.fn();
    dispose = vi.fn();
    revalidateSource = vi.fn(async () => {
      if (custodyFailure.enabled) throw new Error("Custody service unavailable");
      return true;
    });
    consumption = vi.fn(() => ({
      sourceId: "procedural-gentle-rain", sourceVersion: "1.0.0", sampleRateHz: 48_000,
      startFrame: 0, consumedFrame: 9_600, consumedFrames: 9_600,
      approvedFrames: 86_400_000, remainingApprovedFrames: 86_390_400,
    }));
  },
}));

class FakeParam {
  value = 0;
  setValueAtTime = vi.fn();
  setValueCurveAtTime = vi.fn();
  cancelScheduledValues = vi.fn();
  linearRampToValueAtTime = vi.fn();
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
  start = vi.fn();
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

class FakeChannelNode {
  connect = vi.fn();
  disconnect = vi.fn();
}

class FakeConstantSource {
  offset = new FakeParam();
  onended: (() => void) | null = null;
  connect = vi.fn();
  disconnect = vi.fn();
  start = vi.fn();
  stop = vi.fn(() => {
    queueMicrotask(() => this.onended?.());
  });
}

class FakeContext extends EventTarget {
  currentTime = 0;
  sampleRate = 48_000;
  baseLatency = 0.01;
  outputLatency = 0.02;
  state: AudioContextState | "interrupted" = "running";
  destination = {};
  // Present so the ambient adapter's worklet load can be observed. It rejects,
  // which is the point: an ambient failure must not touch the carrier.
  audioWorklet = { addModule: vi.fn().mockRejectedValue(new Error("no worklet here")) };
  gains: FakeGain[] = [];
  sources: FakeSource[] = [];
  analysers: FakeAnalyser[] = [];
  splitters: FakeChannelNode[] = [];
  mergers: FakeChannelNode[] = [];
  resume = vi.fn(async () => {
    this.state = "running";
  });
  suspend = vi.fn(async () => {
    this.state = "suspended";
  });
  close = vi.fn(async () => {
    this.state = "closed";
  });
  createGain() {
    const node = new FakeGain();
    this.gains.push(node);
    return node;
  }
  createBufferSource() {
    const node = new FakeSource();
    this.sources.push(node);
    return node;
  }
  createAnalyser() {
    const node = new FakeAnalyser();
    this.analysers.push(node);
    return node;
  }
  createChannelSplitter() {
    const node = new FakeChannelNode();
    this.splitters.push(node);
    return node;
  }
  createChannelMerger() {
    const node = new FakeChannelNode();
    this.mergers.push(node);
    return node;
  }
  createConstantSource() {
    return new FakeConstantSource();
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
      scene("a", "A", { type: "binaural", carrierHz: 200, beatHz: 10, amplitude: 0.6 }, { durationMs: 1_000, transitionInMs: 100 }),
      scene("b", "B", { type: "noise", color: "pink", amplitude: 0.3 }, { durationMs: 1_000, transitionInMs: 200 }),
    ],
  };
}

/**
 * A carrier a bed may legally play under: every scene type is one the bed can
 * be qualified against. `twoScenePlan` ends on noise, which disables the bed.
 */
function tonalTwoScenePlan(): SessionPlan {
  return {
    ...twoScenePlan(),
    scenes: [
      scene("a", "A", { type: "binaural", carrierHz: 200, beatHz: 10, amplitude: 0.6 }, { durationMs: 1_000, transitionInMs: 100 }),
      scene("b", "B", { type: "isochronic", carrierHz: 300, pulseHz: 10, amplitude: 0.3, dutyCycle: 0.5 }, { durationMs: 1_000, transitionInMs: 200 }),
    ],
  };
}

function planWithBed(): SessionPlan {
  return {
    ...tonalTwoScenePlan(),
    ambient: {
      version: "fluctara.plan-ambient.v1",
      gainDb: -30,
      source: {
        source_id: "procedural-gentle-rain",
        source_version: "1.0.0",
        kind: "rain",
        seed: "42",
        generator_version: "1.0.0",
        approved_use_window_seconds: 1_800,
        source_manifest_sha256: "a".repeat(64),
      },
    },
  };
}

interface Harness {
  ctx: FakeContext;
  render: ReturnType<typeof vi.fn>;
  noiseSource: ReturnType<typeof vi.fn>;
  tonalSource: ReturnType<typeof vi.fn>;
  continuous: FakeContinuousSource[];
  tonal: FakeContinuousSource[];
  deps: SessionPlayerDeps;
}

function harness(extra: Partial<SessionPlayerDeps> = {}): Harness {
  const ctx = new FakeContext();
  const render = vi.fn().mockResolvedValue(new Blob(["wav"]));
  const continuous: FakeContinuousSource[] = [];
  const tonal: FakeContinuousSource[] = [];
  const noiseSource = vi.fn(async () => {
    const source = new FakeContinuousSource();
    continuous.push(source);
    return source;
  });
  const tonalSource = vi.fn(async () => {
    const source = new FakeContinuousSource();
    tonal.push(source);
    return source;
  });
  const deps: SessionPlayerDeps = {
    contextFactory: () => ctx as unknown as AudioContext,
    render,
    decode: vi.fn().mockResolvedValue({ duration: 1 } as AudioBuffer),
    intervalMs: 100,
    noiseSource,
    prepareNoise: vi.fn().mockResolvedValue(undefined),
    tonalSource,
    prepareTonal: vi.fn().mockResolvedValue(undefined),
    ...extra,
  };
  return { ctx, render, noiseSource, tonalSource, continuous, tonal, deps };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  custodyFailure.enabled = false;
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("createSessionPlayer", () => {
  it("owns the discrete destination through route changes, seek and stereo restoration", async () => {
    const h = harness();
    const destination = Object.assign(h.ctx.destination, {
      maxChannelCount: 6,
      channelCount: 2,
      channelCountMode: "explicit",
      channelInterpretation: "speakers",
    });
    const player = createSessionPlayer(twoScenePlan(), h.deps);
    const route = {
      version: MULTICHANNEL_ROUTE_VERSION,
      totalChannels: 6,
      headphoneChannels: [0, 1] as const,
      tactileChannels: [4, 5] as const,
      pan: 0,
    };
    expect(player.getDiscreteMultichannelHost?.()).toBeNull();
    await player.start();
    const host = player.getDiscreteMultichannelHost?.();
    assert(host);
    expect(player.getDiscreteMultichannelHost?.()).toBe(host);
    expect(host.maxChannelCount).toBe(6);
    expect(host.setDiscreteMultichannelRoute(route)?.appliedAtFrame).toBe(0);
    expect(destination.channelInterpretation).toBe("discrete");
    expect(h.ctx.analysers[0].disconnect).toHaveBeenCalledWith(destination);
    const prior = host.getDiscreteMultichannelOutput();
    const tapCount = h.ctx.splitters.length;
    host.setDiscreteMultichannelRoute({ ...route, headphoneChannels: [2, 3] });
    expect(h.ctx.splitters).toHaveLength(tapCount);
    const reattached = vi.fn();
    host.onDiscreteOutputReattached?.(reattached);
    await player.seek(250);
    expect(reattached).toHaveBeenCalledOnce();
    const rebuilt = host.getDiscreteMultichannelOutput();
    expect(rebuilt?.route.headphoneChannels).toEqual([2, 3]);
    host.setDiscreteMultichannelRoute(null, prior);
    expect(host.getDiscreteMultichannelOutput()).toBe(rebuilt);
    host.setDiscreteMultichannelRoute(null, rebuilt);
    expect(destination.channelCount).toBe(2);
    expect(destination.channelInterpretation).toBe("speakers");
    expect(h.ctx.analysers.at(-1)?.connect).toHaveBeenCalledWith(destination);
    player.stop();
    expect(player.getDiscreteMultichannelHost?.()).toBeNull();
    expect(() => host.setDiscreteMultichannelRoute(route)).toThrow(/Start audio playback/);
    player.dispose();
  });

  it("withholds destination control from external sinks and closed contexts", async () => {
    const h = harness();
    const sink = new FakeGain();
    const outputNode = Object.assign(sink, { context: h.ctx }) as unknown as AudioNode;
    const indirect = createSessionPlayer(twoScenePlan(), { ...h.deps, outputNode });
    await indirect.start();
    expect(indirect.getDiscreteMultichannelHost?.()).toBeNull();
    indirect.stop();

    const direct = createSessionPlayer(twoScenePlan(), h.deps);
    await direct.start();
    Object.assign(h.ctx.destination, { maxChannelCount: 4 });
    const host = direct.getDiscreteMultichannelHost?.();
    assert(host);
    const route = {
      version: MULTICHANNEL_ROUTE_VERSION,
      totalChannels: 4,
      headphoneChannels: [0, 1] as const,
      tactileChannels: [2, 3] as const,
      pan: 0,
    };
    host.setDiscreteMultichannelRoute(route);
    const analyser = h.ctx.analysers.at(-1)!;
    analyser.connect.mockClear();
    h.ctx.state = "closed";
    expect(direct.getDiscreteMultichannelHost?.()).toBeNull();
    host.setDiscreteMultichannelRoute(null);
    expect(analyser.connect).not.toHaveBeenCalled();
    direct.dispose();
    expect(() => host.setDiscreteMultichannelRoute(route)).toThrow(/Start audio playback/);
  });

  it("ignores a queued scheduler callback after stop and reports completion only once after a callback throws", async () => {
    let tick!: () => void;
    const interval = globalThis.setInterval;
    const spy = vi.spyOn(globalThis, "setInterval").mockImplementation(((callback: () => void, delay: number) => {
      tick = callback;
      return interval(callback, delay);
    }) as typeof setInterval);
    const onEnded = vi.fn(() => { throw new Error("Host completion listener failed"); });
    const h = harness({ onEnded });
    const player = createSessionPlayer(twoScenePlan(), h.deps);
    try {
      await player.start();
      h.ctx.currentTime = 2.1;
      expect(tick).toThrow("Host completion listener failed");
      tick();
      expect(onEnded).toHaveBeenCalledTimes(1);
      expect(player.isPlaying).toBe(false);
      tick();
      expect(onEnded).toHaveBeenCalledTimes(1);
    } finally { player.dispose(); spy.mockRestore(); }
  });

  it("returns no invented seek receipt when a caller removes the declared scenes during playback", async () => {
    const plan = twoScenePlan();
    const onPosition = vi.fn();
    const h = harness({ onPosition });
    const player = createSessionPlayer(plan, h.deps);
    try {
      await player.start(); onPosition.mockClear();
      plan.scenes.length = 0;
      await vi.advanceTimersByTimeAsync(100);
      expect(onPosition).not.toHaveBeenCalled();
      await expect(player.seek(500)).resolves.toBeNull();
      expect(player.transportEpoch).toBe(1);
      expect(h.tonalSource).toHaveBeenCalledTimes(1);
      expect(h.noiseSource).toHaveBeenCalledTimes(1);
    } finally { player.dispose(); }
  });

  it("propagates a nested ambient source accessor failure without leaving a carrier running", async () => {
    const config = planWithBed().ambient!;
    Object.defineProperty(config.source, "source_id", { get: () => { throw new Error("Unreadable ambient source"); } });
    const player = createSessionPlayer({ ...tonalTwoScenePlan(), ambient: config }, harness().deps);
    try {
      await expect(player.start()).rejects.toThrow("Unreadable ambient source");
      expect(player.isPlaying).toBe(false);
    } finally { player.dispose(); }
  });

  it("resumes the carrier when an attached bed's custody service rejects revalidation", async () => {
    vi.stubGlobal("AudioWorkletNode", class {
      port = { onmessage: null, postMessage: vi.fn(), close: vi.fn() };
      connect = vi.fn(); disconnect = vi.fn();
    });
    const h = harness();
    h.ctx.audioWorklet.addModule.mockResolvedValue(undefined);
    const statuses: AmbientStatus[] = [];
    h.deps.onAmbientStatus = status => statuses.push(status);
    const player = createSessionPlayer(planWithBed(), h.deps);
    custodyFailure.enabled = true;
    try {
      await player.start(); await vi.advanceTimersByTimeAsync(0);
      await player.pause();
      await player.resume();
      expect(statuses.at(-1)?.message).toBe("Custody service unavailable");
      expect(player.isPlaying).toBe(true);
      expect(player.isPaused).toBe(false);
      expect(h.ctx.resume).toHaveBeenCalledTimes(1);
    } finally { player.dispose(); custodyFailure.enabled = false; }
  });
  it("keeps the carrier alive after asynchronous bed load failures on enable and replacement", async () => {
    const statuses: AmbientStatus[] = [];
    const h = harness({ onAmbientStatus: status => statuses.push(status) });
    const player = createSessionPlayer(tonalTwoScenePlan(), h.deps);
    try {
      await player.start();
      const config = planWithBed().ambient!;
      player.setAmbient({ ...config, version: "unsupported" as never });
      expect(statuses.at(-1)?.state).toBe("error");
      player.setAmbient(config);
      await vi.advanceTimersByTimeAsync(0);
      expect(h.ctx.audioWorklet.addModule).toHaveBeenCalledTimes(1);
      player.setAmbient({ ...config, source: { ...config.source, source_id: "withdrawn-source" } });
      await vi.advanceTimersByTimeAsync(0);
      expect(h.ctx.audioWorklet.addModule).toHaveBeenCalledTimes(2);
      expect(player.isPlaying).toBe(true);
      await player.seek(500);
      await vi.advanceTimersByTimeAsync(0);
      expect(h.ctx.audioWorklet.addModule).toHaveBeenCalledTimes(3);
      expect(player.getPosition()?.sceneIndex).toBe(0);
    } finally { player.dispose(); }
  });

  it("propagates an unexpected configuration accessor failure and cleans the carrier", async () => {
    const config = planWithBed().ambient!;
    Object.defineProperty(config, "version", { get: () => { throw new Error("Unreadable ambient configuration"); } });
    const h = harness();
    const player = createSessionPlayer({ ...tonalTwoScenePlan(), ambient: config }, h.deps);
    await expect(player.start()).rejects.toThrow("Unreadable ambient configuration");
    expect(player.isPlaying).toBe(false);
    player.dispose();
  });

  it("does not arm sources when stopped during first-cycle preparation", async () => {
    const h = harness();
    let release!: (source: FakeContinuousSource) => void;
    h.tonalSource.mockImplementationOnce(() => new Promise(resolve => { release = resolve; }));
    const player = createSessionPlayer(twoScenePlan(), h.deps);
    const pending = player.start();
    await vi.advanceTimersByTimeAsync(0);
    const source = new FakeContinuousSource();
    player.stop(); release(source);
    await pending;
    expect(source.start).not.toHaveBeenCalled();
    expect(source.stop).toHaveBeenCalledTimes(1);
    expect(player.isPlaying).toBe(false);
    player.dispose();
  });

  it("disposes successful seek preparations when another source rejects", async () => {
    const h = harness();
    const player = createSessionPlayer(twoScenePlan(), h.deps);
    await player.start();
    h.noiseSource.mockRejectedValueOnce(new Error("Seek source unavailable"));
    await expect(player.seek(500)).rejects.toThrow("Seek source unavailable");
    expect(h.tonal.at(-1)?.stop).toHaveBeenCalledTimes(1);
    expect(h.tonal.at(-1)?.start).not.toHaveBeenCalled();
    expect(player.isPlaying).toBe(false);
    player.dispose();
  });

  it("keeps an obsolete seek failure from stopping a newer transport", async () => {
    const h = harness();
    const player = createSessionPlayer(twoScenePlan(), h.deps);
    await player.start();
    // The public receipt callback runs after replacement nodes are connected.
    h.deps.onSeekReceipt = () => { player.stop(); throw new Error("Interrupted seek receipt"); };
    await expect(player.seek(500)).rejects.toThrow("Interrupted seek receipt");
    expect(player.isPlaying).toBe(false);
    await player.start();
    expect(player.isPlaying).toBe(true);
    player.dispose();
  });
  it("reports each armed scene at the gain a sink can observe it on", async () => {
    // Carrier-preservation evidence has to compare component stems against the
    // complete output of the SAME run. That needs a tap on each scene's own
    // gain, which is the only place a scene exists alone before the master bus.
    const armed: ArmedScene[] = [];
    const h = harness({ onSceneArmed: (scene) => armed.push(scene) });
    const player = createSessionPlayer(twoScenePlan(), h.deps);
    await player.start();

    expect(armed.map((item) => item.index)).toEqual([0, 1]);
    expect(armed.map((item) => item.cycle)).toEqual([0, 0]);
    // Same anchor the sources are started on: 0.05 s and 1.05 s.
    expect(armed[0].startS).toBeCloseTo(0.05, 9);
    expect(armed[0].boundaryS).toBeCloseTo(1.05, 9);
    // The first scene fades out over the SECOND scene's 200 ms entry transition.
    expect(armed[0].stopAtS).toBeCloseTo(1.25, 9);
    expect(armed[1].startS).toBeCloseTo(1.05, 9);
    expect(armed[1].boundaryS).toBeCloseTo(2.05, 9);
    // The last scene of a non-looping plan ramps cleanly to silence over 12 ms at its boundary.
    expect(armed[1].stopAtS).toBeCloseTo(2.062, 9);
    expect(h.ctx.gains[2].gain.setValueAtTime).toHaveBeenCalledWith(1, 2.05);
    expect(h.ctx.gains[2].gain.linearRampToValueAtTime).toHaveBeenCalledWith(0, 2.062);

    for (const item of armed) {
      const gain = item.gain as unknown as { connect: ReturnType<typeof vi.fn> };
      expect(h.ctx.gains).toContain(item.gain as never);
      expect(gain.connect).toHaveBeenCalled();
    }
  });

  it("arms scenes identically when nothing is observing", async () => {
    // The seam must be inert: a run without an observer has to schedule the same
    // sources at the same times as the run above.
    const h = harness();
    const player = createSessionPlayer(twoScenePlan(), h.deps);
    await player.start();

    expect(h.tonal[0].start).toHaveBeenCalledWith(0.05);
    expect(h.continuous[0].start).toHaveBeenCalledWith(1.05);
    expect(player.isPlaying).toBe(true);
  });

  it("builds no bed for a plan that does not ask for one", async () => {
    // Default off, and observable: nothing loads the ambient worklet at all.
    const h = harness();
    const player = createSessionPlayer(twoScenePlan(), h.deps);
    await player.start();

    expect(h.ctx.audioWorklet.addModule).not.toHaveBeenCalled();
    expect(player.isPlaying).toBe(true);
  });

  it("keeps the carrier intact when the bed cannot attach", async () => {
    // Attachment is not awaited and its failure is caught, so the scenes are
    // armed at the same times whether or not a bed ever appears.
    const h = harness();
    const player = createSessionPlayer(planWithBed(), h.deps);
    await player.start();

    expect(h.ctx.audioWorklet.addModule).toHaveBeenCalledWith("/ambient-worklet.js");
    expect(player.isPlaying).toBe(true);
    expect(h.tonal[0].start).toHaveBeenCalledWith(0.05);
    expect(h.tonal[1].start).toHaveBeenCalledWith(1.05);
    player.dispose();
  });

  it("re-anchors the bed on a seek instead of leaving it on the discarded master", async () => {
    // A seek detaches its graph directly and never reaches teardownGraph, so a
    // bed stopped only there would stay connected to a master the player has
    // thrown away. Re-attachment is observable: the bed worklet is requested
    // again for the master the seek just built.
    const h = harness();
    const player = createSessionPlayer(planWithBed(), h.deps);
    await player.start();
    expect(h.ctx.audioWorklet.addModule).toHaveBeenCalledTimes(1);

    await player.seek(500);
    expect(h.ctx.audioWorklet.addModule).toHaveBeenCalledTimes(2);
    expect(player.isPlaying).toBe(true);
    player.dispose();
  });

  it("enables a bed part-way through a session that started without one", async () => {
    const h = harness();
    const player = createSessionPlayer(tonalTwoScenePlan(), h.deps);
    await player.start();
    expect(h.ctx.audioWorklet.addModule).not.toHaveBeenCalled();

    player.setAmbient(planWithBed().ambient ?? null);
    // The bed's worklet is verified first and registered once the check resolves.
    expect(integrity.verifyRuntimeModule).toHaveBeenCalledWith("/ambient-worklet.js");
    await vi.waitFor(() => expect(h.ctx.audioWorklet.addModule).toHaveBeenCalledWith("/ambient-worklet.js"), { timeout: HANGING_STEP_MS });
    expect(player.isPlaying).toBe(true);
    player.dispose();
  });

  it("switches a bed off without disturbing the carrier", async () => {
    const h = harness();
    const player = createSessionPlayer(planWithBed(), h.deps);
    await player.start();
    player.setAmbient(null);

    expect(player.isPlaying).toBe(true);
    expect(h.tonal[0].start).toHaveBeenCalledWith(0.05);
    player.dispose();
  });

  it("clamps a bed that asks for more headroom than the carrier leaves", async () => {
    // The plan's own crossfade peak fixes how loud a bed may be. Asking for 0 dB
    // does not get 0 dB; it gets the ceiling, and the reason says so.
    const plan = planWithBed();
    plan.ambient = { ...plan.ambient!, gainDb: 0 };
    const admissions: BedAdmission[] = [];
    const h = harness({ onAmbientAdmission: (a) => admissions.push(a) });
    const player = createSessionPlayer(plan, h.deps);
    await player.start();

    expect(admissions).toHaveLength(1);
    const admission = admissions[0];
    if (admission.outcome !== "clamped") throw new Error("expected a clamp");
    expect(admission.requestedGainDb).toBe(0);
    expect(admission.gainDb).toBe(maxAdmissibleBedGainDb(plan));
    expect(admission.carrierPeakLinear + 10 ** (admission.gainDb / 20)).toBeLessThanOrEqual(
      PEAK_SUM_CEILING_LINEAR + 1e-12,
    );
    // Clamped, not silenced: the bed is still built and attached.
    expect(h.ctx.audioWorklet.addModule).toHaveBeenCalledWith("/ambient-worklet.js");
    expect(player.isPlaying).toBe(true);
    player.dispose();
  });

  it("builds no ambient node at all when the carrier leaves no headroom", async () => {
    // Two loud uncorrelated scenes crossing in quadrature already reach the
    // ceiling, so the bed loses — never the carrier, which arms exactly as alone.
    const plan = planWithBed();
    plan.scenes = [
      scene("a", "A", { type: "binaural", carrierHz: 200, beatHz: 10, amplitude: 0.7 }, { durationMs: 1_000, transitionInMs: 100 }),
      scene("b", "B", { type: "binaural", carrierHz: 300, beatHz: 12, amplitude: 0.7 }, { durationMs: 1_000, transitionInMs: 200 }),
    ];
    const admissions: BedAdmission[] = [];
    const h = harness({ onAmbientAdmission: (a) => admissions.push(a) });
    const player = createSessionPlayer(plan, h.deps);
    await player.start();

    expect(admissions[0].outcome).toBe("refused");
    expect(h.ctx.audioWorklet.addModule).not.toHaveBeenCalled();
    expect(player.isPlaying).toBe(true);
    expect(h.tonal[0].start).toHaveBeenCalledWith(0.05);
    player.dispose();
  });

  it("puts a mid-session level change through the same policy", async () => {
    // Otherwise setAmbient would be a way around the ceiling the plan enforced
    // when the session started.
    const admissions: BedAdmission[] = [];
    const h = harness({ onAmbientAdmission: (a) => admissions.push(a) });
    const player = createSessionPlayer(planWithBed(), h.deps);
    await player.start();
    expect(admissions[0].outcome).toBe("admitted");

    player.setAmbient({ ...planWithBed().ambient!, gainDb: 0 });
    expect(admissions).toHaveLength(2);
    expect(admissions[1].outcome).toBe("clamped");
    player.dispose();
  });

  it("refuses a bed enabled mid-session under a carrier with no headroom", async () => {
    const plan = tonalTwoScenePlan();
    plan.scenes = [
      scene("a", "A", { type: "binaural", carrierHz: 200, beatHz: 10, amplitude: 0.7 }, { durationMs: 1_000, transitionInMs: 100 }),
      scene("b", "B", { type: "binaural", carrierHz: 300, beatHz: 12, amplitude: 0.7 }, { durationMs: 1_000, transitionInMs: 200 }),
    ];
    const admissions: BedAdmission[] = [];
    const h = harness({ onAmbientAdmission: (a) => admissions.push(a) });
    const player = createSessionPlayer(plan, h.deps);
    await player.start();

    player.setAmbient(planWithBed().ambient ?? null);
    expect(admissions[0].outcome).toBe("refused");
    expect(h.ctx.audioWorklet.addModule).not.toHaveBeenCalled();
    expect(player.isPlaying).toBe(true);
    player.dispose();
  });

  it("admits a bed under correlated scenes that use equal-gain Hann instead of quadrature", async () => {
    const plan = tonalTwoScenePlan();
    plan.scenes = [
      scene("a", "A", { type: "binaural", carrierHz: 200, beatHz: 10, amplitude: 0.7 }, { durationMs: 1_000, transitionInMs: 100 }),
      scene("b", "B", { type: "binaural", carrierHz: 200, beatHz: 12, amplitude: 0.7 }, { durationMs: 1_000, transitionInMs: 200 }),
    ];
    const admissions: BedAdmission[] = [];
    const h = harness({ onAmbientAdmission: (a) => admissions.push(a) });
    const player = createSessionPlayer(plan, h.deps);
    await player.start();

    player.setAmbient(planWithBed().ambient ?? null);
    expect(admissions[0].outcome).toBe("admitted");
    expect(admissions[0].carrierPeakLinear).toBeCloseTo(0.7, 6);
    player.dispose();
  });

  it("silences a malformed bed without disturbing the carrier", async () => {
    // A3 requires malformed ambient data to fail ambient validation and nothing
    // else. Before the policy landed this threw out of start and took the
    // carrier with it.
    const plan = planWithBed();
    plan.ambient = { ...plan.ambient!, version: "fluctara.plan-ambient.v9" as never };
    const statuses: AmbientStatus[] = [];
    const h = harness({ onAmbientStatus: (s) => statuses.push(s) });
    const player = createSessionPlayer(plan, h.deps);
    await player.start();

    expect(player.isPlaying).toBe(true);
    expect(h.ctx.audioWorklet.addModule).not.toHaveBeenCalled();
    expect(statuses[0].state).toBe("error");
    expect(h.tonal[0].start).toHaveBeenCalledWith(0.05);
    player.dispose();
  });

  it("builds no bed under a carrier holding a scene type no probe describes", async () => {
    // The card starts the bed's scope at binaural and isochronic and requires an
    // unsupported scene type to disable the bed rather than borrow a probe that
    // does not describe it. twoScenePlan ends on noise, so its bed is refused
    // even though its carrier leaves plenty of headroom.
    const plan = { ...twoScenePlan(), ambient: planWithBed().ambient };
    const admissions: BedAdmission[] = [];
    const h = harness({ onAmbientAdmission: (a) => admissions.push(a) });
    const player = createSessionPlayer(plan, h.deps);
    await player.start();

    expect(admissions).toHaveLength(1);
    const admission = admissions[0];
    if (admission.outcome !== "refused") throw new Error("expected a refusal");
    expect(admission.reason).toContain("no probe");
    expect(admission.headroomLinear).toBeGreaterThan(0);
    expect(h.ctx.audioWorklet.addModule).not.toHaveBeenCalled();
    expect(player.isPlaying).toBe(true);
    player.dispose();
  });

  it("reports the bed's own gain node once the bed is attached", async () => {
    // The bed's counterpart to onSceneArmed, and the only player test in which a
    // bed actually attaches: every other one leaves the worklet load rejecting,
    // which is deliberate but means the attached path was never exercised here.
    const workletNodes: { connect: ReturnType<typeof vi.fn> }[] = [];
    const original = Reflect.get(globalThis, "AudioWorkletNode");
    Reflect.set(globalThis, "AudioWorkletNode", class {
      port = { onmessage: null, postMessage: vi.fn(), close: vi.fn() };
      connect = vi.fn();
      disconnect = vi.fn();
      constructor() { workletNodes.push(this); }
    });
    try {
      const attached: unknown[] = [];
      const h = harness({ onBedAttached: (gain) => attached.push(gain) });
      h.ctx.audioWorklet.addModule = vi.fn().mockResolvedValue(undefined);
      const player = createSessionPlayer(planWithBed(), h.deps);
      await player.start();
      // Attachment is not awaited by the player, so let its microtasks run.
      // Timers are faked in this file, so drive them rather than sleeping.
      await vi.advanceTimersByTimeAsync(0);

      expect(h.ctx.audioWorklet.addModule).toHaveBeenCalledWith("/ambient-worklet.js");
      expect(attached).toHaveLength(1);
      // The reported node is a gain the worklet feeds, not the worklet itself.
      expect(workletNodes[0].connect).toHaveBeenCalledWith(attached[0]);
      expect(player.isPlaying).toBe(true);
      player.dispose();
    } finally {
      Reflect.set(globalThis, "AudioWorkletNode", original);
    }
  });

  it("keeps Stop authoritative while resume awaits bed validation", async () => {
    const h = harness();
    const player = createSessionPlayer(planWithBed(), h.deps);
    await player.start();
    await vi.advanceTimersByTimeAsync(0);
    await player.pause();
    h.ctx.resume.mockClear();
    const resuming = player.resume();
    player.stop();
    await expect(resuming).resolves.toBeUndefined();
    expect(h.ctx.resume).not.toHaveBeenCalled();
    expect(player.isPlaying).toBe(false);
    player.dispose();
  });

  it("reports what the bed played, and nothing when there is no bed", async () => {
    // A3 asks for runtime consumed-frame evidence separately from source and
    // probe qualification. A plan without a bed has none to report, which is a
    // different answer from zero.
    const plain = harness();
    const carrierOnly = createSessionPlayer(twoScenePlan(), plain.deps);
    await carrierOnly.start();
    expect(carrierOnly.ambientConsumption()).toBeNull();
    carrierOnly.dispose();

    const original = Reflect.get(globalThis, "AudioWorkletNode");
    Reflect.set(globalThis, "AudioWorkletNode", class {
      port = { onmessage: null, postMessage: vi.fn(), close: vi.fn() };
      connect = vi.fn();
      disconnect = vi.fn();
    });
    try {
      const h = harness();
      h.ctx.audioWorklet.addModule = vi.fn().mockResolvedValue(undefined);
      const player = createSessionPlayer(planWithBed(), h.deps);
      await player.start();
      await vi.advanceTimersByTimeAsync(0);

      const consumed = player.ambientConsumption();
      expect(consumed?.consumedFrames).toBe(9_600);
      expect(consumed?.sourceId).toBe("procedural-gentle-rain");
      player.setAmbient(null);
      expect(player.ambientConsumption()).toBeNull();
      player.dispose();
    } finally {
      Reflect.set(globalThis, "AudioWorkletNode", original);
    }
  });

  it("remembers a bed chosen before the session starts", async () => {
    // setAmbient before start replaces what the plan carried, so a session can
    // be configured and then begun rather than only reconfigured mid-flight.
    const h = harness();
    const player = createSessionPlayer(tonalTwoScenePlan(), h.deps);
    player.setAmbient(planWithBed().ambient ?? null);
    await player.start();

    expect(h.ctx.audioWorklet.addModule).toHaveBeenCalledWith("/ambient-worklet.js");
    player.dispose();
  });

  it("refuses a background not approved for listening, from the plan and from a later change", async () => {
    // A saved plan and a later caller go through the same check. The carrier
    // plays on, no ambient module is loaded, and each refusal is reported.
    const statuses: AmbientStatus[] = [];
    const h = harness({
      isApprovedForListening: () => false,
      onAmbientStatus: (status) => statuses.push(status),
    });
    const player = createSessionPlayer(planWithBed(), h.deps);
    // Nothing is reported while the player is built: the caller does not own it yet.
    expect(statuses).toEqual([]);
    await player.start();
    player.setAmbient(planWithBed().ambient ?? null);

    expect(player.isPlaying).toBe(true);
    expect(h.ctx.audioWorklet.addModule).not.toHaveBeenCalledWith("/ambient-worklet.js");
    expect(player.ambientConsumption()).toBeNull();
    expect(statuses.map((status) => [status.state, status.message])).toEqual([
      ["error", AMBIENT_NOT_APPROVED_MESSAGE],
      ["error", AMBIENT_NOT_APPROVED_MESSAGE],
    ]);
    player.dispose();
  });

  it("opens no audio when the refusal reported at start stops the session", async () => {
    let player: SessionPlayer | null = null;
    const h = harness({
      isApprovedForListening: () => false,
      onAmbientStatus: () => player?.stop(),
    });
    const contextFactory = vi.fn(h.deps.contextFactory);
    player = createSessionPlayer(planWithBed(), { ...h.deps, contextFactory });
    await player.start();

    expect(contextFactory).not.toHaveBeenCalled();
    expect(player.isPlaying).toBe(false);
    // A later start plays the carrier; the plan's refusal is reported only once.
    await player.start();
    expect(contextFactory).toHaveBeenCalledOnce();
    expect(player.isPlaying).toBe(true);
    player.dispose();
  });

  it("lets a later approved background replace a refused plan background without a report", async () => {
    const statuses: AmbientStatus[] = [];
    const approved = planWithBed().ambient;
    assert(approved);
    const h = harness({
      isApprovedForListening: (source) => source.source_version === "1.1.0",
      onAmbientStatus: (status) => statuses.push(status),
    });
    const player = createSessionPlayer(planWithBed(), h.deps);
    player.setAmbient({ ...approved, source: { ...approved.source, source_version: "1.1.0" } });
    await player.start();

    expect(statuses.filter((status) => status.message === AMBIENT_NOT_APPROVED_MESSAGE)).toEqual([]);
    expect(h.ctx.audioWorklet.addModule).toHaveBeenCalledWith("/ambient-worklet.js");
    player.dispose();
  });

  it("takes an approved bed down when the next background is not approved", async () => {
    const original = Reflect.get(globalThis, "AudioWorkletNode");
    Reflect.set(globalThis, "AudioWorkletNode", class {
      port = { onmessage: null, postMessage: vi.fn(), close: vi.fn() };
      connect = vi.fn();
      disconnect = vi.fn();
    });
    try {
      const approved = planWithBed().ambient;
      assert(approved);
      const h = harness({
        isApprovedForListening: (source) => source.source_version === approved.source.source_version,
      });
      h.ctx.audioWorklet.addModule = vi.fn().mockResolvedValue(undefined);
      const player = createSessionPlayer(planWithBed(), h.deps);
      await player.start();
      await vi.advanceTimersByTimeAsync(0);
      expect(player.ambientConsumption()?.sourceId).toBe("procedural-gentle-rain");

      player.setAmbient({ ...approved, source: { ...approved.source, source_version: "1.1.0" } });
      expect(player.ambientConsumption()).toBeNull();
      expect(player.isPlaying).toBe(true);
      player.dispose();
    } finally {
      Reflect.set(globalThis, "AudioWorkletNode", original);
    }
  });

  it("prepares every asset before arming the complete first cycle", async () => {
    const h = harness();
    const player = createSessionPlayer(twoScenePlan(), h.deps);
    await player.start();

    expect(player.isPlaying).toBe(true);
    expect(h.render).not.toHaveBeenCalled();
    expect(h.noiseSource).toHaveBeenCalledTimes(1);
    expect(h.tonalSource).toHaveBeenCalledTimes(1);
    expect(h.tonal[0].start).toHaveBeenCalledWith(0.05);
    expect(h.tonalSource.mock.calls[0][2]).toEqual({
      leftRad: 0,
      rightRad: 0,
      pulseRad: 0,
    });
    expect(h.continuous[0].start).toHaveBeenCalledWith(1.05);
    expect(h.ctx.gains[2].gain.setValueCurveAtTime).toHaveBeenCalledWith(
      expect.any(Float32Array),
      1.05,
      0.2,
    );
  });

  it("keeps scene boundaries exact through a stalled main-thread timer", async () => {
    const h = harness();
    const player = createSessionPlayer(twoScenePlan(), h.deps);
    await player.start();

    // Both the incoming and outgoing envelopes already target 1.05 s. Advancing
    // no timers at all cannot move that audio-thread boundary.
    h.ctx.currentTime = 1.4;
    expect(h.ctx.gains[1].gain.setValueCurveAtTime).toHaveBeenLastCalledWith(
      expect.any(Float32Array),
      1.05,
      0.2,
    );
    expect(h.ctx.gains[2].gain.setValueCurveAtTime).toHaveBeenCalledWith(
      expect.any(Float32Array),
      1.05,
      0.2,
    );
  });

  it("replenishes a looping plan ahead of its next audio-clock cycle", async () => {
    const h = harness();
    const player = createSessionPlayer(twoScenePlan(true), h.deps);
    await player.start();
    h.ctx.currentTime = 1.1; // next cycle at 2.05 is now inside 1 s look-ahead
    await vi.advanceTimersByTimeAsync(100);

    expect(h.noiseSource).toHaveBeenCalledTimes(2);
    expect(h.noiseSource.mock.calls[0][2]).toBe(1_013_904_268);
    expect(h.noiseSource.mock.calls[1][2]).toBe(1_013_904_269);
    expect(h.tonal[1].start).toHaveBeenCalledWith(2.05);
  });

  it("serialises multi-cycle look-ahead replenishment and ignores obsolete cycle rejections after seek", async () => {
    const armed: ArmedScene[] = [];
    const h = harness({ onSceneArmed: (item) => armed.push(item) });
    const shortLoop: SessionPlan = {
      ...twoScenePlan(true),
      scenes: [
        scene("a", "A", { type: "binaural", carrierHz: 200, beatHz: 10, amplitude: 0.5 }, { durationMs: 200, transitionInMs: 40 }),
        scene("b", "B", { type: "noise", color: "pink", amplitude: 0.25 }, { durationMs: 200, transitionInMs: 40 }),
      ],
    };
    let releaseCycleOne!: (source: FakeContinuousSource) => void;
    h.tonalSource
      .mockResolvedValueOnce(new FakeContinuousSource())
      .mockImplementationOnce(() => new Promise((resolve) => { releaseCycleOne = resolve; }));
    const player = createSessionPlayer(shortLoop, h.deps);
    try {
      await player.start();
      // While cycle 1 awaits preparation, a scheduler tick must not start a duplicate cycle.
      await vi.advanceTimersByTimeAsync(100);
      expect(h.tonalSource).toHaveBeenCalledTimes(2);
      releaseCycleOne(new FakeContinuousSource());
      await vi.advanceTimersByTimeAsync(0);
      expect(armed.map((item) => item.cycle)).toEqual([0, 0, 1, 1, 2, 2]);

      let rejectCycleThree!: (reason: Error) => void;
      h.tonalSource.mockImplementationOnce(
        () => new Promise((_, reject) => { rejectCycleThree = reject; }),
      );
      h.ctx.currentTime = 0.35;
      await vi.advanceTimersByTimeAsync(100);
      const sought = await player.seek(100);
      expect(sought?.transportEpoch).toBe(2);
      rejectCycleThree(new Error("Obsolete cycle source failed"));
      await vi.advanceTimersByTimeAsync(0);
      expect(player.isPlaying).toBe(true);
      expect(player.transportEpoch).toBe(2);
    } finally {
      player.dispose();
    }
  });

  it("ends a finite plan from audio-clock elapsed time", async () => {
    const onEnded = vi.fn();
    const h = harness({ onEnded });
    const player = createSessionPlayer(twoScenePlan(), h.deps);
    await player.start();
    h.ctx.currentTime = 2.051;
    await vi.advanceTimersByTimeAsync(100);
    expect(onEnded).toHaveBeenCalledTimes(1);
    expect(player.isPlaying).toBe(false);
  });

  it("reports position from AudioContext time, not the injected wall clock", async () => {
    const onPosition = vi.fn();
    const h = harness({ onPosition, now: () => 99_999_999 });
    const player = createSessionPlayer(twoScenePlan(), h.deps);
    await player.start();
    h.ctx.currentTime = 0.55;
    await vi.advanceTimersByTimeAsync(100);
    expect(onPosition).toHaveBeenLastCalledWith(expect.objectContaining({ sceneIndex: 0, sceneElapsedMs: 500 }));
    expect(player.getPosition()?.totalElapsedMs).toBeCloseTo(500);
  });

  it("suspends and resumes without advancing the audio timeline", async () => {
    const h = harness();
    h.ctx.destination = { maxChannelCount: 1 };
    const player = createSessionPlayer(twoScenePlan(), h.deps);
    expect(player.isMonoDestination).toBe(false);
    await player.start();
    expect(player.isMonoDestination).toBe(true);
    h.ctx.currentTime = 0.55;
    await player.pause();
    expect(player.isPaused).toBe(true);
    expect(h.ctx.gains[0].gain.linearRampToValueAtTime).toHaveBeenCalledWith(0, 0.562);
    expect(player.getPosition()?.totalElapsedMs).toBeCloseTo(500);
    await player.resume();
    expect(player.isPaused).toBe(false);
    expect(h.ctx.gains[0].gain.setValueAtTime).toHaveBeenCalledWith(0, 0.55);
    expect(h.ctx.gains[0].gain.linearRampToValueAtTime).toHaveBeenCalledWith(0.8, 0.562);
    expect(h.ctx.suspend).toHaveBeenCalledTimes(1);
    expect(h.ctx.resume).toHaveBeenCalledTimes(1);
    // Also exercise pause when the context is already suspended before pause() runs.
    h.ctx.state = "suspended";
    await player.pause();
    expect(player.isPaused).toBe(true);
    await player.resume();
    expect(player.isPaused).toBe(false);
    // Stopping while AudioContext.suspend() is pending must not leave paused=true.
    let releaseSuspend!: () => void;
    h.ctx.suspend.mockImplementationOnce(
      () => new Promise<void>((resolve) => { releaseSuspend = resolve; }),
    );
    const pendingPause = player.pause();
    await Promise.resolve();
    await Promise.resolve();
    player.stop();
    releaseSuspend();
    await pendingPause;
    expect(player.isPaused).toBe(false);
  });

  it("cancels an in-flight 12 ms pause ramp on resume and awaits timer fallback without ConstantSourceNode", async () => {
    const h = harness();
    // Hold the ConstantSourceNode gate open so resume() arrives mid-ramp.
    const heldGate = new FakeConstantSource();
    heldGate.stop = vi.fn();
    vi.spyOn(h.ctx, "createConstantSource").mockReturnValueOnce(heldGate);

    const player = createSessionPlayer(twoScenePlan(), h.deps);
    await player.start();
    h.ctx.currentTime = 0.3;

    const inFlightPause = player.pause();
    // Duplicate pause() while pausing is a no-op.
    await expect(player.pause()).resolves.toBeUndefined();
    expect(h.ctx.suspend).not.toHaveBeenCalled();

    // Calling resume() during the 12 ms pause ramp cancels the gate, ramps back to volume, and never suspends.
    h.ctx.currentTime = 0.305;
    await player.resume();
    await inFlightPause;
    expect(h.ctx.suspend).not.toHaveBeenCalled();
    expect(player.isPaused).toBe(false);
    expect(h.ctx.gains[0].gain.linearRampToValueAtTime).toHaveBeenLastCalledWith(0.8, 0.317);

    // Without createConstantSource, pause() waits the full 12 ms timer before calling suspend().
    (h.ctx as { createConstantSource?: unknown }).createConstantSource = undefined;
    h.ctx.currentTime = 0.5;
    const timerPause = player.pause();
    await vi.advanceTimersByTimeAsync(11);
    expect(h.ctx.suspend).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    await timerPause;
    expect(h.ctx.suspend).toHaveBeenCalledTimes(1);
    expect(player.isPaused).toBe(true);
    player.dispose();
  });

  it("cancels every pre-scheduled scene on a rapid stop", async () => {
    const h = harness();
    const player = createSessionPlayer(twoScenePlan(), h.deps);
    await player.start();
    player.stop();
    expect(player.getPosition()).toBeNull();
    expect(h.ctx.gains[0].gain.linearRampToValueAtTime).toHaveBeenCalledWith(0, 0.012);
    await vi.advanceTimersByTimeAsync(20);
    expect(h.tonal[0].stop).toHaveBeenCalled();
    expect(h.continuous[0].stop).toHaveBeenCalled();
  });

  it("invalidates a start stopped while asset preparation is in flight", async () => {
    let release!: () => void;
    const prepareNoise = vi.fn(() => new Promise<void>((resolve) => (release = resolve)));
    const h = harness({ prepareNoise });
    const player = createSessionPlayer(twoScenePlan(), h.deps);
    const pending = player.start();
    await Promise.resolve();
    player.stop();
    release();
    await pending;
    expect(player.isPlaying).toBe(false);
    expect(h.noiseSource).not.toHaveBeenCalled();
  });

  it("reports browser latency separately from timeline scheduling", async () => {
    const h = harness();
    const player = createSessionPlayer(twoScenePlan(), h.deps);
    expect(player.getOutputLatency()).toEqual({ baseLatencyS: null, outputLatencyS: null });
    await player.start();
    expect(player.getOutputLatency()).toEqual({ baseLatencyS: 0.01, outputLatencyS: 0.02 });
  });

  it("clamps volume and exposes analyser samples", async () => {
    const h = harness();
    const player = createSessionPlayer(twoScenePlan(), h.deps);
    await player.start();
    player.setVolume(2);
    expect(player.volume).toBe(1);
    expect(h.ctx.gains[0].gain.linearRampToValueAtTime).toHaveBeenCalledWith(1, 0.02);
    player.setVolume(NaN);
    expect(player.volume).toBe(0);
    expect(h.ctx.gains[0].gain.linearRampToValueAtTime).toHaveBeenCalledWith(0, 0.02);
    expect(player.getWaveform()?.[0]).toBeCloseTo(0.5);
  });

  it("passes sample-frame-derived independent phase into the next tonal scene", async () => {
    const h = harness();
    const phasePlan: SessionPlan = {
      ...twoScenePlan(),
      scenes: [
        scene("one", "One", { type: "binaural", carrierHz: 201.25, beatHz: 9.5, amplitude: 0.5 }, { durationMs: 1, transitionInMs: 0 }),
        scene("two", "Two", { type: "binaural", carrierHz: 223.5, beatHz: 7.25, amplitude: 0.45 }, { durationMs: 1, transitionInMs: 0 }),
      ],
    };
    const player = createSessionPlayer(phasePlan, h.deps);
    await player.start();
    const inherited = h.tonalSource.mock.calls[1][2];
    expect(inherited.leftRad).toBeCloseTo((2 * Math.PI * 201.25 * 48) / 48_000);
    expect(inherited.rightRad).toBeCloseTo((2 * Math.PI * 210.75 * 48) / 48_000);
    expect(inherited.leftRad).not.toBe(inherited.rightRad);
  });

  it("converts an authored hold step into the minimum linear safety ramp", async () => {
    const h = harness();
    const holdPlan = twoScenePlan();
    holdPlan.scenes[0].transitionCurve = "hold";
    holdPlan.scenes[0].transitionInMs = 0;
    const player = createSessionPlayer(holdPlan, h.deps);
    await player.start();
    const curve = h.ctx.gains[1].gain.setValueCurveAtTime.mock.calls[0][0] as Float32Array;
    expect(curve[0]).toBe(0);
    expect(curve[1]).toBeGreaterThan(0);
    expect(h.ctx.gains[1].gain.setValueCurveAtTime).toHaveBeenCalledWith(
      curve,
      0.05,
      0.02,
    );
  });

  it("resumes a suspended context during start and closes it on dispose", async () => {
    const h = harness();
    h.ctx.state = "suspended";
    const player = createSessionPlayer(twoScenePlan(), h.deps);
    await player.start();
    expect(h.ctx.resume).toHaveBeenCalledTimes(1);
    player.dispose();
    expect(h.ctx.close).toHaveBeenCalledTimes(1);
  });

  it("is idempotent while playing and inert before start", async () => {
    const h = harness();
    const player = createSessionPlayer(twoScenePlan(), h.deps);
    player.stop();
    player.setVolume(0.5);
    expect(player.getWaveform()).toBeNull();
    await player.start();
    await player.start();
    expect(h.tonalSource).toHaveBeenCalledTimes(1);
  });

  it("does not render or decode finite tonal loop tiles", async () => {
    const h = harness();
    const decode = vi.fn();
    const player = createSessionPlayer(twoScenePlan(), { ...h.deps, decode });
    await player.start();
    expect(h.render).not.toHaveBeenCalled();
    expect(decode).not.toHaveBeenCalled();
  });

  it("seeks on a sample frame and reconstructs independent oscillator phase", async () => {
    const onSeekReceipt = vi.fn();
    const h = harness({ onSeekReceipt });
    const player = createSessionPlayer(twoScenePlan(), h.deps);
    await player.start();
    h.ctx.currentTime = 0.25;

    const receipt = await player.seek(500.49);
    expect(receipt).toMatchObject({
      version: "fluctara.seek-receipt.v1",
      requestedMs: 500.49,
      planFrame: 24_024,
      sceneIndex: 0,
      seekRampFrames: 576,
    });
    expect(receipt?.resolvedPlanMs).toBe(500.5);
    const phase = h.tonalSource.mock.calls[1][2];
    expect(phase.leftRad).toBeCloseTo(
      ((2 * Math.PI * 200 * 24_024) / 48_000) % (2 * Math.PI),
    );
    expect(phase.rightRad).toBeCloseTo(
      ((2 * Math.PI * 210 * 24_024) / 48_000) % (2 * Math.PI),
    );
    expect(h.tonal[1].start).toHaveBeenCalledWith(0.3);
    expect(onSeekReceipt).toHaveBeenCalledWith(receipt);
  });

  it("reconstructs both sides of an exact scene-boundary crossfade", async () => {
    const h = harness();
    const player = createSessionPlayer(twoScenePlan(), h.deps);
    await player.start();
    h.ctx.currentTime = 0.4;
    const receipt = await player.seek(1_000);

    expect(receipt).toMatchObject({ planFrame: 48_000, sceneIndex: 1 });
    // Initial tonal voice plus the reconstructed outgoing tail.
    expect(h.tonalSource).toHaveBeenCalledTimes(2);
    expect(h.noiseSource).toHaveBeenCalledTimes(2);
    expect(h.tonal[1].start).toHaveBeenCalledWith(0.45);
    expect(h.continuous[1].start).toHaveBeenCalledWith(0.45);
    const outgoingPhase = h.tonalSource.mock.calls[1][2];
    expect(outgoingPhase.leftRad).toBeCloseTo(0);
    expect(outgoingPhase.rightRad).toBeCloseTo(0);
  });

  it("rebuilds a seek while suspended and resumes the new transport epoch", async () => {
    const h = harness();
    const player = createSessionPlayer(twoScenePlan(), h.deps);
    await player.start();
    h.ctx.currentTime = 0.55;
    await player.pause();
    const receipt = await player.seek(1_250);
    expect(receipt?.transportEpoch).toBe(2);
    expect(player.isPaused).toBe(true);
    await player.resume();
    expect(player.isPlaying).toBe(true);
    expect(player.isPaused).toBe(false);
    expect(player.getPosition()?.totalElapsedMs).toBeCloseTo(1_250);
  });

  it("invalidates a seek stopped during asynchronous source preparation", async () => {
    const h = harness();
    const player = createSessionPlayer(twoScenePlan(), h.deps);
    await player.start();
    let release!: (source: FakeContinuousSource) => void;
    h.tonalSource.mockImplementationOnce(
      () => new Promise((resolve) => (release = resolve)),
    );
    const pending = player.seek(500);
    await Promise.resolve();
    const interrupted = new FakeContinuousSource();
    player.stop();
    release(interrupted);
    expect(await pending).toBeNull();
    expect(interrupted.stop).toHaveBeenCalledTimes(1);
    expect(interrupted.start).not.toHaveBeenCalled();
    expect(player.isPlaying).toBe(false);
    await player.start();
    expect(player.isPlaying).toBe(true);
    expect(h.tonal.at(-1)?.start).toHaveBeenCalled();
  });

  it("rebuilds both sides of a looping wrap without resetting the transport epoch", async () => {
    const h = harness();
    const player = createSessionPlayer(twoScenePlan(true), h.deps);
    await player.start();
    h.ctx.currentTime = 0.2;
    const receipt = await player.seek(2_000);
    expect(receipt).toMatchObject({
      cycle: 1,
      planFrame: 0,
      absoluteFrame: 96_000,
      sceneIndex: 0,
      transportEpoch: 2,
    });
    // Loop-wrap reconstruction owns the prior cycle's noise tail, the active
    // tonal voice, and the future noise occurrence as distinct sources.
    expect(h.noiseSource).toHaveBeenCalledTimes(3);
    expect(h.tonalSource).toHaveBeenCalledTimes(2);
    expect(h.continuous[1].start).toHaveBeenCalledWith(0.25);
    expect(h.tonal[1].start).toHaveBeenCalledWith(0.25);
  });

  it("automates a receipted diagonal pan and rejects binaural downmix", async () => {
    const onRouteReceipt = vi.fn();
    const h = harness({ onRouteReceipt });
    const player = createSessionPlayer(twoScenePlan(), h.deps);
    await player.start();
    onRouteReceipt.mockClear();
    const receipt = player.setPan(0.5);
    expect(receipt).toMatchObject({
      version: "fluctara.channel-route-receipt.v1",
      transportEpoch: 1,
      preservesChannelIdentity: true,
      route: { mode: "stereo-identity", pan: 0.5 },
    });
    expect(receipt.matrix[0][1]).toBe(0);
    expect(receipt.matrix[1][0]).toBe(0);
    expect(onRouteReceipt).toHaveBeenCalledWith(receipt);
    expect(() =>
      player.setChannelRoute({
        version: CHANNEL_ROUTE_VERSION,
        mode: "mono-dual",
        pan: 0,
      }),
    ).toThrow(/forbidden/);
  });

  it("allows explicit mono-dual routing for a noise-only plan", () => {
    const noiseOnly: SessionPlan = {
      ...twoScenePlan(),
      scenes: [
        scene(
          "n",
          "N",
          { type: "noise", color: "pink", amplitude: 0.2 },
          { durationMs: 1_000, transitionInMs: 100 },
        ),
      ],
    };
    const player = createSessionPlayer(noiseOnly, harness().deps);
    const receipt = player.setChannelRoute({
      version: CHANNEL_ROUTE_VERSION,
      mode: "mono-dual",
      pan: 0,
    });
    expect(receipt.matrix).toEqual([
      [0.5, 0.5],
      [0.5, 0.5],
    ]);
    expect(receipt.appliedAtFrame).toBeNull();
  });

  it("fails closed when Web Audio is unavailable or the plan is empty", async () => {
    vi.stubGlobal("AudioContext", undefined);
    vi.stubGlobal("webkitAudioContext", undefined);
    await expect(createSessionPlayer(twoScenePlan(), { render: vi.fn() }).start()).rejects.toThrow(/Web Audio/);

    const empty = { ...twoScenePlan(), scenes: [] };
    await expect(createSessionPlayer(empty, harness().deps).start()).rejects.toThrow(/positive-duration/);
  });

  it("plays as playback audio and resumes after a system interruption, never after its own pause", async () => {
    const audioSession = { type: "auto" };
    Object.defineProperty(navigator, "audioSession", { configurable: true, value: audioSession });
    const move = (ctx: FakeContext, state: FakeContext["state"]) => {
      ctx.state = state;
      ctx.dispatchEvent(new Event("statechange"));
    };
    try {
      const h = harness();
      const player = createSessionPlayer(twoScenePlan(), h.deps);
      await player.start();
      expect(audioSession.type).toBe("playback");
      move(h.ctx, "interrupted");
      move(h.ctx, "suspended");
      expect(h.ctx.resume).toHaveBeenCalledTimes(1);
      move(h.ctx, "running");
      await player.pause();
      move(h.ctx, "suspended");
      document.dispatchEvent(new Event("visibilitychange"));
      expect(h.ctx.resume).toHaveBeenCalledTimes(1);
      player.dispose();
      move(h.ctx, "interrupted");
      move(h.ctx, "suspended");
      expect(h.ctx.resume).toHaveBeenCalledTimes(1);
    } finally {
      Reflect.deleteProperty(navigator, "audioSession");
    }
  });

  it("watches only the replacement once a closed context is reopened", async () => {
    createSessionPlayer(twoScenePlan(), harness().deps).dispose();
    const h = harness();
    const player = createSessionPlayer(twoScenePlan(), h.deps);
    await player.start();
    player.stop();
    h.ctx.state = "closed";
    await player.start();
    h.ctx.state = "interrupted";
    h.ctx.dispatchEvent(new Event("statechange"));
    h.ctx.state = "suspended";
    h.ctx.dispatchEvent(new Event("statechange"));
    expect(h.ctx.resume).toHaveBeenCalledTimes(1);
    player.dispose();
  });
});
