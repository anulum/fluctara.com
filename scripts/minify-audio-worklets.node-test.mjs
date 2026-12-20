// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Export packaging and original-versus-shipped worklet parity

import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { test } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createContext, runInContext } from "node:vm";
import { finalizeServiceWorker } from "./finalize-service-worker.mjs";
import { minifyAudioWorklets } from "./minify-audio-worklets.mjs";
import { writeModuleIntegrity } from "./write-module-integrity.mjs";

const project = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const script = join(project, "scripts/minify-audio-worklets.mjs");
const names = ["ambient-worklet.js", "breath-mic-worklet.js", "closedloop-worklet.js", "loopback-worklet.js", "noise-worklet.js", "tactile-dose-worklet.js", "tonal-worklet.js", "vagal-worklet.js", "vocal-biofeedback-worklet.js"];
const originals = new Map(names.map((name) => [name, readFileSync(join(project, "public", name), "utf8")]));
const closedLoopWasmModule = new WebAssembly.Module(readFileSync(join(project, "public/fluctara_worklet_wasm_bg.wasm")));
const mainWasmModule = new WebAssembly.Module(readFileSync(join(project, "public/fluctara_wasm_bg.wasm")));

function fixture(t) {
  const directory = mkdtempSync(join(tmpdir(), "fluctara-worklet-export-"));
  const root = join(directory, "out");
  mkdirSync(root);
  for (const name of names) cpSync(join(project, "public", name), join(root, name));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  return { root, directory };
}

test("compacts actual worklets deterministically, retaining notices and source files", async (t) => {
  const { root } = fixture(t);
  const metrics = await minifyAudioWorklets(root);
  assert.equal(metrics.length, 9);
  let saved = 0;
  for (const { name, beforeBytes, afterBytes } of metrics) {
    const source = originals.get(name);
    const output = readFileSync(join(root, name), "utf8");
    assert.equal(readFileSync(join(project, "public", name), "utf8"), source);
    assert.equal(beforeBytes, Buffer.byteLength(source));
    assert.equal(afterBytes, Buffer.byteLength(output));
    assert.equal(output.split("\n").slice(0, 7).join("\n"), source.split("\n").slice(0, 7).join("\n"));
    assert.ok(afterBytes < beforeBytes);
    saved += beforeBytes - afterBytes;
  }
  assert.ok(saved > 694, `Expected to remove the measured 694-byte excess, saved ${saved}`);
  const first = names.map((name) => readFileSync(join(root, name), "utf8"));
  await minifyAudioWorklets(root);
  assert.deepEqual(names.map((name) => readFileSync(join(root, name), "utf8")), first);
  t.diagnostic(JSON.stringify({ metrics, savedBytes: saved }));
});

test("service-worker content identity includes the final compacted bytes", async (t) => {
  const { root } = fixture(t);
  const template = join(project, "public/sw.js");
  cpSync(join(project, "public/fluctara_wasm_bg.wasm"), join(root, "fluctara_wasm_bg.wasm"));
  cpSync(join(project, "public/fluctara_worklet_wasm_bg.wasm"), join(root, "fluctara_worklet_wasm_bg.wasm"));
  writeModuleIntegrity(root);
  cpSync(template, join(root, "sw.js"));
  const before = finalizeServiceWorker(root);
  // Production integrity moves each worklet to its immutable URL; restore the exported sources
  // so the second pass compacts them first, in postbuild order.
  for (const name of names) {
    assert.equal(existsSync(join(root, name)), false);
    cpSync(join(project, "public", name), join(root, name));
  }
  await minifyAudioWorklets(root);
  rmSync(join(root, "_next"), { recursive: true, force: true });
  rmSync(join(root, "runtime-wasm-current"), { recursive: true, force: true });
  cpSync(join(project, "public/fluctara_wasm_bg.wasm"), join(root, "fluctara_wasm_bg.wasm"));
  cpSync(join(project, "public/fluctara_worklet_wasm_bg.wasm"), join(root, "fluctara_worklet_wasm_bg.wasm"));
  const integrity = writeModuleIntegrity(root);
  cpSync(template, join(root, "sw.js"));
  const after = finalizeServiceWorker(root);
  assert.notEqual(after.buildId, before.buildId);
  assert.equal(after.assets, 11);
  const manifest = readFileSync(join(root, "sw.js"), "utf8");
  for (const name of names) assert.ok(manifest.includes(`"${integrity.immutable[`/${name}`]}"`));
  const commands = JSON.parse(readFileSync(join(project, "package.json"), "utf8")).scripts;
  assert.equal(commands.postbuild, "node scripts/minify-audio-worklets.mjs && node scripts/write-module-integrity.mjs && node scripts/prune-legacy-polyfills.mjs && node scripts/prune-unused-pages-runtime.mjs && node scripts/generate-csp-hashes.mjs && node scripts/finalize-service-worker.mjs");
  assert.ok(commands["web:gate:self-test"].includes("scripts/minify-audio-worklets.node-test.mjs"));
});

