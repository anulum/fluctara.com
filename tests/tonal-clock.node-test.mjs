// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Shipped tonal processor sample-clock regression
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createContext, runInContext } from "node:vm";
import test from "node:test";

const path = fileURLToPath(new URL("../public/tonal-worklet.js", import.meta.url));
const source = readFileSync(path, "utf8");

/** Execute the shipped processor with an explicit quantum clock and unchanged PCM algorithm. */
function processor(rate, options) {
  let Constructor;
  const context = createContext({ sampleRate: rate, currentFrame: 0,
    AudioWorkletProcessor: class { port = { onmessage: null }; },
    registerProcessor(name, type) { assert.equal(name, "fluctara-tonal-stream-v1"); Constructor = type; },
  });
  runInContext(source, context, { filename: path });
  const voice = new Constructor({ processorOptions: options });
  return {
    send(data) { voice.port.onmessage({ data }); },
    render(frame, count = 128, channels = 2) {
      context.currentFrame = frame;
      const output = Array.from({ length: channels }, () => new Float32Array(count));
      return { output, running: voice.process([], [output]) };
    },
  };
}

const config = { kind: "stereo-sine", leftHz: 220, rightHz: 230, pulseHz: 10,
  amplitude: 0.25, dutyCycle: 0.5, edgeSamples: 220 };
const phase = { leftRad: 0.4, rightRad: 1.1, pulseRad: 0.3 };

for (const rate of [44100, 48000]) {
  test(`late and discontinuous tonal quanta retain authored phase at ${rate} Hz`, () => {
    const start = 192, voice = processor(rate, { config, initialPhase: phase, startFrame: start });
    const waiting = voice.render(0);
    assert.ok(waiting.output.every(channel => channel.every(value => value === 0)));
    for (const frame of [128, 12345, 12473, 15000]) {
      const { output } = voice.render(frame);
      for (let index = 0; index < output[0].length; index++) {
        const elapsed = frame + index - start;
        const expected = elapsed < 0 ? [0, 0] : [
          Math.sin(phase.leftRad + 2 * Math.PI * config.leftHz * elapsed / rate) * config.amplitude,
          Math.sin(phase.rightRad + 2 * Math.PI * config.rightHz * elapsed / rate) * config.amplitude,
        ];
        for (let channel = 0; channel < 2; channel++) assert.ok(Math.abs(output[channel][index] - expected[channel]) < 1e-7);
      }
    }
    voice.send({ type: "arm", startFrame: 18000 });
    assert.ok(voice.render(17900, 100).output[0].every(value => value === 0));
    const restarted = voice.render(18500, 1, 3).output;
    assert.ok(Math.abs(restarted[0][0] - Math.sin(phase.leftRad + 2 * Math.PI * 220 * 500 / rate) * 0.25) < 1e-7);
    assert.ok(Math.abs(restarted[2][0] - (restarted[0][0] + restarted[1][0]) / 2) < 1e-7);
    voice.send({ type: "reset" });
    const reset = voice.render(18500, 1).output;
    assert.ok(Math.abs(reset[0][0] - Math.sin(phase.leftRad) * 0.25) < 1e-7);
    voice.send({ type: "stop" }); assert.equal(voice.render(19000).running, false);
  });
}

test("late isochronic onset uses the authored pulse phase, including the silent half-cycle", () => {
  const voice = processor(48000, { config: { ...config, kind: "isochronic", pulseHz: 100 }, startFrame: 128 });
  const silent = voice.render(128 + 360, 80).output;
  assert.ok(silent.every(channel => channel.every(value => value === 0)));
  const audible = voice.render(128 + 500, 128).output;
  assert.ok(audible[0].some(value => Math.abs(value) > 0.2));
});

test("zero-edge isochronic voices hold their duty plateau after a late start", () => {
  const voice = processor(48000, { config: { ...config, kind: "isochronic", edgeSamples: 0, pulseHz: 1.6 }, startFrame: 128 });
  const audible = voice.render(4096, 1).output;
  assert.ok(Math.abs(audible[0][0] - Math.sin(2 * Math.PI * 220 * (4096 - 128) / 48000) * 0.25) < 1e-7);
});
