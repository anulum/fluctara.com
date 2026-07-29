// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Continuous browser noise-source tests.
import { afterEach, describe, expect, it, vi } from "vitest";
import { createNoiseStreamSource, prepareNoiseStream } from "./noise-stream";

class FakeWorkletNode {
  static instances: FakeWorkletNode[] = [];
  connect = vi.fn();
  disconnect = vi.fn();
  port = { postMessage: vi.fn() };
  constructor(
    public context: AudioContext,
    public name: string,
    public options: AudioWorkletNodeOptions,
  ) {
    FakeWorkletNode.instances.push(this);
  }
}

afterEach(() => {
  vi.unstubAllGlobals();
  FakeWorkletNode.instances = [];
});

describe("createNoiseStreamSource", () => {
  it("loads one worklet and creates a bounded stereo procedural source", async () => {
    vi.stubGlobal("AudioWorkletNode", FakeWorkletNode);
    const addModule = vi.fn().mockResolvedValue(undefined);
    const context = { audioWorklet: { addModule }, sampleRate: 48_000 } as unknown as AudioContext;
    const body = { type: "noise" as const, color: "pink" as const, amplitude: 0.3 };

    const first = await createNoiseStreamSource(context, body, 42);
    const second = await createNoiseStreamSource(context, body, 43);
    expect(addModule).toHaveBeenCalledTimes(1);
    expect(addModule).toHaveBeenCalledWith("/noise-worklet.js");
    expect(FakeWorkletNode.instances[0].options).toMatchObject({
      numberOfInputs: 0,
      outputChannelCount: [2],
      processorOptions: { color: "pink", amplitude: 0.3, seed: 42 },
    });

    first.start?.(1.25);
    expect(FakeWorkletNode.instances[0].port.postMessage).toHaveBeenCalledWith({
      type: "arm",
      startFrame: 60_000,
    });
    first.stop();
    expect(FakeWorkletNode.instances[0].port.postMessage).toHaveBeenCalledWith({ type: "stop" });
    expect(FakeWorkletNode.instances[0].disconnect).toHaveBeenCalled();
    second.disconnect();
  });

  it("can pre-load the worklet before the timeline anchor is chosen", async () => {
    const addModule = vi.fn().mockResolvedValue(undefined);
    const context = { audioWorklet: { addModule } } as unknown as AudioContext;
    await prepareNoiseStream(context);
    await prepareNoiseStream(context);
    expect(addModule).toHaveBeenCalledTimes(1);
  });

  it("fails closed rather than falling back to a repeated finite tile", async () => {
    const context = {} as AudioContext;
    await expect(
      createNoiseStreamSource(context, { type: "noise", color: "white", amplitude: 0.2 }),
    ).rejects.toThrow("AudioWorklet is required");
  });
});
