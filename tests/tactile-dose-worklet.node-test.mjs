// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tactile vibration-dose AudioWorklet behavioural and 100% coverage suite.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createContext, runInContext } from "node:vm";
import test from "node:test";

const workletPath = fileURLToPath(new URL("../public/tactile-dose-worklet.js", import.meta.url));
const wasmPath = fileURLToPath(new URL("../public/fluctara_worklet_wasm_bg.wasm", import.meta.url));
const workletSource = readFileSync(workletPath, "utf8");
const wasmModule = new WebAssembly.Module(readFileSync(wasmPath));

const RATE = 48_000;
/** Thresholds low enough for a loud 40 Hz tone to reach the limit within seconds. */
const FAST = { weightingCode: 0, proxyEavA8Fs: 0.001, proxyElvA8Fs: 0.002 };

/**
 * Run the shipped worklet in an isolated AudioWorkletGlobalScope with the shipped engine.
 * @param {Record<string, unknown> | undefined} processorOptions Options for the processor.
 */
function host(processorOptions) {
  let Processor;
  const posted = [];
  const ctx = createContext({
    WebAssembly,
    Float32Array,
    Number,
    TypeError,
    sampleRate: RATE,
    AudioWorkletProcessor: class {
      port = { onmessage: null, postMessage: (message) => posted.push(structuredClone(message)) };
    },
    registerProcessor(name, ctor) {
      assert.equal(name, "fluctara-tactile-dose-v1");
      Processor = ctor;
    },
  });
  runInContext(workletSource, ctx, { filename: workletPath });
  const instance = new Processor(processorOptions ? { processorOptions } : undefined);
  return {
    instance,
    posted,
    send(message) {
      instance.port.onmessage({ data: message });
    },
    render(input, frames = 128, channels = 2) {
      const out = Array.from({ length: channels }, () => new Float32Array(frames).fill(9));
      const keep = instance.process(input === null ? [] : [[input]], [out]);
      return { out, keep };
    },
  };
}

/** A 40 Hz tone of `frames` samples starting at sample `start`. */
function tone(start, frames = 128, amplitude = 0.25) {
  return Float32Array.from({ length: frames }, (_, i) =>
    Math.fround(amplitude * Math.sin((2 * Math.PI * 40 * (start + i)) / RATE)),
  );
}

test("a missing engine module is refused at construction", () => {
  assert.throws(() => host(undefined), /requires a compiled WebAssembly.Module/);
  assert.throws(() => host({ wasmModule: {} }), /requires a compiled WebAssembly.Module/);
});

test("a refused configuration reports once and renders silence", () => {
  const worklet = host({ wasmModule, weightingCode: 7, proxyEavA8Fs: 0.05, proxyElvA8Fs: 0.115 });
  assert.deepEqual(worklet.posted, [{ type: "refused" }]);
  worklet.send({ type: "cap", value: 0.5 });
  const { out, keep } = worklet.render(tone(0));
  assert.equal(keep, true);
  assert.ok(out.every((channel) => channel.every((sample) => sample === 0)));
  worklet.send({ type: "stop" });
  assert.equal(worklet.render(tone(0)).keep, false);
  assert.deepEqual(worklet.posted, [{ type: "refused" }]);
});

test("an oversized quantum renders silence without counting", () => {
  const worklet = host({ wasmModule, ...FAST });
  const { out, keep } = worklet.render(tone(0, 2048), 2048, 1);
  assert.equal(keep, true);
  assert.ok(out[0].every((sample) => sample === 0));
  assert.deepEqual(worklet.posted, []);
});

test("every channel receives the counted mono stem, and the first quantum reports", () => {
  const worklet = host({ wasmModule, weightingCode: 1, proxyEavA8Fs: 0.05, proxyElvA8Fs: 0.115 });
  const input = tone(0);
  const { out } = worklet.render(input);
  for (const channel of out) assert.deepEqual(Array.from(channel), Array.from(input));
  assert.deepEqual(worklet.posted, [
    {
      type: "dose",
      status: "nominal",
      taper: 1,
      framesCounted: 128,
      weightedA8Fs: worklet.posted[0].weightedA8Fs,
      estimatedA8MS2: null,
    },
  ]);
  assert.ok(worklet.posted[0].weightedA8Fs > 0);
});

test("silence in counts nothing and routine reports follow every 32 quanta", () => {
  const worklet = host({ wasmModule, ...FAST });
  // Reports at quanta 0, 32 and 64.
  for (let quantum = 0; quantum <= 64; quantum += 1) {
    const { out } = worklet.render(null);
    assert.ok(out.every((channel) => channel.every((sample) => sample === 0)));
  }
  assert.equal(worklet.posted.length, 3);
  assert.ok(worklet.posted.every((report) => report.status === "nominal"));
  assert.ok(worklet.posted.every((report) => report.weightedA8Fs === 0));
});

test("output tapers without rising, reports each status change, and ends in silence", () => {
  const worklet = host({ wasmModule, ...FAST });
  let start = 0;
  let previous = Infinity;
  while (worklet.posted.at(-1)?.status !== "limit_reached") {
    const input = tone(start);
    const { out } = worklet.render(input, 128, 1);
    const peak = Math.max(...out[0].map(Math.abs)) / Math.max(...input.map(Math.abs));
    assert.ok(peak <= previous + 1e-6, "the gain never rises");
    previous = peak;
    start += 128;
    assert.ok(start < RATE * 120, "the limit was never reached");
  }
  const statuses = [...new Set(worklet.posted.map((report) => report.status))];
  assert.deepEqual(statuses, ["nominal", "tapering", "limit_reached"]);
  assert.equal(worklet.posted.at(-1).taper, 0);
  const { out } = worklet.render(tone(start), 128, 1);
  assert.ok(out[0].every((sample) => sample === 0));
});

test("a cap lowers the output, a stop ends rendering, and a calibrated dose reports A(8)", () => {
  const worklet = host({ wasmModule, weightingCode: 2, calibrationMS2PerFs: 3, proxyEavA8Fs: 0.05, proxyElvA8Fs: 0.115 });
  worklet.send({ type: "cap", value: 0.5 });
  worklet.send({ type: "unknown" });
  worklet.send(null);
  const input = tone(0);
  const { out } = worklet.render(input, 128, 1);
  assert.deepEqual(Array.from(out[0]), Array.from(input, (sample) => Math.fround(sample * 0.5)));
  assert.ok(worklet.posted[0].estimatedA8MS2 > 0);
  worklet.send({ type: "stop" });
  assert.equal(worklet.render(input).keep, false);
});

test("the staging view is rebound after linear memory grows", () => {
  const worklet = host({ wasmModule, ...FAST });
  worklet.render(tone(0));
  worklet.instance.wasm.memory.grow(1);
  const input = tone(128);
  const { out } = worklet.render(input, 128, 1);
  assert.deepEqual(Array.from(out[0]), Array.from(input));
});
