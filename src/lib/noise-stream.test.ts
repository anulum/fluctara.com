// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Continuous browser noise-source tests.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createContext, runInContext } from "node:vm";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createNoiseStreamSource, prepareNoiseStream } from "./noise-stream";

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

describe("createNoiseStreamSource", () => {
  it("verifies the worklet before registering it and registers nothing it refuses", async () => {
    const addModule = vi.fn().mockResolvedValue(undefined);
    const context = { audioWorklet: { addModule }, sampleRate: 48_000 } as unknown as AudioContext;
    integrity.verifyRuntimeModule.mockRejectedValueOnce(new Error("integrity refused"));
    await expect(prepareNoiseStream(context)).rejects.toThrow("integrity refused");
    expect(integrity.verifyRuntimeModule).toHaveBeenCalledWith("/noise-worklet.js");
    expect(addModule).not.toHaveBeenCalled();
  });

  it("loads one worklet and passes synchronous sample-frame custody on start", async () => {
    vi.stubGlobal("AudioWorkletNode", FakeWorkletNode);
    const addModule = vi.fn().mockResolvedValue(undefined);
    const context = { audioWorklet: { addModule }, sampleRate: 48_000 } as unknown as AudioContext;
    const body = { type: "noise" as const, color: "pink" as const, amplitude: 0.3 };

    const first = await createNoiseStreamSource(context, body, 42);
    const second = await createNoiseStreamSource(context, body, 43);
    expect(addModule).toHaveBeenCalledTimes(1);
    expect(addModule).toHaveBeenCalledWith("/noise-worklet.js");

    const destination = {} as AudioNode;
    expect(first.connect(destination)).toBe(destination);
    first.start?.(1.25);
    first.start?.(2);
    expect(FakeWorkletNode.instances).toHaveLength(1);
    expect(FakeWorkletNode.instances[0].options).toMatchObject({
      numberOfInputs: 0,
      outputChannelCount: [2],
      processorOptions: { color: "pink", amplitude: 0.3, seed: 42, startFrame: 60_000 },
    });
    expect(FakeWorkletNode.instances[0].connect).toHaveBeenCalledWith(destination, 0, 0);

    first.disconnect();
    expect(FakeWorkletNode.instances[0].disconnect).toHaveBeenCalledTimes(1);
    first.stop();
    expect(FakeWorkletNode.instances[0].port.postMessage).toHaveBeenCalledWith({ type: "stop" });
    expect(FakeWorkletNode.instances[0].disconnect).toHaveBeenCalledTimes(2);
    second.disconnect();
  });

  it("fails closed when unconnected and ignores start after an early stop", async () => {
    vi.stubGlobal("AudioWorkletNode", FakeWorkletNode);
    const context = {
      audioWorklet: { addModule: vi.fn().mockResolvedValue(undefined) },
      sampleRate: 48_000,
    } as unknown as AudioContext;
    const body = { type: "noise" as const, color: "white" as const, amplitude: 0.2 };
    const unconnected = await createNoiseStreamSource(context, body, 7);
    expect(() => unconnected.start?.(0)).toThrow(/connected/);

    const stopped = await createNoiseStreamSource(context, body, 8);
    stopped.stop();
    stopped.connect({} as AudioNode);
    stopped.start?.(0);
    expect(FakeWorkletNode.instances).toHaveLength(0);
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

describe("noise-worklet.js per-sample amplitude smoothing", () => {
  it("glides amplitude updates linearly over 12 ms without resetting filter state", () => {
    const source = readFileSync(resolve(process.cwd(), "public/noise-worklet.js"), "utf8");
    const spawn = (amplitude: number) => {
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
      runInContext(source, ctx, { filename: resolve(process.cwd(), "public/noise-worklet.js") });
      const proc = new Ctor!({
        processorOptions: { seed: 9876, color: "white", amplitude, startFrame: 0 },
      });
      return {
        send: (data: unknown) => proc.port.onmessage?.({ data }),
        render: (frames: number) => {
          const l = new Float32Array(frames);
          const r = new Float32Array(frames);
          proc.process([], [[l, r]]);
          clockFrame += frames;
          return l;
        },
      };
    };
    const ramped = spawn(0);
    const unit = spawn(1);
    ramped.send({ type: "update", amplitude: Number.NaN });
    ramped.send({ type: "update", amplitude: 0.8 });
    const first = ramped.render(288);
    ramped.send({ type: "update", amplitude: 0.8 });
    const second = ramped.render(576);
    const ref = unit.render(288 + 576);
    const combined = new Float32Array(288 + 576);
    combined.set(first, 0);
    combined.set(second, 288);
    expect(combined[0] / ref[0]).toBeCloseTo(0.8 / 576, 5);
    for (let i = 576; i < combined.length; i++) {
      if (Math.abs(ref[i]) > 0.1) {
        expect(combined[i] / ref[i]).toBeCloseTo(0.8, 5);
      }
    }
  });

  it("clears a failed integrity check so a later retry on the same AudioContext succeeds", async () => {
    const addModule = vi.fn().mockResolvedValue(undefined);
    const ctx = {
      audioWorklet: { addModule },
    } as unknown as AudioContext;
    integrity.verifyRuntimeModule
      .mockRejectedValueOnce(new Error("transient 503"))
      .mockResolvedValueOnce("/_next/static/worklets/verified.0123456789abcdef.js");
    await expect(prepareNoiseStream(ctx)).rejects.toThrow("transient 503");
    await expect(prepareNoiseStream(ctx)).resolves.toBeUndefined();
    expect(addModule).toHaveBeenCalledTimes(1);
    expect(addModule).toHaveBeenCalledWith("/_next/static/worklets/verified.0123456789abcdef.js");
  });
});

describe("noise-worklet.js missed-frame catch-up", () => {
  const COLOURS = ["white", "pink", "brown", "blue", "violet"] as const;
  const BLOCK = 128;

  /** Load the shipped processor in a VM whose host clock the test moves by hand. */
  const spawn = (color: string, amplitude = 1) => {
    const source = readFileSync(resolve(process.cwd(), "public/noise-worklet.js"), "utf8");
    let Ctor: (new (options: unknown) => {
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
    runInContext(source, ctx, { filename: resolve(process.cwd(), "public/noise-worklet.js") });
    const proc = new Ctor!({ processorOptions: { seed: 4242, color, amplitude, startFrame: 0 } });
    return {
      /** Render one quantum at the current host frame and move the clock past it. */
      render: () => {
        const out = new Float32Array(BLOCK);
        proc.process([], [[out]]);
        clockFrame += BLOCK;
        return out;
      },
      /** Let the host clock run on without calling the processor (missed callbacks). */
      skip: (frames: number) => {
        clockFrame += frames;
      },
    };
  };

  it("catches up ordinary missed quanta bit for bit, in every colour", () => {
    for (const colour of COLOURS) {
      const continuous = spawn(colour);
      const missed = spawn(colour);
      const reference: Float32Array[] = [];
      for (let block = 0; block < 34; block++) reference.push(continuous.render());
      missed.render();
      missed.skip(32 * BLOCK);
      expect(Array.from(missed.render()), colour).toEqual(Array.from(reference[33]));
    }
  });

  it("catches up exactly 4,096 missed frames and re-anchors at one frame more", () => {
    // The previous test covers exactly 4,096 frames (32 quanta). One frame more re-anchors:
    // the stream restarts silent, where an exact catch-up would play at full amplitude.
    const exact = spawn("white");
    const longer = spawn("white");
    exact.render();
    longer.render();
    exact.skip(4096);
    longer.skip(4097);
    const caughtUp = exact.render();
    const reanchored = longer.render();
    expect(Math.max(...Array.from(caughtUp.slice(0, 8), Math.abs))).toBeGreaterThan(0.05);
    expect(Math.abs(reanchored[0])).toBeLessThanOrEqual(1 / 576 + 1e-7);
  });

  it("re-anchors a huge gap at once and the same way every time", () => {
    // 2^40 frames is over seven months at 48 kHz: catching it up sample by sample would
    // never finish, so returning at all shows that the work is bounded.
    const first = spawn("brown");
    const second = spawn("brown");
    const elsewhere = spawn("brown");
    for (const stream of [first, second, elsewhere]) stream.render();
    first.skip(2 ** 40);
    second.skip(2 ** 40);
    elsewhere.skip(2 ** 40 + BLOCK);
    const a = Array.from(first.render());
    expect(Array.from(second.render())).toEqual(a);
    expect(Array.from(elsewhere.render())).not.toEqual(a);
    expect(a.every(Number.isFinite)).toBe(true);
  });

  it("restarts silent after a re-anchor and rises over the 12 ms ramp", () => {
    const stream = spawn("white", 0.5);
    stream.render();
    stream.skip(48_000 * 3600);
    const ramp: number[] = [];
    for (let block = 0; block < 5; block++) ramp.push(...stream.render());
    // 12 ms at 48 kHz is 576 frames; white noise lies in [-1, 1).
    ramp.forEach((value, index) => {
      const envelope = index < 576 ? (0.5 * (index + 1)) / 576 : 0.5;
      expect(Math.abs(value)).toBeLessThanOrEqual(envelope + 1e-7);
    });
    expect(Math.max(...ramp.slice(576).map(Math.abs))).toBeGreaterThan(0.25);
  });
});
