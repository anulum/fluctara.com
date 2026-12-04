// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests of the shipped vagal rhythm worklet against the server formulas
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createContext, runInContext } from "node:vm";
import { describe, expect, it } from "vitest";
import golden from "./fixtures/vagal-rhythm-golden.json";

interface Processor {
  port: { onmessage(event: { data: unknown }): void };
  process(inputs: Float32Array[][], outputs: Float32Array[][]): boolean;
}

type Voice = { mode: string; delivery: string; carrierHz: number; intensity: number };

const source = readFileSync(resolve(process.cwd(), "public/vagal-worklet.js"), "utf8");
const TAU = Math.PI * 2;

/** Run the public worklet in an audio-thread-like host at `rate`. */
function host(rate: number, processorOptions?: unknown) {
  const reports: unknown[] = [];
  let registration = "";
  let Constructor: (new (options: unknown) => Processor) | undefined;
  const context = createContext({
    sampleRate: rate,
    AudioWorkletProcessor: class {
      port = { postMessage: (message: unknown) => reports.push(structuredClone(message)), onmessage: null };
    },
    registerProcessor: (name: string, type: new (options: unknown) => Processor) => {
      registration = name;
      Constructor = type;
    },
  });
  // An absolute filename lets coverage attribute the executed source to the public file.
  runInContext(source, context, { filename: resolve(process.cwd(), "public/vagal-worklet.js") });
  const instance = new Constructor!(processorOptions === undefined ? undefined : { processorOptions });
  return {
    registration,
    reports,
    send: (data: unknown) => instance.port.onmessage({ data: structuredClone(data) }),
    /** Render `frames` stereo frames in 128-frame quanta; returns channels and process results. */
    render(frames: number) {
      const output = [new Float32Array(frames), new Float32Array(frames)];
      const running: boolean[] = [];
      for (let offset = 0; offset < frames; offset += 128) {
        const block = output.map(() => new Float32Array(Math.min(128, frames - offset)));
        running.push(instance.process([], [block]));
        block.forEach((channel, index) => output[index].set(channel, offset));
      }
      return { left: output[0], right: output[1], running };
    },
    process: (outputs: Float32Array[][]) => instance.process([], outputs),
  };
}

const voice = (overrides: Partial<Voice> = {}): Voice => ({
  mode: "low_frequency",
  delivery: "amplitude_modulation",
  carrierHz: 432,
  intensity: 0.5,
  ...overrides,
});

describe("vagal worklet sample formulas", () => {
  it("registers the versioned processor name", () => {
    expect(host(48_000, { voice: voice() }).registration).toBe("fluctara-vagal-rhythm-v1");
  });

  it("matches the server renderer's raw samples for every mode, delivery and range end", () => {
    const lead = 4096;
    let compared = 0;
    for (const item of golden.cases) {
      const player = host(item.sampleRate, {
        voice: { mode: item.mode, delivery: item.delivery, carrierHz: item.carrierHz, intensity: 0.8 },
        clockFrame: item.startFrame - lead,
        fadeSeconds: 0.05,
      });
      const { left, right } = player.render(lead + item.left.length);
      item.left.forEach((value, index) => {
        expect(left[lead + index]).toBeCloseTo(Math.fround(value * 0.8), 6);
        expect(right[lead + index]).toBeCloseTo(Math.fround(item.right[index] * 0.8), 6);
        compared += 2;
      });
    }
    // `pnpm ambient:fixtures` renders this file again from the backend commit CI pins.
    expect(golden.generator).toBe("tests/ambient/build-fixtures.py --vagal-golden");
    expect(compared).toBe(golden.cases.length * 32);
  });

  it("puts the rhythm between the ears only in binaural delivery", () => {
    const rate = 48_000;
    const binaural = host(rate, { voice: voice({ delivery: "binaural", carrierHz: 300, mode: "anti_inflammatory" }), clockFrame: rate * 2, fadeSeconds: 0.001 });
    const modulated = host(rate, { voice: voice({ carrierHz: 300, mode: "anti_inflammatory" }), clockFrame: rate * 2, fadeSeconds: 0.001 });
    const ears = binaural.render(rate / 2);
    const mono = modulated.render(rate / 2);
    expect(Array.from(mono.left)).toEqual(Array.from(mono.right));
    // Right leads left by 2π·10·t: at 2.025 s that is a quarter turn, sin(c + π/2) = cos(c).
    const frame = rate / 40;
    const t = (rate * 2 + frame) / rate;
    expect(ears.left[frame]).toBeCloseTo(Math.fround(0.5 * Math.sin(TAU * 300 * t)), 6);
    expect(ears.right[frame]).toBeCloseTo(Math.fround(0.5 * Math.cos(TAU * 300 * t)), 6);
  });

  it("silences anti-inflammatory for the second half of each two-second cycle", () => {
    const rate = 8000;
    const player = host(rate, { voice: voice({ mode: "anti_inflammatory", intensity: 1 }), clockFrame: rate, fadeSeconds: 0.001 });
    const { left } = player.render(rate * 2);
    // The gate opens on the first frame at exactly 1 s, where the carrier is at a zero crossing.
    expect(Math.abs(left[0])).toBeLessThan(1e-9);
    expect(left.slice(1, rate).every((sample) => sample === 0)).toBe(true);
    expect(left.slice(rate + 8, rate * 2).some((sample) => Math.abs(sample) > 0.5)).toBe(true);
  });
});

