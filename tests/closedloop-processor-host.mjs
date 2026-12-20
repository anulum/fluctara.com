// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Isolated browser host for the shipped closed-loop processor.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createContext, runInContext } from "node:vm";

const workletPath = fileURLToPath(new URL("../public/closedloop-worklet.js", import.meta.url));
const wasmPath = fileURLToPath(new URL("../public/fluctara_worklet_wasm_bg.wasm", import.meta.url));
const workletSource = readFileSync(workletPath, "utf8");
export const wasmBytes = readFileSync(wasmPath);
export const wasmModule = new WebAssembly.Module(wasmBytes);

export const RING_SAB_BYTES = 32 + 64 * 72 * 8;
export const TELEMETRY_SAB_BYTES = 8 + 16 * 8;

/**
 * Instantiate the shipped worklet inside an isolated AudioWorkletGlobalScope VM
 * without TextDecoder, TextEncoder, fetch, or URL globals.
 */
export function createWorkletHost(rate, processorOptions, includeSharedArrayBuffer = true) {
  let ProcessorCtor;
  const posted = [];
  const globals = {
    WebAssembly,
    Float32Array,
    Float64Array,
    Int32Array,
    Uint8Array,
    Atomics,
    Math,
    Number,
    Boolean,
    Array,
    TypeError,
    RangeError,
    sampleRate: rate,
    currentFrame: 0,
    AudioWorkletProcessor: class {
      port = {
        onmessage: null,
        postMessage: (msg) => posted.push(structuredClone(msg)),
      };
    },
    registerProcessor(name, ctor) {
      assert.equal(name, "fluctara-closedloop-worklet-v1");
      ProcessorCtor = ctor;
    },
  };
  if (includeSharedArrayBuffer) {
    globals.SharedArrayBuffer = SharedArrayBuffer;
  }
  const ctx = createContext(globals);
  runInContext(workletSource, ctx, { filename: workletPath });
  const instance = new ProcessorCtor(processorOptions ? { processorOptions } : undefined);
  return {
    ctx,
    instance,
    posted,
    send(msg) {
      instance.port.onmessage({ data: msg });
    },
    render(frame, length = 128, channelCount = 2) {
      ctx.currentFrame = frame;
      const out = Array.from({ length: channelCount }, () => new Float32Array(length));
      const keepAlive = instance.process([], [out]);
      return { out, keepAlive };
    },
  };
}
