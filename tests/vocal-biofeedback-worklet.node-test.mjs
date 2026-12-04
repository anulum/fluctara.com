// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — AudioWorklet node tests for vocal-biofeedback-worklet.js (100% coverage)

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const WORKLET_SRC = readFileSync(join(ROOT, "public/vocal-biofeedback-worklet.js"), "utf8");
const WASM_MODULE = new WebAssembly.Module(readFileSync(join(ROOT, "public/fluctara_wasm_bg.wasm")));

function synthHarmonicVoice(sr, durationS, baseHz, vibratoCents = 0, vibratoRateHz = 5.5) {
  const n = Math.round(sr * durationS);
  const out = new Float32Array(n);
  let phase = 0;
  for (let i = 0; i < n; i += 1) {
    const t = i / sr;
    const hz = vibratoCents > 0
      ? baseHz * Math.pow(2, (vibratoCents * Math.sin(2 * Math.PI * vibratoRateHz * t)) / 1200)
      : baseHz;
    phase += (2 * Math.PI * hz) / sr;
    out[i] = 0.36 * Math.sin(phase) + 0.16 * Math.sin(2 * phase) + 0.08 * Math.sin(3 * phase) + 0.04 * Math.sin(4 * phase);
  }
  return out;
}

function createHost(sampleRate, processorOptions) {
  let ProcessorClass = null;
  const posted = [];
  const context = vm.createContext({
    sampleRate,
    WebAssembly,
    Float32Array,
    Float64Array,
    Uint8Array,
    Math,
    Number,
    Error,
    AudioWorkletProcessor: class {
      constructor() {
        this.port = {
          onmessage: null,
          postMessage: (m) => posted.push(m),
        };
      }
    },
    registerProcessor: (name, cls) => {
      assert.equal(name, "fluctara-vocal-biofeedback");
      ProcessorClass = cls;
    },
  });
  vm.runInContext(WORKLET_SRC, context, { filename: join(ROOT, "public/vocal-biofeedback-worklet.js") });
  const proc = processorOptions === null ? new ProcessorClass() : new ProcessorClass({ processorOptions });
  return {
    proc,
    posted,
    send: (data) => proc.port.onmessage?.({ data }),
    feed(pcm, quantum = 128) {
      let alive = true;
      for (let off = 0; off < pcm.length; off += quantum) {
        const chunk = pcm.subarray(off, Math.min(pcm.length, off + quantum));
        alive = proc.process([[chunk]]);
      }
      return alive;
    },
  };
}

test("locks synthetic voice harmonics (65, 130, 136.1+vibrato, 260, 440+vibrato Hz) within 1 Hz", () => {
  const sr = 48000;
  for (const [hz, vib] of [[65, 0], [130, 0], [136.1, 18], [260, 0], [440, 20]]) {
    const h = createHost(sr, { wasmModule: WASM_MODULE, targetHz: hz, lockToleranceCents: 35 });
    const pcm = synthHarmonicVoice(sr, 0.55, hz, vib);
    assert.equal(h.feed(pcm, 128), true);
    const last = h.posted.filter((m) => m.type === "telemetry").at(-1);
    assert.ok(last, `expected telemetry for ${hz} Hz`);
    assert.equal(last.voiced, true);
    assert.equal(last.pitchLocked, true);
    assert.ok(Math.abs(last.f0Hz - hz) < 1.0, `pitch error >= 1 Hz at ${hz} Hz: got ${last.f0Hz}`);
    assert.ok(last.hnrDb > 12);
    assert.ok(last.harmonicStability > 0.65);
    assert.ok(last.exhaleHumContinuityS >= 0.4);
    assert.ok(last.resonanceCoherence > 0.7);
    // Ensure zero raw PCM array leaves the processor.
    for (const v of Object.values(last)) assert.equal(Array.isArray(v), false);
    h.send({ type: "stop" });
  }
});