describe("vagal worklet level and transitions", () => {
  it("starts silent and reaches the intensity after the fade-in", () => {
    const rate = 8000;
    const player = host(rate, { voice: voice({ mode: "ssp_inspired", intensity: 1, carrierHz: 250 }), clockFrame: rate * 2.5, fadeSeconds: 0.5 });
    const { left } = player.render(rate);
    const peak = (from: number, to: number) => Math.max(...Array.from(left.slice(from, to), Math.abs));
    expect(peak(0, 16)).toBeLessThan(0.01);
    expect(peak(1900, 2000)).toBeLessThan(0.5);
    expect(peak(4000, 8000)).toBeGreaterThan(0.95);
  });

  it("crossfades a carrier change and then sounds exactly like a voice started on the new carrier", () => {
    const rate = 8000;
    const changed = host(rate, { voice: voice({ carrierHz: 300 }), fadeSeconds: 0.001 });
    const reference = host(rate, { voice: voice({ carrierHz: 400 }), fadeSeconds: 0.001 });
    const before = changed.render(800);
    reference.render(800);
    changed.send({ type: "voice", voice: voice({ carrierHz: 400 }) });
    const during = changed.render(800);
    const settled = reference.render(800);
    const old = host(rate, { voice: voice({ carrierHz: 300 }), fadeSeconds: 0.001 });
    old.render(800);
    expect(during.left[0]).toBe(old.render(1).left[0]);
    expect(Array.from(during.left.slice(330))).toEqual(Array.from(settled.left.slice(330)));
    expect(before.running.every(Boolean)).toBe(true);
  });

  it("handles rapid overlapping and back-to-back voice switches without stepping or clicking", () => {
    const rate = 8000;
    // Choose a carrier whose phase sits at a waveform peak on the 384-frame overlap boundary
    // (384 * 203.125 / 8000 = 9.75 cycles) so dropping the first fading voice produces a click.
    const player = host(rate, {
      voice: voice({ carrierHz: 203.125, intensity: 0.8 }),
      fadeSeconds: 0.001,
    });
    const warmup = player.render(256);
    const maxNaturalStep = Math.max(
      ...Array.from(warmup.left.slice(1), (v, i) => Math.abs(v - warmup.left[i])),
    );

    // Trigger first switch, then a second switch mid-crossfade (after 128 frames = 16 ms < 40 ms),
    // and two back-to-back switches on the same frame before any samples render.
    player.send({ type: "voice", voice: voice({ carrierHz: 350, intensity: 0.8 }) });
    const mid = player.render(128);
    player.send({ type: "voice", voice: voice({ carrierHz: 450, intensity: 0.8 }) });
    player.send({ type: "voice", voice: voice({ carrierHz: 500, intensity: 0.8 }) });
    const tail = player.render(640);

    const jumpAtOverlap = Math.abs(tail.left[0] - mid.left[mid.left.length - 1]);
    expect(jumpAtOverlap).toBeLessThan(maxNaturalStep * 1.6);

    const reference = host(rate, { voice: voice({ carrierHz: 500, intensity: 0.8 }), fadeSeconds: 0.001 });
    reference.render(256 + 128);
    const settled = reference.render(640);
    expect(Array.from(tail.left.slice(400))).toEqual(Array.from(settled.left.slice(400)));
  });

  it("glides an intensity change without crossfading the waveform", () => {
    const rate = 8000;
    const player = host(rate, { voice: voice({ intensity: 1, mode: "ssp_inspired", carrierHz: 200 }), clockFrame: rate * 2.5, fadeSeconds: 0.001 });
    player.render(64);
    player.send({ type: "voice", voice: voice({ intensity: 0.25, mode: "ssp_inspired", carrierHz: 200 }) });
    const { left } = player.render(800);
    const t = (rate * 2.5 + 64 + 700) / rate;
    const raw = Math.sin(TAU * 200 * t) * (0.5 * (1 + Math.sin(TAU * 0.1 * t)));
    expect(left[700]).toBeCloseTo(Math.fround(raw * 0.25), 6);
  });

  it("fades out on stop, reports once and ignores later messages", () => {
    const rate = 8000;
    const player = host(rate, { voice: voice({ intensity: 1 }), fadeSeconds: 0.001 });
    player.render(256);
    player.send({ type: "stop", fadeSeconds: 0.02 });
    player.send({ type: "stop", fadeSeconds: 30 });
    player.send({ type: "voice", voice: voice({ intensity: 1, carrierHz: 500 }) });
    const { left, running } = player.render(512);
    expect(left.slice(256).every((sample) => sample === 0)).toBe(true);
    player.render(256);
    expect(running).toEqual([true, false, false, false]);
    expect(player.reports).toEqual([{ type: "stopped", frame: 512 }]);
  });
});

