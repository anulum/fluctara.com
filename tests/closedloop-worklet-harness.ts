// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Shared session graph and processor port fixtures

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, vi } from "vitest";
import {
  CLOSEDLOOP_WORKLET_PROCESSOR_NAME,
  type AudioWorkletNodeConstructorLike,
  type WorkletAudioContextLike,
  type WorkletAudioNodeLike,
  type WorkletGainNodeLike,
  type WorkletNodeLike,
} from "../src/lib/closedloop-worklet-engine";

// The integrity check itself is tested against real digests in module-integrity.test.ts; here a
// double that fetches like the real one (without the digest) checks that the engine routes every
// module through it.
const integrity = vi.hoisted(() => ({
  verifiedModuleBytes: vi.fn(
    async (
      path: string,
      fetcher?: (url: string) => Promise<{ ok: boolean; status: number; arrayBuffer(): Promise<ArrayBuffer> }>,
    ): Promise<ArrayBuffer> => {
      const response = await (fetcher ?? ((url: string) => fetch(url)))(path);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return response.arrayBuffer();
    },
  ),
  verifyRuntimeModule: vi.fn(async (path: string) => path),
}));
vi.mock("../src/lib/module-integrity", () => integrity);
export { integrity };

export const wasmBytes = readFileSync(resolve(process.cwd(), "public/fluctara_worklet_wasm_bg.wasm"));
export const realWasmModule = new WebAssembly.Module(wasmBytes);

/** Record connections and gain changes for one browser audio graph. */
export function makeFakeContext(opts: {
  state?: string;
  withRamps?: boolean;
  maxChannelCount?: number;
  withWorklet?: boolean;
  failAddModule?: boolean;
  baseLatency?: number;
  outputLatency?: number;
} = {}) {
  const events: string[] = [];
  const makeNode = (label: string): WorkletAudioNodeLike => ({
    connect: () => {
      events.push(`connect:${label}`);
    },
    disconnect: () => {
      events.push(`disconnect:${label}`);
    },
  });
  const makeGain = (label: string): WorkletGainNodeLike => ({
    ...makeNode(label),
    gain:
      opts.withRamps === false
        ? { value: 1 }
        : {
            value: 1,
            setValueAtTime: (v: number) => {
              events.push(`set:${label}:${v}`);
            },
            linearRampToValueAtTime: (v: number) => {
              events.push(`ramp:${label}:${v}`);
            },
          },
  });

  let closed = false;
  const ctx: WorkletAudioContextLike & { events: string[]; closed: () => boolean } = {
    events,
    closed: () => closed,
    state: opts.state ?? "running",
    sampleRate: 48_000,
    currentTime: 1.5,
    baseLatency: opts.baseLatency ?? 0.004,
    outputLatency: opts.outputLatency ?? 0.004,
    destination: {
      ...makeNode("destination"),
      maxChannelCount: opts.maxChannelCount ?? 2,
    },
    audioWorklet:
      opts.withWorklet === false
        ? undefined
        : {
            addModule: async (url: string) => {
              events.push(`addModule:${url}`);
              if (opts.failAddModule) throw new Error("module load failed");
            },
          },
    resume: async () => {
      ctx.state = "running";
      events.push("resume");
    },
    close: async () => {
      closed = true;
      ctx.state = "closed";
      events.push("close");
    },
    createGain: () => makeGain("gain"),
    createChannelSplitter: () => makeNode("splitter"),
    createChannelMerger: () => makeNode("merger"),
  };
  return ctx;
}

/** Capture messages crossing the worklet port for a real session. */
export function makeFakeWorkletCtor() {
  const sentMessages: unknown[] = [];
  const ports: Array<WorkletNodeLike["port"]> = [];
  let lastOptions: Record<string, unknown> | undefined;

  const Ctor: AudioWorkletNodeConstructorLike = class {
    port: WorkletNodeLike["port"];
    constructor(
      _ctx: WorkletAudioContextLike,
      name: string,
      options?: { processorOptions?: Record<string, unknown> },
    ) {
      expect(name).toBe(CLOSEDLOOP_WORKLET_PROCESSOR_NAME);
      lastOptions = options?.processorOptions;
      const portObj: WorkletNodeLike["port"] = {
        postMessage: (msg: unknown) => {
          sentMessages.push(msg);
        },
        onmessage: null,
      };
      this.port = portObj;
      ports.push(portObj);
    }
    connect() {}
    disconnect() {}
  };

  return {
    Ctor,
    sentMessages,
    ports,
    getLastOptions: () => lastOptions,
  };
}
