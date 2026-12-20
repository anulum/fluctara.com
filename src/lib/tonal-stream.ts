// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Continuous browser tonal source with explicit initial phase.

import type { StoppableAudioSource } from "./noise-stream";
import type { OscillatorPhase, TonalSceneBody } from "./tonal-phase";
import { ratesForBody } from "./tonal-phase";
import { connectSignalNodes, describeSignalNode, disconnectSignalNode } from "./signal-graph";
import { verifyRuntimeModule } from "./module-integrity";

const ISOCHRONIC_EDGE_SAMPLES = 220;
const moduleLoads = new WeakMap<BaseAudioContext, Promise<void>>();

interface TonalProcessorConfig {
  kind: "stereo-sine" | "isochronic";
  leftHz: number;
  rightHz: number;
  pulseHz: number;
  amplitude: number;
  dutyCycle: number;
  edgeSamples: number;
}

async function loadModule(context: BaseAudioContext): Promise<void> {
  if (!context.audioWorklet) {
    throw new Error("AudioWorklet is required for continuous tonal audio");
  }
  let load = moduleLoads.get(context);
  if (!load) {
    const worklet = context.audioWorklet;
    load = verifyRuntimeModule("/tonal-worklet.js").then((verifiedUrl) => worklet.addModule(verifiedUrl));
    moduleLoads.set(context, load);
    load.catch(() => moduleLoads.delete(context));
  }
  await load;
}

/** Load the tonal worklet before selecting an audio-timeline start anchor. */
export async function prepareTonalStream(context: BaseAudioContext): Promise<void> {
  await loadModule(context);
}

function processorConfig(body: TonalSceneBody): TonalProcessorConfig {
  const rates = ratesForBody(body);
  return {
    kind: body.type === "isochronic" ? "isochronic" : "stereo-sine",
    ...rates,
    amplitude: body.amplitude,
    dutyCycle: body.type === "isochronic" ? body.dutyCycle : 1,
    edgeSamples: body.type === "isochronic" ? ISOCHRONIC_EDGE_SAMPLES : 0,
  };
}

/** Create a voice in the caller's live or offline context; phase begins at the armed frame. */
export async function createTonalStreamSource(
  context: BaseAudioContext,
  body: TonalSceneBody,
  phase: OscillatorPhase,
): Promise<StoppableAudioSource> {
  // Keep the phase validated here unchanged through asynchronous loading and delayed start.
  const { leftRad, rightRad, pulseRad } = phase;
  for (const angle of [leftRad, rightRad, pulseRad]) {
    if (!Number.isFinite(angle) || angle < 0 || angle >= Math.PI * 2) {
      throw new RangeError("Invalid tonal initial phase: expected radians in [0, 2π)");
    }
  }
  const initialPhase = { leftRad, rightRad, pulseRad };
  await loadModule(context);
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
      if (!destination) throw new Error("tonal source must be connected before start");
      const config = processorConfig(body);
      const startFrame = Math.max(0, Math.round(when * context.sampleRate));
      node = new AudioWorkletNode(context, "fluctara-tonal-stream-v1", {
        numberOfInputs: 0,
        numberOfOutputs: 1,
        outputChannelCount: [2],
        processorOptions: {
          config,
          initialPhase,
          startFrame,
        },
      });
      describeSignalNode(context, node, { role: "generator", source: "/tonal-worklet.js", declaredOutputChannels: 2,
        configuration: { ...config, ...initialPhase, startFrame } });
      connectSignalNodes(context, node, destination);
    },
    stop() {
      stopped = true;
      node?.port.postMessage({ type: "stop" });
      if (node) disconnectSignalNode(node);
    },
  };
}
