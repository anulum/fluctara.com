// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Shared-context ambient worklet loading

import { verifyRuntimeModule } from "../module-integrity";

const loads = new WeakMap<BaseAudioContext, Promise<void>>();

/** Load once per existing context; failed loads remain retryable. */
export async function prepareAmbientStream(context: BaseAudioContext): Promise<void> {
  if (context.sampleRate !== 44100 && context.sampleRate !== 48000) throw new Error("Unsupported ambient sample rate");
  if (!context.audioWorklet) throw new Error("AudioWorklet is required for ambient playback");
  let load = loads.get(context);
  if (!load) {
    const worklet = context.audioWorklet;
    load = verifyRuntimeModule("/ambient-worklet.js").then((verifiedUrl) => worklet.addModule(verifiedUrl));
    loads.set(context, load);
  }
  try { await load; }
  catch (error) {
    if (loads.get(context) === load) loads.delete(context);
    throw error;
  }
}

/** Create only a mono bed node; context and carrier routing remain caller-owned. */
export async function createAmbientStream(context: BaseAudioContext): Promise<AudioWorkletNode> {
  await prepareAmbientStream(context);
  return new AudioWorkletNode(context, "fluctara-ambient-stream-v1", {
    numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [1],
  });
}
