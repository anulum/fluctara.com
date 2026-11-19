// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Web Audio graph: volume, diagonal stereo balance, mono detection, and analyser tap
//
// A plain <audio> element cannot adjust left/right balance without cross-channel bleed or
// expose its waveform, and Web Audio's StereoPannerNode mixes the opposite channel into
// the favoured ear for stereo inputs, collapsing dichotic binaural beats into monaural AM.
// This graph routes source → master gain → 2-channel splitter → diagonal [leftGain, rightGain]
// → 2-channel merger → analyser → destination so left and right carriers never cross-mix.

type AudioContextCtor = typeof AudioContext;

/** Click-free AudioParam transition window in seconds (12 ms). */
export const AUDIO_GRAPH_RAMP_S = 0.012;

function audioContextCtor(): AudioContextCtor | undefined {
  if (typeof window === "undefined") return undefined;
  const w = window as unknown as {
    AudioContext?: AudioContextCtor;
    webkitAudioContext?: AudioContextCtor;
  };
  return w.AudioContext ?? w.webkitAudioContext;
}

/** Shared Web Audio transport graph with diagonal stereo balance and mono-sink detection. */
export interface AudioGraph {
  /** Set output volume in `[0, 1]`. */
  setVolume(value: number): void;
  /** Set attenuation-only diagonal stereo balance in `[-1, 1]` without cross-channel mixing. */
  setBalance(value: number): void;
  /** Inspect the last applied `[leftGain, rightGain]` diagonal multipliers. */
  getBalanceGains(): readonly [number, number];
  /** True when the hardware/OS audio destination exposes only a single output channel. */
  readonly isMonoDestination: boolean;
  /** Analyser node for the oscilloscope and signal observer. */
  readonly analyser: AnalyserNode;
  /** Resume the context (browsers start it suspended until a user gesture). */
  resume(): Promise<void>;
  /** Tear the graph and context down. */
  dispose(): void;
}

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(max, Math.max(min, value));
}

/**
 * Compute attenuation-only diagonal `[leftGain, rightGain]` multipliers matching
 * `ChannelRouteV1` `stereo-identity` semantics (`0` cross-channel bleed).
 */
export function diagonalBalanceGains(balance: number): readonly [number, number] {
  const pan = clamp(balance, -1, 1);
  if (pan === 0) return [1, 1];
  if (pan > 0) return [Math.cos((pan * Math.PI) / 2), 1];
  return [1, Math.cos((-pan * Math.PI) / 2)];
}

function applyAudioParam(
  param: AudioParam,
  target: number,
  context: BaseAudioContext,
): void {
  if (
    context.state === "running" &&
    typeof context.currentTime === "number" &&
    typeof param.setValueAtTime === "function" &&
    typeof param.linearRampToValueAtTime === "function"
  ) {
    const now = context.currentTime;
    if (typeof param.cancelAndHoldAtTime === "function") {
      param.cancelAndHoldAtTime(now);
      param.setValueAtTime(param.value, now);
    } else {
      param.cancelScheduledValues(now);
      param.setValueAtTime(param.value, now);
    }
    param.linearRampToValueAtTime(target, now + AUDIO_GRAPH_RAMP_S);
    return;
  }
  param.value = target;
}

/** True when the Web Audio API is available in this environment. */
export function isAudioGraphSupported(): boolean {
  return audioContextCtor() !== undefined;
}

/**
 * Build the volume, diagonal stereo-identity balance, and analyser graph for an audio element.
 * Returns null when Web Audio is unavailable, so the caller can fall back to plain playback.
 */
export function createAudioGraph(element: HTMLAudioElement): AudioGraph | null {
  const Ctx = audioContextCtor();
  if (!Ctx) return null;

  const context = new Ctx();
  const source = context.createMediaElementSource(element);
  const gain = context.createGain();
  // Explicit two-channel speaker interpretation on the pre-splitter GainNode upmixes
  // 1-channel mono WAVs equally to [L, R] while keeping 2-channel stereo/binaural inputs
  // strictly separated; ChannelSplitterNode itself mandates immutable "discrete" mode.
  gain.channelCount = 2;
  gain.channelCountMode = "explicit";
  gain.channelInterpretation = "speakers";
  const splitter = context.createChannelSplitter(2);
  const leftGain = context.createGain();
  const rightGain = context.createGain();
  const merger = context.createChannelMerger(2);
  const analyser = context.createAnalyser();
  analyser.fftSize = 2048;

  source.connect(gain);
  gain.connect(splitter);
  splitter.connect(leftGain, 0, 0);
  splitter.connect(rightGain, 1, 0);
  leftGain.connect(merger, 0, 0);
  rightGain.connect(merger, 0, 1);
  merger.connect(analyser);
  analyser.connect(context.destination);

  let appliedBalance: readonly [number, number] = [1, 1];
  const isMonoDestination = context.destination?.maxChannelCount === 1;

  return {
    setVolume: (value: number) => {
      applyAudioParam(gain.gain, clamp(value, 0, 1), context);
    },
    setBalance: (value: number) => {
      const [nextLeft, nextRight] = diagonalBalanceGains(value);
      appliedBalance = [nextLeft, nextRight];
      applyAudioParam(leftGain.gain, nextLeft, context);
      applyAudioParam(rightGain.gain, nextRight, context);
    },
    getBalanceGains: () => appliedBalance,
    isMonoDestination,
    analyser,
    resume: () => (context.state === "closed" ? Promise.resolve() : context.resume()),
    dispose: () => {
      if (context.state !== "closed") void context.close();
    },
  };
}
