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

// First 128 mono frames of the backend noise stream; `pnpm ambient:fixtures` renders them again from the
// backend commit CI pins, and the backend's parity tests hold its compiled stream to the same samples.
const noiseHashes = JSON.parse(readFileSync(resolve("tests/ambient/noise-digests.json"), "utf8")).digests;
assert.deepEqual(Object.keys(noiseHashes), ["white", "pink", "brown", "blue", "violet"]);

test("noise volume ramps over the same seeded PCM and refuses invalid targets", () => {
  const options = { seed: 42, color: "white", amplitude: 0.25 };
  const voice = processor("noise", options);
  const reference = processor("noise", options);
  const rampFrames = 576;
  voice.send({ type: "update", amplitude: 0.5 });
  const first = voice.render(0, rampFrames / 2).output[0];
  voice.send({ type: "update", amplitude: 0.5 });
  voice.send({ type: "update", amplitude: -1 });
  const rest = voice.render(rampFrames / 2, rampFrames / 2 + 1).output[0];
  const baseline = reference.render(0, rampFrames + 1).output[0];
  for (let frame = 0; frame <= rampFrames; frame++) {
    const sample = frame < rampFrames / 2 ? first[frame] : rest[frame - rampFrames / 2];
    const gainRatio = 1 + Math.min(1, (frame + 1) / rampFrames);
    assert.ok(Math.abs(sample - baseline[frame] * gainRatio) < 1e-7);
  }
  const unknown = processor("noise", { ...options, color: "unrecognised" });
  assert.ok(unknown.render(0).output[0].every(sample => sample === 0));
});

for (const [color, expected] of Object.entries(noiseHashes)) {
  test(`noise ${color}: first quantum matches the independently qualified native PCM`, () => {
    const voice = processor("noise", { seed: 42, color, amplitude: 0.25, startFrame: 256 });
    assert.ok(voice.render(128).output.every(channel => channel.every(value => value === 0)));
    const result = voice.render(256);
    assert.equal(result.running, true);
    assert.deepEqual(result.output[0], result.output[1]);
    assert.equal(createHash("sha256").update(new Uint8Array(result.output[0].buffer)).digest("hex"), expected);
    const second = voice.render(384).output;
    // Late native graph attachment catches up missed frames to match continuous emission.
    const late = processor("noise", { seed: 42, color, amplitude: 0.25, startFrame: 256 });
    assert.deepEqual(late.render(384).output, second);
    voice.send({ type: "reset" });
    assert.deepEqual(voice.render(256).output, result.output);
    voice.send({ type: "arm", startFrame: 512 });
    assert.ok(voice.render(384).output.every(channel => channel.every(value => value === 0)));
    assert.deepEqual(voice.render(512).output, result.output);
  });
}

for (const kind of ["tonal", "noise"]) {
  test(`${kind}: stale worklet-scope frames advance monotonically and match a continuous clock`, () => {
    const actual = processor(kind), pristine = processor(kind);
    assert.deepEqual(actual.render(0).output, pristine.render(0).output);
    assert.deepEqual(actual.render(128).output, pristine.render(128).output);
    // Main-thread graph contention can repeat currentFrame on block N+1 and jump +256 on block N+2.
    assert.deepEqual(actual.render(128).output, pristine.render(256).output);
    assert.deepEqual(actual.render(384).output, pristine.render(384).output);
    // Consecutive stale quanta remain contiguous without phase or generator drift.
    assert.deepEqual(actual.render(384).output, pristine.render(512).output);
    assert.deepEqual(actual.render(384).output, pristine.render(640).output);
    assert.deepEqual(actual.render(768).output, pristine.render(768).output);
    actual.send({ type: "arm", startFrame: 1024 });
    pristine.send({ type: "arm", startFrame: 1024 });
    assert.deepEqual(actual.render(1024).output, pristine.render(1024).output);
    actual.send({ type: "reset" });
    pristine.send({ type: "reset" });
    assert.deepEqual(actual.render(1024).output, pristine.render(1024).output);
    actual.send({ type: "stop" });
    assert.equal(actual.render(1152).running, false);
  });
  test(`${kind}: quanta may change frame count and channel routing while stale frames stay contiguous`, () => {
    const actual = processor(kind), pristine = processor(kind);
    actual.render(0); pristine.render(0);
    for (const [frame, count, channels] of [[128, 64, 2], [192, 128, 1], [320, 0, 0], [320, 32, 3]]) {
      const emitted = actual.render(frame, count, channels);
      assert.equal(emitted.running, true);
      assert.deepEqual(emitted.output, pristine.render(frame, count, channels).output);
    }
    assert.deepEqual(actual.render(320, 64, 2).output, pristine.render(352, 64, 2).output);
  });
}
