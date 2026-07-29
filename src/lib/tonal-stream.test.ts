// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
import { afterEach, describe, expect, it, vi } from "vitest";
import { createTonalStreamSource, prepareTonalStream } from "./tonal-stream";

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

describe("continuous tonal source", () => {
  it("preloads once and passes independent stereo phase custody", async () => {
    vi.stubGlobal("AudioWorkletNode", FakeWorkletNode);
    const addModule = vi.fn().mockResolvedValue(undefined);
    const context = {
      audioWorklet: { addModule },
      sampleRate: 48_000,
    } as unknown as AudioContext;
    const phase = { leftRad: 0.2, rightRad: 1.1, pulseRad: 2.2 };
    await prepareTonalStream(context);
    const source = await createTonalStreamSource(
      context,
      { type: "binaural", carrierHz: 200, beatHz: 10, amplitude: 0.6 },
      phase,
    );

    expect(addModule).toHaveBeenCalledTimes(1);
    const destination = {} as AudioNode;
    source.connect(destination);
    source.start?.(1.25);
    expect(FakeWorkletNode.instances[0].options.processorOptions).toEqual({
      config: {
        kind: "stereo-sine",
        leftHz: 200,
        rightHz: 210,
        pulseHz: 10,
        amplitude: 0.6,
        dutyCycle: 1,
        edgeSamples: 0,
      },
      initialPhase: phase,
      startFrame: 60_000,
    });
    source.stop();
    expect(FakeWorkletNode.instances[0].port.postMessage).toHaveBeenCalledWith({ type: "stop" });
  });

  it("maps isochronic pulse smoothing and fails closed without AudioWorklet", async () => {
    vi.stubGlobal("AudioWorkletNode", FakeWorkletNode);
    const context = {
      audioWorklet: { addModule: vi.fn().mockResolvedValue(undefined) },
      sampleRate: 44_100,
    } as unknown as AudioContext;
    const source = await createTonalStreamSource(
      context,
      { type: "isochronic", carrierHz: 300, pulseHz: 8, amplitude: 0.4, dutyCycle: 0.45 },
      { leftRad: 0, rightRad: 0, pulseRad: 0 },
    );
    source.connect({} as AudioNode);
    source.start?.(0);
    expect(FakeWorkletNode.instances[0].options.processorOptions).toEqual(
      expect.objectContaining({
        config: expect.objectContaining({
          kind: "isochronic",
          dutyCycle: 0.45,
          edgeSamples: 220,
        }),
      }),
    );
    await expect(
      createTonalStreamSource(
        {} as AudioContext,
        { type: "solfeggio", frequencyHz: 528, amplitude: 0.3 },
        { leftRad: 0, rightRad: 0, pulseRad: 0 },
      ),
    ).rejects.toThrow("AudioWorklet is required");
  });

  it("fails closed when unconnected and ignores start after an early stop", async () => {
    vi.stubGlobal("AudioWorkletNode", FakeWorkletNode);
    const context = {
      audioWorklet: { addModule: vi.fn().mockResolvedValue(undefined) },
      sampleRate: 48_000,
    } as unknown as AudioContext;
    const body = { type: "binaural" as const, carrierHz: 200, beatHz: 10, amplitude: 0.5 };
    const phase = { leftRad: 0, rightRad: 0, pulseRad: 0 };
    const unconnected = await createTonalStreamSource(context, body, phase);
    expect(() => unconnected.start?.(0)).toThrow(/connected/);

    const stopped = await createTonalStreamSource(context, body, phase);
    stopped.stop();
    stopped.connect({} as AudioNode);
    stopped.start?.(0);
    expect(FakeWorkletNode.instances).toHaveLength(0);
  });
});