describe("vagal worklet input sanitising", () => {
  const settled = (processorOptions: unknown, frames = 64) => {
    const player = host(8000, processorOptions);
    player.render(4096);
    return player.render(frames);
  };
  const expected = (v: Voice, frame: number) => {
    const t = frame / 8000;
    return Math.fround(Math.sin(TAU * v.carrierHz * t) * (0.5 * (1 + Math.sin(TAU * 0.1 * t))) * v.intensity);
  };

  it("uses the slow swell, amplitude modulation, 432 Hz and silence without a voice", () => {
    const { left } = settled(undefined);
    expect(left.every((sample) => sample === 0)).toBe(true);
    const defaults = settled({ voice: { intensity: 1 }, fadeSeconds: 0.001 });
    expect(defaults.left[10]).toBeCloseTo(expected(voice({ mode: "ssp_inspired", intensity: 1 }), 4106), 6);
    expect(settled({ voice: "loud" }).left.every((sample) => sample === 0)).toBe(true);
  });

  it("clamps and rounds carriers and intensity, refuses unknown modes and deliveries", () => {
    const cases: [unknown, Voice][] = [
      [{ mode: "cardiac", delivery: "isochronic", carrierHz: 1000, intensity: 3 }, voice({ mode: "ssp_inspired", carrierHz: 600, intensity: 1 })],
      [{ mode: "ssp_inspired", carrierHz: 20, intensity: 0.5 }, voice({ mode: "ssp_inspired", carrierHz: 100 })],
      [{ mode: "ssp_inspired", carrierHz: 432.4, intensity: 0.5 }, voice({ mode: "ssp_inspired", carrierHz: 432 })],
      [{ mode: "ssp_inspired", carrierHz: "many", intensity: 0.5 }, voice({ mode: "ssp_inspired", carrierHz: 432 })],
    ];
    for (const [input, sanitised] of cases) {
      const { left, right } = settled({ voice: input, fadeSeconds: 0.001 });
      expect(left[20]).toBeCloseTo(expected(sanitised, 4116), 6);
      expect(right[20]).toBe(left[20]);
    }
    expect(settled({ voice: { mode: "ssp_inspired", intensity: -1 } }).left.every((sample) => sample === 0)).toBe(true);
  });

  it("bounds fades to at most a minute and replaces invalid fades with the adjustment ramp", () => {
    const levels = (fadeSeconds: unknown) => {
      const player = host(8000, { voice: voice({ intensity: 1, mode: "ssp_inspired", carrierHz: 100 }), clockFrame: 20_000, fadeSeconds });
      const { left } = player.render(8000 * 2);
      return Math.max(...Array.from(left.slice(400, 480), Math.abs));
    };
    expect(levels(-1)).toBeGreaterThan(0.9);
    expect(levels("slow")).toBe(levels(0.05));
    expect(levels(1000)).toBe(levels(60));
    expect(levels(1000)).toBeLessThan(0.01);
  });

  it("writes into however many output channels the host provides", () => {
    const player = host(8000, { voice: voice({ intensity: 1 }), fadeSeconds: 0.001 });
    expect(player.process([])).toBe(true);
    const mono = [new Float32Array(128)];
    expect(player.process([mono])).toBe(true);
    expect(mono[0].some((sample) => sample !== 0)).toBe(true);
  });
});
