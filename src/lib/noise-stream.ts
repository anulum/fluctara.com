// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Continuous browser environmental-noise source.

import { verifyRuntimeModule } from "./module-integrity";
import type { SceneBody } from "./session-plans";
import { connectSignalNodes, describeSignalNode, disconnectSignalNode } from "./signal-graph";

/** Minimal lifecycle contract shared by procedural Web Audio sources. */
export interface StoppableAudioSource {
  connect(destination: AudioNode): AudioNode;
  disconnect(): void;
  /** Optional sample-frame arming for procedural sources. */
  start?(when: number): void;
  stop(when?: number): void;
}

const moduleLoads = new WeakMap<AudioContext, Promise<void>>();

async function loadModule(context: AudioContext): Promise<void> {
  if (!context.audioWorklet) throw new Error("AudioWorklet is required for continuous noise");
  let load = moduleLoads.get(context);
  if (!load) {
    const worklet = context.audioWorklet;
    load = verifyRuntimeModule("/noise-worklet.js").then((verifiedUrl) => worklet.addModule(verifiedUrl));
    moduleLoads.set(context, load);
    load.catch(() => moduleLoads.delete(context));
  }
  await load;
}

/** Load the worklet before choosing an audio-timeline start anchor. */
export async function prepareNoiseStream(context: AudioContext): Promise<void> {
  await loadModule(context);
}

/** Create bounded procedural noise; no finite AudioBuffer is allocated or looped. */
export async function createNoiseStreamSource(
  context: AudioContext,
  body: Extract<SceneBody, { type: "noise" }>,
  seed = 42,
): Promise<StoppableAudioSource> {
  await loadModule(context);
  const configuration = { color: body.color, amplitude: body.amplitude, seed };
  let destination: AudioNode | null = null;
  let node: AudioWorkletNode | null = null;
  let stopped = false;
  return {
    connect(nextDestination) {
      destination = nextDestination;
      return nextDestination;
    },
    disconnect() {
      if (node) disconnectSignalNode(node);
      destination = null;
    },
    start(when) {
      if (stopped || node) return;
      if (!destination) throw new Error("noise source must be connected before start");
      const startFrame = Math.max(0, Math.round(when * context.sampleRate));
      node = new AudioWorkletNode(context, "fluctara-noise-stream-v1", {
        numberOfInputs: 0,
        numberOfOutputs: 1,
        outputChannelCount: [2],
        processorOptions: { ...configuration, startFrame },
      });
      describeSignalNode(context, node, {
        role: "generator",
        source: "/noise-worklet.js",
        declaredOutputChannels: 2,
        configuration: { ...configuration, startFrame },
      });
      connectSignalNodes(context, node, destination);
    },
    stop() {
      stopped = true;
      node?.port.postMessage({ type: "stop" });
      if (node) disconnectSignalNode(node);
    },
  };
}
