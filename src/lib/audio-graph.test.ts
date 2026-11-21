// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for the Web Audio graph
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  AUDIO_GRAPH_RAMP_S,
  createAudioGraph,
  diagonalBalanceGains,
  isAudioGraphSupported,
} from "./audio-graph";

interface FakeParam {
  value: number;
  setValueAtTime?: ReturnType<typeof vi.fn>;
  linearRampToValueAtTime?: ReturnType<typeof vi.fn>;
  cancelScheduledValues?: ReturnType<typeof vi.fn>;
  cancelAndHoldAtTime?: ReturnType<typeof vi.fn>;
}

function makeGain(withAutomation: boolean, withCancelAndHold = false) {
  const param: FakeParam = withAutomation
    ? {
        value: 1,
        setValueAtTime: vi.fn(),
        linearRampToValueAtTime: vi.fn((target: number) => {
          param.value = target;
        }),
        cancelScheduledValues: vi.fn(),
        ...(withCancelAndHold ? { cancelAndHoldAtTime: vi.fn() } : {}),
      }
    : { value: 1 };
  return {
    gain: param,
    channelCount: 2,
    channelCountMode: "max",
    channelInterpretation: "speakers",
    connect: vi.fn(),
  };
}

function fakeContext(options: {
  maxChannelCount?: number;
  state?: AudioContextState;
  withAutomation?: boolean;
  withCancelAndHold?: boolean;
} = {}) {
  const {
    maxChannelCount = 2,
    state = "running",
    withAutomation = true,
    withCancelAndHold = false,
  } = options;
  const gains = [
    makeGain(withAutomation, withCancelAndHold),
    makeGain(withAutomation, withCancelAndHold),
    makeGain(withAutomation, withCancelAndHold),
  ];
  let gainIndex = 0;
  const splitter = {
    get channelInterpretation() {
      return "discrete";
    },
    set channelInterpretation(_value: string) {
      throw new DOMException(
        "ChannelSplitter: channelInterpretation cannot be changed from 'discrete'",
        "InvalidStateError",
      );
    },
    connect: vi.fn(),
    disconnect: vi.fn(),
  };
  const filters: Array<{ type: string; frequency: { value: number }; Q: { value: number }; gain: { value: number }; connect: ReturnType<typeof vi.fn>; disconnect: ReturnType<typeof vi.fn> }> = [];
  const merger = { connect: vi.fn() };
  const analyser = { fftSize: 0, connect: vi.fn() };
  const source = { connect: vi.fn() };
  const events = new EventTarget();
  const ctx = {
    addEventListener: events.addEventListener.bind(events),
    removeEventListener: events.removeEventListener.bind(events),
    dispatchEvent: events.dispatchEvent.bind(events),
    state,
    currentTime: 1.25,
    destination: { maxChannelCount },
    createMediaElementSource: vi.fn(() => source),
    createGain: vi.fn(() => gains[gainIndex++]),
    createChannelSplitter: vi.fn(() => splitter),
    createChannelMerger: vi.fn(() => merger),
    createAnalyser: vi.fn(() => analyser),
    createBiquadFilter: vi.fn(() => {
      const filter = { type: "", frequency: { value: 0 }, Q: { value: 0 }, gain: { value: 0 }, connect: vi.fn(), disconnect: vi.fn() };
      filters.push(filter);
      return filter;
    }),
    resume: vi.fn().mockResolvedValue(undefined),
    close: vi.fn().mockResolvedValue(undefined),
  };
  return {
    ctx,
    masterGain: gains[0],
    leftGain: gains[1],
    rightGain: gains[2],
    splitter,
    merger,
    analyser,
    filters,
  };
}

afterEach(() => vi.unstubAllGlobals());

describe("isAudioGraphSupported", () => {
  it("is false when window or AudioContext is absent", () => {
    vi.stubGlobal("AudioContext", undefined);
    vi.stubGlobal("webkitAudioContext", undefined);
    expect(isAudioGraphSupported()).toBe(false);
    vi.stubGlobal("window", undefined);
    expect(isAudioGraphSupported()).toBe(false);
  });

  it("is true when AudioContext is present", () => {
    vi.stubGlobal("AudioContext", function AudioContext() {});
    expect(isAudioGraphSupported()).toBe(true);
  });

  it("falls back to webkitAudioContext", () => {
    vi.stubGlobal("AudioContext", undefined);
    vi.stubGlobal("webkitAudioContext", function webkitAudioContext() {});
    expect(isAudioGraphSupported()).toBe(true);
  });
});

