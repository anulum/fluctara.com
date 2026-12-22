// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Shipped procedural stream cost comparison
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { loadavg } from "node:os";
import { isAbsolute, resolve } from "node:path";
import { createContext, runInContext } from "node:vm";
import { meanUncertainty } from "./uncertainty.mjs";

const output = process.argv[2];
if (!output || !isAbsolute(output)) throw new Error("Supply an explicit absolute benchmark output path");
const frames = 48000, repeats = 5;
const cases = [];
for (const rate of [44100, 48000]) for (const kind of ["binaural", "isochronic"]) {
  cases.push({ name: `${kind}-${rate}`, rate, kind: "tonal", options: { config: {
    kind: kind === "isochronic" ? "isochronic" : "stereo-sine", leftHz: 220,
    rightHz: kind === "isochronic" ? 220 : 230, pulseHz: kind === "isochronic" ? 1.6 : 10,
    amplitude: 0.25, dutyCycle: 0.5, edgeSamples: 220,
  }, initialPhase: { leftRad: 0, rightRad: 0, pulseRad: 0 }, startFrame: 0 } });
}
for (const color of ["white", "pink", "brown", "blue", "violet"]) {
  cases.push({ name: `noise-${color}`, rate: 48000, kind: "noise",
    options: { seed: 42, color, amplitude: 0.25 } });
}
// Keep the original continuous workloads comparable and measure one interrupted glide.
cases.push({
  ...cases.find(item => item.name === "binaural-48000"),
  name: "retune-gap-48000",
  transition: {
    updateFrame: 128, gapFrame: 256, missedFrames: 768,
    message: { type: "update", leftHz: 330, rightHz: 340, amplitude: 0.1 },
  },
});
const records = [], sources = {};
for (const item of cases) {
  const path = resolve(`public/${item.kind}-worklet.js`), source = readFileSync(path, "utf8");
  sources[`public/${item.kind}-worklet.js`] = createHash("sha256").update(source).digest("hex");
  let Constructor;
  const context = createContext({ sampleRate: item.rate, currentFrame: 0,
    AudioWorkletProcessor: class { port = { onmessage: null }; },
    registerProcessor(_name, type) { Constructor = type; },
  });
  runInContext(source, context, { filename: path });
  /** Run the shipped processor under its explicit quantum clock; no alternative DSP is supplied. */
  const generate = () => {
    const voice = new Constructor({ processorOptions: item.options }), result = new Float32Array(frames * 2);
    for (let frame = 0; frame < frames; frame += 128) {
      const transition = item.transition;
      if (transition && frame === transition.updateFrame) {
        voice.port.onmessage({ data: transition.message });
      }
      context.currentFrame = transition && frame >= transition.gapFrame
        ? frame + transition.missedFrames : frame;
      const count = Math.min(128, frames - frame), left = new Float32Array(count), right = new Float32Array(count);
      if (!voice.process([], [[left, right]])) throw new Error("Declared benchmark stream refused");
      for (let index = 0; index < count; index++) {
        result[(frame + index) * 2] = left[index]; result[(frame + index) * 2 + 1] = right[index];
      }
    }
    return result;
  };
  generate();
  const times = [];
  let samples;
  for (let repeat = 0; repeat < repeats; repeat++) {
    const started = process.hrtime.bigint(); samples = generate();
    times.push(Number(process.hrtime.bigint() - started));
  }
  const sorted = [...times].sort((a, b) => a - b);
  records.push({ case: item.name, lane: "shipped-worklet-node-clock", configuration: item.options, transition: item.transition,
    frames, channels: 2, elapsed_ns: times, median_ns: sorted[2], min_ns: sorted[0], max_ns: sorted.at(-1),
    uncertainty_ns: meanUncertainty(times),
    pcm_sha256: createHash("sha256").update(new Uint8Array(samples.buffer)).digest("hex") });
}
writeFileSync(output, JSON.stringify({ schema_version: "fluctara.studio-stream-cost.v1",
  measured_at: new Date().toISOString(), node: process.version, host_load_average: loadavg(),
  host_context: "Shared Samsung workstation; no CPU isolation; production cost acceptance pending",
  method: { warmup: 1, repeats, frames, boundary: "shipped processor construction and generation under an explicit clock; no browser graph or codecs" },
  source_sha256: sources, results: records,
}, null, 2) + "\n", { flag: "wx", mode: 0o600 });
