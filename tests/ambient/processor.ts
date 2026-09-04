// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Execute the shipped processor in an audio-thread host
import { readFileSync } from "node:fs";
import { createContext, runInContext } from "node:vm";

/** Host shim only; the actual public worklet performs every PCM operation. */
export function processor(rate: number) {
  const reports: unknown[] = [];
  interface Processor {
    receive(message: unknown): void;
    process(inputs: Float32Array[][], outputs: Float32Array[][]): boolean;
  }
  let instance: Processor;
  const host = createContext({
    Float32Array: structuredClone(new Float32Array()).constructor, sampleRate: rate, currentFrame: 0,
    AudioWorkletProcessor: class { port = { postMessage: (message: unknown) => reports.push(message), onmessage: null }; },
    registerProcessor: (_name: string, Constructor: new () => Processor) => { instance = new Constructor(); },
  });
  runInContext(readFileSync("public/ambient-worklet.js", "utf8"), host);
  return {
    reports,
    send: (message: unknown) => instance.receive(structuredClone(message)),
    render(frames: number) {
      const output = new Float32Array(frames);
      for (let offset = 0; offset < frames; offset += 128) {
        const block = new Float32Array(Math.min(128, frames - offset));
        instance.process([], [[block]]);
        output.set(block, offset);
        host.currentFrame += block.length;
      }
      return output;
    },
  };
}
