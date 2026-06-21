// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Web Audio graph: volume, stereo balance, and an analyser tap
//
// A plain <audio> element cannot pan left/right or expose its waveform, so the
// player routes the element through Web Audio: source → gain (volume) → stereo
// panner (balance) → analyser (oscilloscope tap) → destination. A media element
// can back only one MediaElementSource for its lifetime, so the graph is created
// once per element and disposed when the element is replaced.

type AudioContextCtor = typeof AudioContext;

function audioContextCtor(): AudioContextCtor | undefined {
  if (typeof window === "undefined") return undefined;
  const w = window as unknown as {
    AudioContext?: AudioContextCtor;
    webkitAudioContext?: AudioContextCtor;
  };
  return w.AudioContext ?? w.webkitAudioContext;
}

export interface AudioGraph {
  /** Set output volume, 0…1. */
  setVolume(value: number): void;
  /** Set stereo balance, -1 (left) … +1 (right). */
  setBalance(value: number): void;
  /** Analyser node for the oscilloscope. */
  readonly analyser: AnalyserNode;
  /** Resume the context (browsers start it suspended until a user gesture). */
  resume(): Promise<void>;
  /** Tear the graph and context down. */
  dispose(): void;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** True when the Web Audio API is available in this environment. */
export function isAudioGraphSupported(): boolean {
  return audioContextCtor() !== undefined;
}

/**
 * Build the volume/balance/analyser graph for an audio element. Returns null
 * when Web Audio is unavailable, so the caller can fall back to plain playback.
 */
export function createAudioGraph(element: HTMLAudioElement): AudioGraph | null {
  const Ctx = audioContextCtor();
  if (!Ctx) return null;

  const context = new Ctx();
  const source = context.createMediaElementSource(element);
  const gain = context.createGain();
  const panner = context.createStereoPanner();
  const analyser = context.createAnalyser();
  analyser.fftSize = 2048;

  source.connect(gain);
  gain.connect(panner);
  panner.connect(analyser);
  analyser.connect(context.destination);

  return {
    setVolume: (value: number) => {
      gain.gain.value = clamp(value, 0, 1);
    },
    setBalance: (value: number) => {
      panner.pan.value = clamp(value, -1, 1);
    },
    analyser,
    resume: () => (context.state === "closed" ? Promise.resolve() : context.resume()),
    dispose: () => {
      if (context.state !== "closed") void context.close();
    },
  };
}
