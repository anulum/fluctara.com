// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Level-capped calibration tone probe tests
import { afterEach, describe, expect, it, vi } from "vitest";
import { createToneProbe, probeGain, ToneProbe, type ProbeContext } from "./calibration-audio";

interface FakeNode { connect: ReturnType<typeof vi.fn>; disconnect: ReturnType<typeof vi.fn> }

/** A recording audio graph: every created node and connection is kept for assertions. */
export function fakeContext(state: AudioContextState = "running") {
  const gains: Array<FakeNode & { gain: { value: number; setValueAtTime: ReturnType<typeof vi.fn>; linearRampToValueAtTime: ReturnType<typeof vi.fn> } }> = [];
  const oscillators: Array<FakeNode & { frequency: { value: number }; start: ReturnType<typeof vi.fn>; stop: ReturnType<typeof vi.fn>; onended: (() => void) | null }> = [];
  const mergers: FakeNode[] = [];
  const destination = {} as AudioDestinationNode;
  const context = {
    state,
    currentTime: 1,
    destination,
    resume: vi.fn().mockResolvedValue(undefined),
    close: vi.fn().mockResolvedValue(undefined),
    createOscillator: vi.fn(() => {
      const oscillator = {
        frequency: { value: 0 }, connect: vi.fn(), disconnect: vi.fn(), onended: null as (() => void) | null,
        start: vi.fn(), stop: vi.fn(() => queueMicrotask(() => oscillator.onended?.())),
      };
      oscillators.push(oscillator);
      return oscillator;
    }),
    createGain: vi.fn(() => {
      const gain = { gain: { value: 1, setValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn() }, connect: vi.fn(), disconnect: vi.fn() };
      gains.push(gain);
      return gain;
    }),
    createChannelMerger: vi.fn(() => {
      const merger = { connect: vi.fn(), disconnect: vi.fn() };
      mergers.push(merger);
      return merger;
    }),
  };
  return { context: context as unknown as ProbeContext, raw: context, gains, oscillators, mergers };
}

afterEach(() => vi.unstubAllGlobals());

describe("probeGain", () => {
  it("converts dBFS to linear gain and never exceeds the −20 dBFS ceiling", () => {
    expect(probeGain(-40)).toBeCloseTo(0.01);
    expect(probeGain(0)).toBeCloseTo(0.1);
    expect(probeGain(Number.NaN)).toBe(0);
  });
});

describe("ToneProbe", () => {
  it("routes a left-only tone to channel 0 with a capped envelope and clamped frequency", async () => {
    const { context, gains, oscillators, mergers } = fakeContext();
    await new ToneProbe(context).play({ frequencyHz: 50_000, levelDbfs: 0, route: "left", durationMs: 10 });
    expect(oscillators[0].frequency.value).toBe(16_000);
    expect(gains[0].gain.linearRampToValueAtTime).toHaveBeenCalledWith(expect.closeTo(0.1, 6), expect.any(Number));
    expect(gains[0].connect).toHaveBeenCalledWith(mergers[0], 0, 0);
    expect(gains[0].connect).toHaveBeenCalledTimes(1);
    expect(oscillators[0].stop).toHaveBeenCalledWith(expect.closeTo(1.01 + 0.1, 6));
    expect(mergers[0].disconnect).toHaveBeenCalled();
  });

  it("routes right, both and anti-phase tones and resumes a suspended context", async () => {
    const { context, raw, gains, mergers } = fakeContext("suspended");
    const probe = new ToneProbe(context);
    await probe.play({ frequencyHz: 10, levelDbfs: -60, route: "right", durationMs: 10_000 });
    expect(raw.resume).toHaveBeenCalled();
    expect(gains[0].connect).toHaveBeenCalledWith(mergers[0], 0, 1);
    await probe.play({ frequencyHz: 1000, levelDbfs: -60, route: "both", durationMs: 500 });
    expect(gains[1].connect).toHaveBeenCalledWith(mergers[1], 0, 0);
    expect(gains[1].connect).toHaveBeenCalledWith(mergers[1], 0, 1);
    await probe.play({ frequencyHz: 1000, levelDbfs: -60, route: "antiphase", durationMs: 500 });
    const invert = gains[3];
    expect(invert.gain.value).toBe(-1);
    expect(gains[2].connect).toHaveBeenCalledWith(mergers[2], 0, 0);
    expect(gains[2].connect).toHaveBeenCalledWith(invert);
    expect(invert.connect).toHaveBeenCalledWith(mergers[2], 0, 1);
    await probe.dispose();
    expect(raw.close).toHaveBeenCalled();
  });
});

describe("createToneProbe", () => {
  it("uses the browser AudioContext, the webkit fallback, or nothing", () => {
    const Ctor = vi.fn(function FakeAudioContext() { return fakeContext().raw; });
    vi.stubGlobal("AudioContext", Ctor);
    expect(createToneProbe()).toBeInstanceOf(ToneProbe);
    vi.stubGlobal("AudioContext", undefined);
    vi.stubGlobal("webkitAudioContext", Ctor);
    expect(createToneProbe()).toBeInstanceOf(ToneProbe);
    vi.stubGlobal("webkitAudioContext", undefined);
    expect(createToneProbe()).toBeNull();
  });

  it("returns nothing during static rendering, where no window exists", () => {
    vi.stubGlobal("window", undefined);
    expect(createToneProbe()).toBeNull();
  });
});
