// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Shared audio processor test host
import { createContext, runInContext } from "node:vm";

/** Run the shipped processor in an isolated audio thread context with a 128-frame clock. */
export function host(source, rate, options) {
  let Constructor;
  let registration;
  /** @type {unknown[]} */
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
    /** Optionally seed the output so a silent processor must explicitly clear it. */
    render(frames, inputSignal, initialOutput = 0) {
      const output = [new Float32Array(frames), new Float32Array(frames)];
      const running = [];
      for (let offset = 0; offset < frames; offset += 128) {
        const size = Math.min(128, frames - offset);
        const block = output.map(() => new Float32Array(size).fill(initialOutput));
        const inBlocks = inputSignal ? [[inputSignal.subarray(offset, offset + size)]] : [];
        running.push(instance.process(inBlocks, [block]));
        for (let channel = 0; channel < 2; channel++) output[channel].set(block[channel], offset);
        context.currentFrame += size;
      }
      return { output, running };
    },
  };
}