for (const [label, invalidate, expected] of [
  ["missing file", (path) => unlinkSync(path), /ENOENT/],
  ["symlink", (path) => { unlinkSync(path); symlinkSync(join(project, "public/tonal-worklet.js"), path); }, /regular file/],
  ["missing notice", (path) => writeFileSync(path, "registerProcessor('missing', class {});"), /notice/],
  ["wrong licence", (path) => writeFileSync(path, originals.get("tonal-worklet.js").replace("AGPL-3.0-or-later", "unknown")), /notice/],
  ["incomplete notice", (path) => writeFileSync(path, originals.get("tonal-worklet.js").replace("// Commercial license available", "")), /notice/],
  ["malformed syntax", (path) => writeFileSync(path, `${originals.get("tonal-worklet.js")}\nfunction {`), /Transform failed/],
]) {
  test(`refuses ${label} before modifying any preceding worklet`, async (t) => {
    const { root } = fixture(t);
    invalidate(join(root, "tonal-worklet.js"));
    await assert.rejects(minifyAudioWorklets(root), expected);
    for (const name of names.slice(0, 2)) assert.equal(readFileSync(join(root, name), "utf8"), originals.get(name));
  });
}

test("real CLI handles explicit and default export paths; import performs no write", (t) => {
  for (const explicit of [true, false]) {
    const { root, directory } = fixture(t);
    const args = explicit ? [script, root] : [script];
    const result = JSON.parse(execFileSync(process.execPath, args, { cwd: directory, encoding: "utf8", timeout: 15000 }));
    assert.equal(result.length, 9);
    assert.ok(result.every(({ beforeBytes, afterBytes }) => afterBytes < beforeBytes));
  }
  const output = execFileSync(process.execPath, ["--input-type=module", "-e", `await import(${JSON.stringify(pathToFileURL(script).href)})`], { encoding: "utf8", timeout: 15000 });
  assert.equal(output, "");
});

function host(source, rate, options) {
  let Constructor;
  let registration;
  const reports = [];
  const context = createContext({
    WebAssembly, Float32Array, Float64Array, Int32Array, Uint8Array, SharedArrayBuffer, Atomics,
    currentFrame: 0, sampleRate: rate,
    AudioWorkletProcessor: class { port = { postMessage: (message) => reports.push(structuredClone(message)) }; },
    registerProcessor: (name, type) => { registration = name; Constructor = type; },
  });
  runInContext(source, context);
  const instance = new Constructor({ processorOptions: options });
  return {
    registration, reports,
    send(data) { instance.port.onmessage({ data: structuredClone(data) }); },
    render(frames, inputSignal) {
      const output = [new Float32Array(frames), new Float32Array(frames)];
      const running = [];
      for (let offset = 0; offset < frames; offset += 128) {
        const size = Math.min(128, frames - offset);
        const block = output.map(() => new Float32Array(size));
        const inBlocks = inputSignal ? [[inputSignal.subarray(offset, offset + size)]] : [];
        running.push(instance.process(inBlocks, [block]));
        for (let channel = 0; channel < 2; channel++) output[channel].set(block[channel], offset);
        context.currentFrame += size;
      }
      return { output, running };
    },
  };
}

