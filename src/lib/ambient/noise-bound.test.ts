// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — The amplitude bound the bed peak policy rests on
//
// `scenePeak` treats a noise scene as peaking at its own `amplitude`, which
// holds only while the worklet's shaping stage stays inside [-1, 1]. Three
// colours are bounded by construction, but pink is a three-pole filter whose
// coefficients carry no such guarantee — its own l1 gain would allow roughly
// 5.8. So the bound is measured here against the real worklet rather than
// assumed, and a coefficient change that broke it would fail this test instead
// of silently admitting a bed that overruns the ceiling.

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";

const COLOURS = ["white", "pink", "brown", "blue", "violet"] as const;
/** Seed `scene-render.ts` pins for every noise scene. */
const SEED = 42;
const FRAMES = 48_000 * 30;

interface Shaper {
  sample(): number;
}
let Processor: new (options: {
  processorOptions: { color: string; amplitude: number; seed: number };
}) => Shaper;

beforeAll(() => {
  // The worklet is a script, not a module: it declares a class and hands it to
  // `registerProcessor`. Evaluating the shipped file with those globals injected
  // measures the real thing, where a transcribed copy could drift away from it.
  const source = readFileSync(resolve(process.cwd(), "public/noise-worklet.js"), "utf8");
  const base = class {
    port = { onmessage: null, postMessage() {} };
  };
  const load = new Function(
    "AudioWorkletProcessor",
    "registerProcessor",
    "currentFrame",
    "sampleRate",
    source,
  ) as (
    base: unknown,
    register: (name: string, cls: unknown) => void,
    currentFrame: number,
    sampleRate: number,
  ) => void;
  load(base, (_name, cls) => {
    Processor = cls as typeof Processor;
  }, 0, 48_000);
});

describe("the noise worklet's shaping stage", () => {
  it("never exceeds unity, so a scene peaks at its own amplitude", () => {
    for (const color of COLOURS) {
      const processor = new Processor({
        processorOptions: { color, amplitude: 1, seed: SEED },
      });
      let peak = 0;
      for (let frame = 0; frame < FRAMES; frame++) {
        const magnitude = Math.abs(processor.sample());
        if (magnitude > peak) peak = magnitude;
      }
      expect(peak, `${color} exceeded unity at ${peak}`).toBeLessThanOrEqual(1);
    }
  });

  it("keeps pink clear of the bound its filter alone would allow", () => {
    // Measured at 0.905481 over 300 s at 48 kHz on this seed; 30 s sits just
    // under that. The margin is the point: pink is the one colour where the
    // bound is empirical, so a regression should show as a rise towards 1.
    const processor = new Processor({
      processorOptions: { color: "pink", amplitude: 1, seed: SEED },
    });
    let peak = 0;
    for (let frame = 0; frame < FRAMES; frame++) {
      const magnitude = Math.abs(processor.sample());
      if (magnitude > peak) peak = magnitude;
    }
    expect(peak).toBeLessThan(0.95);
    expect(peak).toBeGreaterThan(0.5);
  });
});