test("covers control messages, defaults, empty/large chunks, stop lifecycle, and constructor refusals", () => {
  assert.throws(() => createHost(48000, null), /WebAssembly\.Module/);
  assert.throws(() => createHost(48000, {}), /WebAssembly\.Module/);
  assert.throws(() => createHost(0, { wasmModule: WASM_MODULE }), /Invalid sample rate/);

  // Defaults for omitted targetHz / lockToleranceCents
  const h = createHost(48000, { wasmModule: WASM_MODULE });
  assert.equal(h.proc.process([]), true);
  assert.equal(h.proc.process([[new Float32Array(0)]]), true);

  // Oversized chunk (>4096 samples) exercises chunked staging loop
  const big = synthHarmonicVoice(48000, 0.25, 136.1);
  assert.equal(h.proc.process([[big]]), true);
  assert.ok(h.posted.some((m) => m.type === "telemetry"));

  // Ignore invalid messages; accept target update and reset; stop tears down handle cleanly
  h.send(null);
  h.send({ type: "target", targetHz: 196 });
  h.send({ type: "reset" });
  h.send({ type: "unknown" });
  h.send({ type: "stop" });
  h.send({ type: "reset" });
  assert.equal(h.posted.at(-1).type, "stopped");
  assert.equal(h.proc.process([[new Float32Array(128)]]), false);
});

function wasmSec(id, body) {
  return [id, body.length, ...body];
}
function wasmStr(s) {
  const b = [...Buffer.from(s, "utf8")];
  return [b.length, ...b];
}
function buildThrowWasm(withMemory, withStub) {
  const types = [0x02, 0x60, 0x02, 0x7f, 0x7f, 0x00, 0x60, 0x03, 0x7c, 0x7c, 0x7c, 0x01, 0x7f];
  if (withStub) {
    types[0] = 0x03;
    types.push(0x60, 0x00, 0x01, 0x7f); // type 2: () -> i32
  }
  const imports = [
    withStub ? 0x02 : 0x01,
    ...wasmStr("env"), ...wasmStr("__wbindgen_throw"), 0x00, 0x00,
  ];
  if (withStub) imports.push(...wasmStr("env"), ...wasmStr("unused_stub"), 0x00, 0x02);
  const funcIdx = withStub ? 2 : 1;
  const funcs = [0x01, 0x01];
  const exports = [withMemory ? 0x02 : 0x01];
  if (withMemory) exports.push(...wasmStr("memory"), 0x02, 0x00);
  exports.push(...wasmStr("vocal_worklet_create"), 0x00, funcIdx);
  const codeBody = withStub
    ? [0x00, 0x10, 0x01, 0x1a, 0x41, 0x00, 0x41, withMemory ? 0x09 : 0x00, 0x10, 0x00, 0x41, 0x00, 0x0b]
    : [0x00, 0x41, 0x00, 0x41, withMemory ? 0x09 : 0x00, 0x10, 0x00, 0x41, 0x00, 0x0b];
  const bytes = [
    0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00,
    ...wasmSec(1, types),
    ...wasmSec(2, imports),
    ...wasmSec(3, funcs),
    ...(withMemory ? wasmSec(5, [0x01, 0x00, 0x01]) : []),
    ...wasmSec(7, exports),
    ...wasmSec(10, [0x01, codeBody.length, ...codeBody]),
    ...(withMemory ? wasmSec(11, [0x01, 0x00, 0x41, 0x00, 0x0b, ...wasmStr("panic msg")]) : []),
  ];
  return new WebAssembly.Module(new Uint8Array(bytes));
}

test("decodes __wbindgen_throw UTF-8 panic text from WASM linear memory and falls back cleanly", () => {
  assert.throws(() => createHost(48000, { wasmModule: buildThrowWasm(true, true) }), /panic msg/);
  assert.throws(() => createHost(48000, { wasmModule: buildThrowWasm(false, false) }), /WASM panic/);
});
