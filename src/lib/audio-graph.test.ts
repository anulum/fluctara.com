// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for the Web Audio graph
import { afterEach, describe, expect, it, vi } from "vitest";
import { createAudioGraph, isAudioGraphSupported } from "./audio-graph";

function fakeContext() {
  const connect = vi.fn();
  const gain = { gain: { value: 1 }, connect };
  const panner = { pan: { value: 0 }, connect };
  const analyser = { fftSize: 0, connect };
  const source = { connect };
  const ctx = {
    state: "running" as AudioContextState,
    destination: {},
    createMediaElementSource: vi.fn(() => source),
    createGain: vi.fn(() => gain),
    createStereoPanner: vi.fn(() => panner),
    createAnalyser: vi.fn(() => analyser),
    resume: vi.fn().mockResolvedValue(undefined),
    close: vi.fn().mockResolvedValue(undefined),
  };
  return { ctx, gain, panner, analyser };
}

afterEach(() => vi.unstubAllGlobals());

describe("isAudioGraphSupported", () => {
  it("is false when AudioContext is absent", () => {
    vi.stubGlobal("AudioContext", undefined);
    vi.stubGlobal("webkitAudioContext", undefined);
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

describe("createAudioGraph", () => {
  it("returns null when Web Audio is unavailable", () => {
    vi.stubGlobal("AudioContext", undefined);
    vi.stubGlobal("webkitAudioContext", undefined);
    expect(createAudioGraph(document.createElement("audio"))).toBeNull();
  });

  it("wires the graph and exposes clamped controls", async () => {
    const { ctx, gain, panner, analyser } = fakeContext();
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

    graph!.setVolume(0.5);
    expect(gain.gain.value).toBe(0.5);
    graph!.setVolume(9);
    expect(gain.gain.value).toBe(1); // clamped to 1

    graph!.setBalance(-0.4);
    expect(panner.pan.value).toBe(-0.4);
    graph!.setBalance(-9);
    expect(panner.pan.value).toBe(-1); // clamped to -1

    await graph!.resume();
    expect(ctx.resume).toHaveBeenCalled();
    graph!.dispose();
    expect(ctx.close).toHaveBeenCalled();
  });

  it("does not resume or close an already-closed context", async () => {
    const { ctx } = fakeContext();
    ctx.state = "closed";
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
});
