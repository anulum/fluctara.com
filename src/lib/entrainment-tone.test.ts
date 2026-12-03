// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for the live binaural entrainment tone
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createEntrainmentTone,
  isEntrainmentToneSupported,
} from "./entrainment-tone";

function fakeContext() {
  const connect = vi.fn();
  const left = { frequency: { value: 0 }, connect, start: vi.fn(), stop: vi.fn() };
  const right = { frequency: { value: 0 }, connect, start: vi.fn(), stop: vi.fn() };
  const oscillators = [left, right];
  let made = 0;
  const ctx = {
    state: "running" as AudioContextState,
    destination: {},
    createOscillator: vi.fn(() => oscillators[made++]),
    createStereoPanner: vi.fn(() => ({ pan: { value: 0 }, connect })),
    createGain: vi.fn(() => ({ gain: { value: -1 }, connect })),
    resume: vi.fn().mockResolvedValue(undefined),
    close: vi.fn().mockResolvedValue(undefined),
  };
  return { ctx, left, right };
}

afterEach(() => vi.unstubAllGlobals());

describe("isEntrainmentToneSupported", () => {
  it("is false without AudioContext", () => {
    vi.stubGlobal("AudioContext", undefined);
    vi.stubGlobal("webkitAudioContext", undefined);
    expect(isEntrainmentToneSupported()).toBe(false);
  });

  it("is true with AudioContext", () => {
    vi.stubGlobal("AudioContext", function AudioContext() {});
    expect(isEntrainmentToneSupported()).toBe(true);
  });
});

describe("createEntrainmentTone", () => {
  it("returns null when Web Audio is unavailable", () => {
    vi.stubGlobal("AudioContext", undefined);
    vi.stubGlobal("webkitAudioContext", undefined);
    expect(createEntrainmentTone()).toBeNull();
  });

  it("wires two oscillators offset by the beat and starts them muted", () => {
    const { ctx, left, right } = fakeContext();
    vi.stubGlobal("AudioContext", function Fake() {
      return ctx;
    });
    const tone = createEntrainmentTone(200, 10);
    expect(tone).not.toBeNull();
    expect(left.frequency.value).toBe(200);
    expect(right.frequency.value).toBe(210);
    expect(left.start).toHaveBeenCalled();
    expect(right.start).toHaveBeenCalled();
  });

  it("retunes the beat and carrier with clamping", () => {
    const { ctx, left, right } = fakeContext();
    vi.stubGlobal("AudioContext", function Fake() {
      return ctx;
    });
    const tone = createEntrainmentTone(200, 10)!;
    tone.setBeat(6);
    expect(right.frequency.value).toBe(206);
    tone.setBeat(999); // clamped to 40
    expect(right.frequency.value).toBe(240);
    tone.setCarrier(300);
    expect(left.frequency.value).toBe(300);
    expect(right.frequency.value).toBe(340); // carrier + clamped beat
  });

  it("gates playback through the master gain and resumes the context", async () => {
    const { ctx } = fakeContext();
    vi.stubGlobal("AudioContext", function Fake() {
      return ctx;
    });
    const tone = createEntrainmentTone()!;
    await tone.start(0.5);
    expect(ctx.resume).toHaveBeenCalled();
    tone.stop();
    tone.dispose();
    expect(ctx.close).toHaveBeenCalled();
  });

  it("taps a read-only analyser on the mixed output and lends its output clock until disposal", async () => {
    const { ctx } = fakeContext();
    const analyser = { fftSize: 0, smoothingTimeConstant: 0, connect: vi.fn(), disconnect: vi.fn() };
    const tapped = Object.assign(ctx, { currentTime: 2.5, outputLatency: 0.01, createAnalyser: vi.fn(() => analyser) });
    vi.stubGlobal("AudioContext", function Fake() {
      return tapped;
    });
    const tone = createEntrainmentTone()!;
    expect(tone.analyser).toBe(analyser);
    expect(analyser.fftSize).toBe(2048);
    expect(analyser.smoothingTimeConstant).toBe(0.6);
    // The master gain feeds the tap; the tap itself connects to nothing that reaches the speakers.
    expect(ctx.createGain.mock.results[0]?.value.connect).toHaveBeenCalledWith(analyser);
    expect(analyser.connect).not.toHaveBeenCalled();
    expect(tone.readAudioClock?.()).toMatchObject({ playing: false, contextTimeS: 2.5, outputLatencyS: 0.01 });
    await tone.start(0.4);
    expect(tone.readAudioClock?.()).toMatchObject({ playing: true });
    tone.dispose();
    expect(analyser.disconnect).toHaveBeenCalled();
    expect(tone.readAudioClock?.()).toBeNull();
  });

  it("taps the stereo merger when the context merges the ears itself", () => {
    const { ctx } = fakeContext();
    const merger = { channelCountMode: "max", channelInterpretation: "speakers", connect: vi.fn(), disconnect: vi.fn() };
    const analyser = { fftSize: 0, smoothingTimeConstant: 0, connect: vi.fn(), disconnect: vi.fn() };
    const merging = Object.assign(ctx, {
      createChannelMerger: vi.fn(() => merger),
      createAnalyser: vi.fn(() => analyser),
    });
    vi.stubGlobal("AudioContext", function Fake() {
      return merging;
    });
    const tone = createEntrainmentTone()!;
    expect(merging.createChannelMerger).toHaveBeenCalledWith(2);
    expect(tone.analyser).toBe(analyser);
    expect(merger.connect).toHaveBeenCalledWith(ctx.destination);
    expect(merger.connect).toHaveBeenCalledWith(analyser);
    tone.dispose();
  });

  it("has no tap where the context cannot create an analyser", () => {
    const { ctx } = fakeContext();
    vi.stubGlobal("AudioContext", function Fake() {
      return ctx;
    });
    const tone = createEntrainmentTone()!;
    expect(tone.analyser).toBeNull();
    tone.dispose();
  });

  it("does not resume or close an already-closed context", async () => {
    const { ctx } = fakeContext();
    ctx.state = "closed";
    vi.stubGlobal("AudioContext", function Fake() {
      return ctx;
    });
    const tone = createEntrainmentTone()!;
    await tone.start();
    tone.dispose();
    expect(ctx.resume).not.toHaveBeenCalled();
    expect(ctx.close).not.toHaveBeenCalled();
  });
});