test("shipped and original processors produce identical PCM, messages and stop behaviour", async (t) => {
  const { root } = fixture(t);
  await minifyAudioWorklets(root);
  const packets = JSON.parse(readFileSync(join(project, "tests/ambient/native-packets.json"), "utf8"));
  let cases = 0;
  for (const rate of [44100, 48000]) {
    const scenarios = [];
    for (const kind of ["binaural", "isochronic"]) {
      for (const pulseHz of [0.1, 1.6, 100]) scenarios.push({ name: "tonal-worklet.js", options: {
        config: { kind, leftHz: 237.25, rightHz: 237.25 + pulseHz, pulseHz, amplitude: 0.31, dutyCycle: 0.63, edgeSamples: 240 },
        initialPhase: { leftRad: 2.3, rightRad: 0.4, pulseRad: 1.7 }, startFrame: 128,
      } });
    }
    for (const [mode, delivery, carrierHz] of [
      ["ssp_inspired", "binaural", 100], ["low_frequency", "amplitude_modulation", 600],
      ["anti_stress", "binaural", 432], ["anti_inflammatory", "amplitude_modulation", 257],
    ]) {
      scenarios.push({ name: "vagal-worklet.js", options: {
        voice: { mode, delivery, carrierHz, intensity: 0.43 }, clockFrame: rate * 2 - 256, fadeSeconds: 0.004,
      } });
    }
    for (const color of ["white", "pink", "brown", "blue", "violet"]) {
      scenarios.push({ name: "noise-worklet.js", options: { color, amplitude: 0.27, seed: 12345 } });
    }
    for (const mode of ["theta_gamma_pac", "rsa_baroreflex"]) {
      scenarios.push({
        name: "closedloop-worklet.js",
        options: {
          wasmModule: closedLoopWasmModule,
          mode,
          outputLatencyMs: 6,
          isBluetoothA2dp: false,
          latencyMeasured: true,
        },
        closedLoopSlot: mode === "theta_gamma_pac" ? 1 : 2,
      });
    }
    for (const packet of packets.filter(({ request }) => request.sample_rate_hz === rate)) {
      const bytes = Buffer.from(packet.packet, "base64");
      const offset = 4 + bytes.readUInt32LE(0);
      const pcm = new Float32Array(packet.request.frame_count);
      for (let frame = 0; frame < pcm.length; frame++) pcm[frame] = bytes.readFloatLE(offset + frame * 4);
      scenarios.push({ name: "ambient-worklet.js", options: {}, pcm, start: packet.request.start_frame });
    }
    const micInput = new Float32Array(4096);
    for (let i = 0; i < micInput.length; i++) {
      micInput[i] = 0.2 * Math.sin((2 * Math.PI * 600 * i) / rate) * (0.5 + 0.5 * Math.sin((2 * Math.PI * 0.2 * i) / rate));
    }
    scenarios.push({ name: "breath-mic-worklet.js", options: { minSnrDb: 6 }, micInput });
    const vocalMicInput = new Float32Array(4096);
    for (let i = 0; i < vocalMicInput.length; i++) {
      const w = (2 * Math.PI * 130 * i) / rate;
      vocalMicInput[i] = 0.35 * Math.sin(w) + 0.14 * Math.sin(2 * w);
    }
    scenarios.push({
      name: "vocal-biofeedback-worklet.js",
      options: { wasmModule: mainWasmModule, targetHz: 130, lockToleranceCents: 35 },
      micInput: vocalMicInput,
    });
    for (const { name, options, pcm, start, closedLoopSlot, micInput } of scenarios) {
      const pair = [host(originals.get(name), rate, options), host(readFileSync(join(root, name), "utf8"), rate, options)];
      assert.equal(pair[0].registration, pair[1].registration);
      for (const processor of pair) {
        if (pcm) {
          processor.send({ type: "reset", generation: 1, startFrame: start, endFrame: start + pcm.length });
          processor.send({ type: "chunk", generation: 1, startFrame: start, pcm });
          processor.send({ type: "arm", generation: 1, contextFrame: 128, contentFrame: start });
        } else if (closedLoopSlot !== undefined) {
          const samples = closedLoopSlot === 1
            ? Array.from({ length: 125 }, (_, n) => 35 * Math.cos((2 * Math.PI * 6 * n) / 250))
            : [980, 1015, 995];
          processor.send({
            type: "ingest",
            slotIdx: closedLoopSlot,
            samples,
            sampleRateHz: closedLoopSlot === 1 ? 250 : 1,
            clockUncertaintyNs: 500_000,
            qualityFlagCode: 0,
            enqueueMs: 0,
          });
        } else if (micInput) {
          processor.send({ type: "reset" });
        } else processor.send({ type: "arm", startFrame: 128 });
      }
      const capture = pair.map((processor) => processor.render(micInput ? micInput.length : 1024, micInput));
      assert.deepEqual(capture[0], capture[1]);
      if (micInput) {
        assert.ok(pair[0].reports.length > 0);
        assert.ok(capture[0].output.every((channel) => channel.every((sample) => sample === 0)));
      } else {
        assert.ok(capture[0].output.some((channel) => channel.some((sample) => sample !== 0)));
      }
      for (const processor of pair) processor.send({ type: "stop" });
      assert.deepEqual(pair[0].render(4096), pair[1].render(4096));
      assert.deepEqual(pair[0].reports, pair[1].reports);
      cases++;
    }
  }
  assert.equal(cases, 52);

  // Verify original-vs-shipped parity for tactile-dose-worklet.js: same limited PCM and reports.
  for (const rate of [44100, 48000]) {
    const options = { wasmModule: closedLoopWasmModule, weightingCode: 0, proxyEavA8Fs: 0.001, proxyElvA8Fs: 0.002 };
    const stem = Float32Array.from({ length: 4096 }, (_, i) => 0.25 * Math.sin((2 * Math.PI * 40 * i) / rate));
    const pair = [host(originals.get("tactile-dose-worklet.js"), rate, options), host(readFileSync(join(root, "tactile-dose-worklet.js"), "utf8"), rate, options)];
    assert.equal(pair[0].registration, pair[1].registration);
    const capture = pair.map((processor) => processor.render(stem.length, stem));
    assert.deepEqual(capture[0], capture[1]);
    assert.ok(capture[0].output[0].some((sample) => sample !== 0));
    assert.deepEqual(pair[0].reports, pair[1].reports);
    for (const processor of pair) processor.send({ type: "stop" });
    assert.deepEqual(pair[0].render(256), pair[1].render(256));
  }

  // Verify original-vs-shipped dual-channel capture parity for loopback-worklet.js.
  for (const rate of [44100, 48000]) {
    const opts = { maxSamples: 2048, firstActiveIdx: 128, onsetThreshold: 0.025, totalCaptureSamples: 512 };
    /** Vary render sizes and introduce a clock discontinuity before the selected block. */
    const runCapture = (source, sizes = [], jump = 0, jumpAt = 3) => {
      let Constructor;
      let registration;
      const reports = [];
      const ctx = createContext({
        Float32Array, currentFrame: 0, sampleRate: rate,
        AudioWorkletProcessor: class { port = { postMessage: (m) => reports.push(structuredClone(m)) }; },
        registerProcessor: (name, type) => { registration = name; Constructor = type; },
      });
      runInContext(source, ctx);
      const inst = new Constructor({ processorOptions: opts });
      const running = [];
      for (let q = 0; q < 8; q++) {
        const frames = sizes[q] ?? 128;
        if (q === jumpAt) ctx.currentFrame += jump;
        const mic = new Float32Array(frames);
        const ref = new Float32Array(frames);
        if (q === 2) { ref[0] = 0.1; mic[16] = 0.08; }
        running.push(inst.process([[mic, ref]], [[]]));
        ctx.currentFrame += frames;
      }
      inst.port.onmessage({ data: { type: "stop" } });
      running.push(inst.process([[new Float32Array(128), new Float32Array(128)]], [[]]));
      return { registration, reports, running };
    };
    const original = originals.get("loopback-worklet.js");
    const compact = readFileSync(join(root, "loopback-worklet.js"), "utf8");
    for (const [sizes, jump, jumpAt, expected] of [
      [[], 0, 3, 0],
      [[], 128, 3, 1],
      [[128, 128, 128, 256], 0, 3, 0],
      [[128, 128, 128, 256], 128, 3, 1],
      [[128, 128, 256, 128], 0, 3, 0],
      [[128, 128, 256, 128], -128, 3, 1],
      [[128, 128, 64, 96, 128, 128], 64, 2, 0],
      [[128, 128, 64, 96, 128, 128], 32, 4, 1],
    ]) {
      const orig = runCapture(original, sizes, jump, jumpAt);
      const shipped = runCapture(compact, sizes, jump, jumpAt);
      assert.deepEqual(orig, shipped);
      assert.equal(orig.registration, "fluctara-loopback-capture-v1");
      assert.equal(orig.reports[0]?.type, "complete");
      assert.equal(orig.reports[0]?.frameGaps, expected, JSON.stringify({ rate, sizes, jump, jumpAt }));
      assert.equal(orig.reports[0]?.startIdx, 128);
      assert.equal(orig.reports[0].mic[272], Math.fround(0.08));
      assert.equal(orig.reports[0].ref[256], Math.fround(0.1));
    }
  }
});