describe("diagonalBalanceGains", () => {
  it("computes attenuation-only diagonal gains with zero cross-channel mixing", () => {
    expect(diagonalBalanceGains(0)).toEqual([1, 1]);
    expect(diagonalBalanceGains(Number.NaN)).toEqual([1, 1]);
    const [leftForRightPan, rightForRightPan] = diagonalBalanceGains(0.5);
    expect(leftForRightPan).toBeCloseTo(Math.SQRT1_2, 12);
    expect(rightForRightPan).toBe(1);
    const [leftForLeftPan, rightForLeftPan] = diagonalBalanceGains(-0.5);
    expect(leftForLeftPan).toBe(1);
    expect(rightForLeftPan).toBeCloseTo(Math.SQRT1_2, 12);
    expect(diagonalBalanceGains(5)[0]).toBeCloseTo(0, 12);
    expect(diagonalBalanceGains(-5)[1]).toBeCloseTo(0, 12);
  });
});

describe("createAudioGraph", () => {
  it("returns null when Web Audio is unavailable", () => {
    vi.stubGlobal("AudioContext", undefined);
    vi.stubGlobal("webkitAudioContext", undefined);
    expect(createAudioGraph(document.createElement("audio"))).toBeNull();
  });

  it("wires a diagonal splitter/merger route without StereoPannerNode and ramps AudioParams", async () => {
    const { ctx, masterGain, leftGain, rightGain, splitter, merger, analyser } =
      fakeContext();
    vi.stubGlobal(
      "AudioContext",
      function FakeAudioContext() {
        return ctx;
      },
    );
    const graph = createAudioGraph(document.createElement("audio"));
    expect(graph).not.toBeNull();
    expect(analyser.fftSize).toBe(2048);
    expect(graph!.analyser).toBe(analyser);
    expect(graph!.isMonoDestination).toBe(false);
    expect(graph!.getBalanceGains()).toEqual([1, 1]);
    expect(masterGain.channelCount).toBe(2);
    expect(masterGain.channelCountMode).toBe("explicit");
    expect(masterGain.channelInterpretation).toBe("speakers");
    expect(splitter.channelInterpretation).toBe("discrete");
    expect(splitter.connect).toHaveBeenCalledWith(leftGain, 0, 0);
    expect(splitter.connect).toHaveBeenCalledWith(rightGain, 1, 0);
    expect(leftGain.connect).toHaveBeenCalledWith(merger, 0, 0);
    expect(rightGain.connect).toHaveBeenCalledWith(merger, 0, 1);

    graph!.setVolume(0.5);
    expect(masterGain.gain.cancelScheduledValues).toHaveBeenCalledWith(1.25);
    expect(masterGain.gain.linearRampToValueAtTime).toHaveBeenCalledWith(
      0.5,
      1.25 + AUDIO_GRAPH_RAMP_S,
    );
    graph!.setVolume(9);
    expect(masterGain.gain.value).toBe(1);

    graph!.setBalance(-0.5);
    expect(graph!.getBalanceGains()[0]).toBe(1);
    expect(graph!.getBalanceGains()[1]).toBeCloseTo(Math.SQRT1_2, 12);
    expect(leftGain.gain.value).toBe(1);
    expect(rightGain.gain.value).toBeCloseTo(Math.SQRT1_2, 12);

    graph!.setBalance(0.5);
    expect(leftGain.gain.value).toBeCloseTo(Math.SQRT1_2, 12);
    expect(rightGain.gain.value).toBe(1);

    await graph!.resume();
    expect(ctx.resume).toHaveBeenCalled();
    graph!.dispose();
    expect(ctx.close).toHaveBeenCalled();
  });

  it("supports cancelAndHoldAtTime, suspended direct assignment, and mono destination detection", () => {
    const runningHold = fakeContext({ maxChannelCount: 1, withCancelAndHold: true });
    vi.stubGlobal("AudioContext", function HoldContext() {
      return runningHold.ctx;
    });
    const monoGraph = createAudioGraph(document.createElement("audio"))!;
    expect(monoGraph.isMonoDestination).toBe(true);
    monoGraph.setVolume(0.4);
    expect(runningHold.masterGain.gain.cancelAndHoldAtTime).toHaveBeenCalledWith(1.25);

    const suspended = fakeContext({ state: "suspended", withAutomation: false });
    vi.stubGlobal("AudioContext", function SuspendedContext() {
      return suspended.ctx;
    });
    const fallbackGraph = createAudioGraph(document.createElement("audio"))!;
    fallbackGraph.setVolume(0.25);
    fallbackGraph.setBalance(-1);
    expect(suspended.masterGain.gain.value).toBe(0.25);
    expect(suspended.leftGain.gain.value).toBe(1);
    expect(suspended.rightGain.gain.value).toBeCloseTo(0, 12);
  });

  it("caps the master gain at a level ceiling that the volume can lower but never raise", () => {
    const suspended = fakeContext({ state: "suspended", withAutomation: false });
    vi.stubGlobal("AudioContext", function CeilingContext() {
      return suspended.ctx;
    });
    const graph = createAudioGraph(document.createElement("audio"))!;
    expect(graph.getLevelCeiling()).toBe(1);
    graph.setVolume(0.8);
    expect(suspended.masterGain.gain.value).toBe(0.8);
    graph.setLevelCeiling(0.1);
    expect(graph.getLevelCeiling()).toBe(0.1);
    expect(suspended.masterGain.gain.value).toBe(0.1);
    graph.setVolume(1);
    expect(suspended.masterGain.gain.value).toBe(0.1);
    graph.setVolume(0.05);
    expect(suspended.masterGain.gain.value).toBe(0.05);
    graph.setLevelCeiling(7);
    expect(graph.getLevelCeiling()).toBe(1);
    expect(suspended.masterGain.gain.value).toBe(0.05);
  });

  it("routes per-ear peaking cuts between the splitter and each ear and removes them again", () => {
    const { ctx, leftGain, rightGain, splitter, filters } = fakeContext();
    vi.stubGlobal("AudioContext", function FakeAudioContext() { return ctx; });
    const graph = createAudioGraph(document.createElement("audio"))!;
    expect(graph.getEarCompensation()).toBeNull();
    const compensation = {
      left: [{ frequencyHz: 2000, gainDb: -8 }, { frequencyHz: 4000, gainDb: -12 }],
      right: [{ frequencyHz: 500, gainDb: 3 }],
    };
    graph.setEarCompensation(compensation);
    expect(splitter.disconnect).toHaveBeenCalledTimes(1);
    expect(filters).toHaveLength(3);
    expect(filters[0]).toMatchObject({ type: "peaking", frequency: { value: 2000 }, gain: { value: -8 } });
    expect(filters[0].Q.value).toBeCloseTo(Math.SQRT2, 9);
    expect(splitter.connect).toHaveBeenCalledWith(filters[0], 0, 0);
    expect(filters[0].connect).toHaveBeenCalledWith(filters[1]);
    expect(filters[1].connect).toHaveBeenCalledWith(leftGain);
    expect(splitter.connect).toHaveBeenCalledWith(filters[2], 1, 0);
    // A boost is never applied: the cut is clamped at 0 dB.
    expect(filters[2].gain.value).toBe(0);
    expect(filters[2].connect).toHaveBeenCalledWith(rightGain);
    expect(graph.getEarCompensation()).toBe(compensation);
    graph.setEarCompensation(null);
    for (const filter of filters) expect(filter.disconnect).toHaveBeenCalledTimes(1);
    expect(splitter.connect).toHaveBeenCalledWith(leftGain, 0, 0);
    expect(splitter.connect).toHaveBeenLastCalledWith(rightGain, 1, 0);
    expect(graph.getEarCompensation()).toBeNull();
  });

  it("does not resume or close an already-closed context", async () => {
    const { ctx } = fakeContext({ state: "closed" });
    vi.stubGlobal(
      "AudioContext",
      function FakeAudioContext() {
        return ctx;
      },
    );
    const graph = createAudioGraph(document.createElement("audio"));
    await graph!.resume();
    graph!.dispose();
    expect(ctx.resume).not.toHaveBeenCalled();
    expect(ctx.close).not.toHaveBeenCalled();
  });

  it("plays as playback audio and resumes after an interruption only while the element still plays", () => {
    const { ctx } = fakeContext();
    vi.stubGlobal("AudioContext", function FakeAudioContext() {
      return ctx;
    });
    const audioSession = { type: "auto" };
    Object.defineProperty(navigator, "audioSession", { configurable: true, value: audioSession });
    const move = (state: string) => {
      (ctx as { state: string }).state = state;
      ctx.dispatchEvent(new Event("statechange"));
    };
    try {
      const element = document.createElement("audio");
      let paused = false;
      Object.defineProperty(element, "paused", { configurable: true, get: () => paused });
      const graph = createAudioGraph(element)!;
      expect(audioSession.type).toBe("playback");
      move("interrupted");
      move("suspended");
      expect(ctx.resume).toHaveBeenCalledOnce();
      move("running");
      paused = true;
      move("interrupted");
      move("suspended");
      expect(ctx.resume).toHaveBeenCalledOnce();
      paused = false;
      graph.dispose();
      move("interrupted");
      move("suspended");
      expect(ctx.resume).toHaveBeenCalledOnce();
    } finally {
      Reflect.deleteProperty(navigator, "audioSession");
    }
  });
});
