// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Shipped procedural quantum replay boundary
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createContext, runInContext } from "node:vm";
import test from "node:test";

/** Exercise the shipped processor entry point with the clock regression observed in Chromium. */
function processor(kind, override) {
  let Constructor;
  const context = createContext({ currentFrame: 0, sampleRate: 48000,
    AudioWorkletProcessor: class { port = { onmessage: null }; },
    registerProcessor(_name, type) { Constructor = type; },
  });
  const filename = resolve(`public/${kind}-worklet.js`);
  runInContext(readFileSync(filename, "utf8"), context, { filename });
  const options = kind === "tonal" ? { config: {
    kind: "stereo-sine", leftHz: 220, rightHz: 230, pulseHz: 10,
    amplitude: 0.25, dutyCycle: 0.5, edgeSamples: 220,
  }, initialPhase: { leftRad: 0, rightRad: 0, pulseRad: 0 }, startFrame: 0 }
    : { seed: 42, color: "pink", amplitude: 0.25 };
  const voice = new Constructor({ processorOptions: override ?? options });
  return { send(data) { voice.port.onmessage({ data }); },
    render(frame, count = 128, channels = 2) {
      context.currentFrame = frame;
      const output = Array.from({ length: channels }, () => new Float32Array(count));
      return { output, running: voice.process([], [output]) };
    },
  };
}

// First 128 mono frames agreed between the real Python and compiled Rust public streams.
const noiseHashes = {
  white: "3638b6f13ff91891f778895e210ed7a5b1ed7e77784009b260e0e3e60b262057",
  pink: "99d60a3e1eaed412f33e3d1ecf8f5f96f75d2f6a8bac5f569c07df4a8379770f",
  brown: "4d02b79afc72d4aa5cfd46226370e7d9bb398c94ce429b564bc0da388c73cb45",
  blue: "c03050d15f2e0a8c45cc7d796d102f0f683b9079126d8cc23c42b3e986dd3622",
  violet: "0db5287a5aee385ff06fb3c71c325e0c26119af340ac993d6d5e3a2445389453",
};
for (const [color, expected] of Object.entries(noiseHashes)) {
  test(`noise ${color}: first quantum matches the independently qualified native PCM`, () => {
    const voice = processor("noise", { seed: 42, color, amplitude: 0.25 });
    voice.send({ type: "arm", startFrame: 256 });
    assert.ok(voice.render(128).output.every(channel => channel.every(value => value === 0)));
    const result = voice.render(256);
    assert.equal(result.running, true);
    assert.deepEqual(result.output[0], result.output[1]);
    assert.equal(createHash("sha256").update(new Uint8Array(result.output[0].buffer)).digest("hex"), expected);
    assert.deepEqual(voice.render(256).output, result.output);
    voice.send({ type: "reset" });
    assert.deepEqual(voice.render(256).output, result.output);
  });
}

for (const kind of ["tonal", "noise"]) {
  test(`${kind}: a duplicate quantum returns original PCM and leaves the next block unchanged`, () => {
    const actual = processor(kind), pristine = processor(kind);
    const original = actual.render(0).output;
    assert.deepEqual(original, pristine.render(0).output);
    assert.deepEqual(actual.render(0).output, original);
    assert.deepEqual(actual.render(128).output, pristine.render(128).output);
    assert.deepEqual(actual.render(128).output, pristine.render(128).output);
    assert.deepEqual(actual.render(256).output, pristine.render(256).output);
    actual.send({ type: "arm", startFrame: 384 });
    pristine.send({ type: "arm", startFrame: 384 });
    assert.deepEqual(actual.render(384).output, pristine.render(384).output);
    assert.deepEqual(actual.render(384).output, pristine.render(384).output);
    actual.send({ type: "reset" });
    pristine.send({ type: "reset" });
    assert.deepEqual(actual.render(384).output, pristine.render(384).output);
    actual.send({ type: "stop" });
    assert.equal(actual.render(512).running, false);
  });
  test(`${kind}: a contradictory same-frame output shape refuses without advancing state`, () => {
    const actual = processor(kind), pristine = processor(kind);
    actual.render(0); pristine.render(0);
    assert.equal(actual.render(0, 64).running, false);
    assert.equal(actual.render(0, 128, 1).running, false);
    assert.deepEqual(actual.render(128).output, pristine.render(128).output);
    // A later quantum may legitimately change shape; its first render is authoritative.
    const changed = actual.render(256, 64, 3);
    assert.equal(changed.running, true);
    assert.deepEqual(actual.render(256, 64, 3).output, changed.output);
  });
  test(`${kind}: new quanta may change frame count and channel routing while duplicate requests replay exactly`, () => {
    const actual = processor(kind), pristine = processor(kind);
    actual.render(0); pristine.render(0);
    for (const [frame, count, channels] of [[128, 64, 2], [192, 128, 1], [320, 0, 0], [320, 32, 3]]) {
      // Empty output has no PCM or phase consumption; the next nonempty request
      // therefore uses a fresh clock anchor to avoid contradicting the empty quantum.
      const anchor = count === 32 ? frame + 128 : frame;
      const emitted = actual.render(anchor, count, channels);
      assert.equal(emitted.running, true);
      assert.deepEqual(emitted.output, pristine.render(anchor, count, channels).output);
      assert.deepEqual(actual.render(anchor, count, channels).output, emitted.output);
    }
  });
}
