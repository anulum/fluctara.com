// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Genuine shipped-worklet benchmark CLI qualification
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import test from "node:test";
import { meanUncertainty } from "../benchmarks/uncertainty.mjs";

const repository = process.cwd(), script = resolve("benchmarks/studio-exports.mjs");

/** Invoke the actual benchmark command with a finite lifetime and caller-owned output. */
function run(args, cwd = repository) {
  return spawnSync(process.execPath, [script, ...args], { cwd, encoding: "utf8", timeout: 600_000 });
}

test("actual benchmark records all nine continuous workloads and the interrupted glide and never overwrites a receipt", () => {
  const root = mkdtempSync(join(resolve(tmpdir()), "studio-export-benchmark-")), output = join(root, "receipt.json");
  const measured = run([output]);
  assert.equal(measured.status, 0, measured.stderr);
  const original = readFileSync(output), receipt = JSON.parse(original);
  assert.equal(receipt.results.length, 10);
  assert.equal(new Set(receipt.results.map(row => row.case)).size, 10);
  const interrupted = receipt.results.find(row => row.case === "retune-gap-48000");
  assert.deepEqual(interrupted.transition, {
    updateFrame: 128, gapFrame: 256, missedFrames: 768,
    message: { type: "update", leftHz: 330, rightHz: 340, amplitude: 0.1 },
  });
  const steady = receipt.results.find(row => row.case === "binaural-48000");
  assert.notEqual(interrupted.pcm_sha256, steady.pcm_sha256);
  for (const row of receipt.results) {
    assert.equal(row.frames, 48000); assert.equal(row.channels, 2);
    assert.equal(row.elapsed_ns.length, 5);
    assert.ok(row.elapsed_ns.every(value => Number.isFinite(value) && value > 0));
    assert.ok(row.min_ns <= row.median_ns && row.median_ns <= row.max_ns);
    assert.deepEqual(row.uncertainty_ns, meanUncertainty(row.elapsed_ns));
    assert.match(row.pcm_sha256, /^[a-f0-9]{64}$/);
  }
  const repeated = run([output]);
  assert.notEqual(repeated.status, 0); assert.match(repeated.stderr, /EEXIST/);
  assert.deepEqual(readFileSync(output), original);
});

test("missing and relative output paths refuse before producing a receipt", () => {
  for (const args of [[], ["relative-studio-benchmark.json"]]) {
    const refused = run(args);
    assert.notEqual(refused.status, 0);
    assert.match(refused.stderr, /explicit absolute benchmark output path/);
  }
  assert.equal(existsSync(join(repository, "relative-studio-benchmark.json")), false);
});

test("genuine processor stop after its first real quantum refuses benchmark publication", () => {
  const root = mkdtempSync(join(resolve(tmpdir()), "studio-export-benchmark-stop-"));
  mkdirSync(join(root, "public"), { mode: 0o700 });
  for (const kind of ["tonal", "noise"]) {
    const actual = join(repository, "public", `${kind}-worklet.js`), copy = join(root, "public", `${kind}-worklet.js`);
    copyFileSync(actual, copy);
    assert.deepEqual(readFileSync(copy), readFileSync(actual));
  }
  const tonal = join(root, "public/tonal-worklet.js");
  // The negative fixture retains the complete shipped PCM algorithm. Its real
  // process callback emits the first quantum, receives the actual stop message,
  // then reports the native stopped state through the same callback.
  writeFileSync(tonal, readFileSync(tonal, "utf8") + `
const originalProcess = FluctaraTonalStream.prototype.process;
FluctaraTonalStream.prototype.process = function(inputs, outputs) {
  originalProcess.call(this, inputs, outputs);
  this.port.onmessage({data: {type: "stop"}});
  return originalProcess.call(this, inputs, outputs);
};
`);
  const output = join(root, "refused.json"), refused = run([output], root);
  assert.notEqual(refused.status, 0);
  assert.match(refused.stderr, /Declared benchmark stream refused/);
  assert.equal(existsSync(output), false);
});
