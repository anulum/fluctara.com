// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createContext, runInContext } from "node:vm";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createTonalStreamSource, prepareTonalStream } from "./tonal-stream";

const integrity = vi.hoisted(() => ({ verifyRuntimeModule: vi.fn(async (path: string) => path) }));
vi.mock("./module-integrity", () => integrity);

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
  it("verifies the worklet before registering it and registers nothing it refuses", async () => {
    const addModule = vi.fn().mockResolvedValue(undefined);
    const context = { audioWorklet: { addModule }, sampleRate: 48_000 } as unknown as AudioContext;
    integrity.verifyRuntimeModule.mockRejectedValueOnce(new Error("integrity refused"));
    await expect(prepareTonalStream(context)).rejects.toThrow("integrity refused");
    expect(integrity.verifyRuntimeModule).toHaveBeenCalledWith("/tonal-worklet.js");
    expect(addModule).not.toHaveBeenCalled();
  });

  it("rejects invalid oscillator phases before loading the worklet", async () => {
    // Module loading would reject with "AudioWorklet is required" on this context.
    const context = {} as BaseAudioContext;
    const body = { type: "binaural" as const, carrierHz: 200, beatHz: 10, amplitude: 0.5 };
    for (const component of ["leftRad", "rightRad", "pulseRad"]) {
      for (const value of [NaN, Infinity, -Infinity, -0.01, Math.PI * 2]) {
        const phase = { leftRad: 0, rightRad: 0, pulseRad: 0, [component]: value };
        await expect(createTonalStreamSource(context, body, phase)).rejects.toThrow(/initial phase/);
      }
    }
  });

  it("preloads once and passes independent stereo phase custody", async () => {
    vi.stubGlobal("AudioWorkletNode", FakeWorkletNode);
    const addModule = vi.fn().mockResolvedValue(undefined);
    const context = {
      audioWorklet: { addModule },
      sampleRate: 48_000,
    } as unknown as AudioContext;
    const phase = { leftRad: 0.2, rightRad: 1.1, pulseRad: 2.2 };
    await prepareTonalStream(context);
    const supplied = { ...phase };
    const source = await createTonalStreamSource(
      context,
      { type: "binaural", carrierHz: 200, beatHz: 10, amplitude: 0.6 },
      supplied,
    );

    supplied.leftRad = Infinity;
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

describe("tonal-worklet.js per-sample parameter smoothing", () => {
  it("glides amplitude and carrier updates linearly over 12 ms without step clicks", () => {
    const source = readFileSync(resolve(process.cwd(), "public/tonal-worklet.js"), "utf8");
    let Ctor: (new (options: unknown) => {
      port: { onmessage: ((e: { data: unknown }) => void) | null };
      process(inputs: Float32Array[][], outputs: Float32Array[][]): boolean;
    }) | undefined;
    let clockFrame = 0;
    const ctx = createContext({
      sampleRate: 48_000,
      get currentFrame() {
        return clockFrame;
      },
      AudioWorkletProcessor: class {
        port = { postMessage: () => undefined, onmessage: null };
      },
      registerProcessor: (_name: string, type: typeof Ctor) => {
        Ctor = type;
      },
    });
    runInContext(source, ctx, { filename: resolve(process.cwd(), "public/tonal-worklet.js") });
    const proc = new Ctor!({
      processorOptions: {
        config: {
          kind: "stereo-sine",
          leftHz: 200,
          rightHz: 210,
          pulseHz: 10,
          amplitude: 0.1,
          dutyCycle: 1,
          edgeSamples: 0,
        },
        initialPhase: { leftRad: Math.PI / 2, rightRad: Math.PI / 2, pulseRad: 0 },
        startFrame: 0,
      },
    });
    const render = (frames: number) => {
      const l = new Float32Array(frames);
      const r = new Float32Array(frames);
      proc.process([], [[l, r]]);
      clockFrame += frames;
      return { l, r };
    };
    const pre = render(1);
    // Out-of-range or NaN update fields are ignored cleanly.
    proc.port.onmessage?.({ data: { type: "update", leftHz: -10, amplitude: 2.5 } });
    // 0.8 stays below the -1 dBFS amplitude cap (0.891), which tonal-clock tests separately.
    proc.port.onmessage?.({
      data: { type: "update", leftHz: 260, rightHz: 272, pulseHz: 12, amplitude: 0.8 },
    });
    const a = render(128);
    // Identical re-update mid-ramp does not restart progression.
    proc.port.onmessage?.({
      data: { type: "update", leftHz: 260, rightHz: 272, pulseHz: 12, amplitude: 0.8 },
    });
    const b = render(576);
    const joined = new Float32Array(1 + 128 + 576);
    joined.set(pre.l, 0);
    joined.set(a.l, 1);
    joined.set(b.l, 129);
    const rampBound = ((Math.PI * 2 * 260) / 48_000) * 0.8 + 0.7 / 576 + 1e-4;
    let maxJump = 0;
    for (let i = 1; i < joined.length; i++) {
      maxJump = Math.max(maxJump, Math.abs(joined[i] - joined[i - 1]));
    }
    expect(maxJump).toBeLessThanOrEqual(rampBound);
    // After 576 frames, amplitude settled to 0.8.
    let settledPeak = 0;
    for (let i = 577; i < joined.length; i++) {
      settledPeak = Math.max(settledPeak, Math.abs(joined[i]));
    }
    expect(settledPeak).toBeCloseTo(0.8, 2);
  });

  it("clears a failed integrity check so a later retry on the same AudioContext succeeds", async () => {
    const addModule = vi.fn().mockResolvedValue(undefined);
    const ctx = {
      audioWorklet: { addModule },
    } as unknown as BaseAudioContext;
    integrity.verifyRuntimeModule
      .mockRejectedValueOnce(new Error("transient 503"))
      .mockResolvedValueOnce("/_next/static/worklets/verified.0123456789abcdef.js");
    await expect(prepareTonalStream(ctx)).rejects.toThrow("transient 503");
    await expect(prepareTonalStream(ctx)).resolves.toBeUndefined();
    expect(addModule).toHaveBeenCalledTimes(1);
    expect(addModule).toHaveBeenCalledWith("/_next/static/worklets/verified.0123456789abcdef.js");
  });
});
