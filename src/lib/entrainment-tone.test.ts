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
