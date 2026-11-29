// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Web Audio graph: volume, diagonal stereo balance, discrete multichannel output, and analyser tap
//
// A plain <audio> element cannot adjust left/right balance without cross-channel bleed or
// expose its waveform, and Web Audio's StereoPannerNode mixes the opposite channel into
// the favoured ear for stereo inputs, collapsing dichotic binaural beats into monaural AM.
// This graph routes source → master gain → 2-channel splitter → diagonal [leftGain, rightGain]
// → 2-channel merger → analyser → destination so left and right carriers never cross-mix.
// When a 4+ channel hardware sink is selected in discrete multichannel mode, the destination
// switches to explicit discrete channel interpretation so headphones stay strictly isolated
// on their chosen stereo pair while an optional tactile stem shares the exact same sample clock
// on a disjoint discrete channel pair.
import { requestPlaybackAudioSession, watchAudioInterruptions, type AudioSessionNavigator } from "./audio-interruption";
import { bandQ, COMPENSATION_BANDWIDTH_OCTAVES, type CompensationBand, type EarCompensation } from "./calibration-compensation";
import {
  discreteMultichannelRouteReceipt,
  validateDiscreteMultichannelRoute,
  type DiscreteMultichannelRouteReceipt,
  type DiscreteMultichannelRouteV1,
} from "./channel-route";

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

/** Active explicit-discrete multichannel output stage bound to one hardware sample clock. */
export interface DiscreteMultichannelOutput {
  /** Shared audio context (live `AudioContext` or `OfflineAudioContext`). */
  readonly context: BaseAudioContext;
  /** Explicit discrete `ChannelMergerNode` feeding `context.destination`. */
  readonly merger: ChannelMergerNode;
  /** Validated non-overlapping headphone and tactile channel assignment. */
  readonly route: DiscreteMultichannelRouteV1;
  /** Disconnect headphone outputs and the discrete merger from the destination. */
  disconnect(): void;
}

/**
 * Configure `context.destination` in explicit discrete multichannel mode (`>= 4` channels)
 * and wire dichotic `(leftNode, rightNode)` exclusively to `route.headphoneChannels`,
 * leaving `route.tactileChannels` completely isolated for a clock-locked tactile stem.
 *
 * Works identically on live `AudioContext` and `OfflineAudioContext` (`>= 4` channels).
 *
 * @param context Target `BaseAudioContext` whose destination exposes `maxChannelCount >= 4`.
 * @param leftNode Mono left-ear audio node (output 0).
 * @param rightNode Mono right-ear audio node (output 0).
 * @param route Validated discrete multichannel route with disjoint headphone and tactile pairs.
 * @returns Handle exposing the discrete `ChannelMergerNode` and teardown callback.
 */
export function buildDiscreteMultichannelOutput(
  context: BaseAudioContext,
  leftNode: AudioNode,
  rightNode: AudioNode,
  route: DiscreteMultichannelRouteV1,
): DiscreteMultichannelOutput {
  const maxChannelCount = context.destination.maxChannelCount;
  validateDiscreteMultichannelRoute(route, maxChannelCount);

  context.destination.channelCountMode = "explicit";
  context.destination.channelInterpretation = "discrete";
  context.destination.channelCount = route.totalChannels;

  const merger = context.createChannelMerger(route.totalChannels);
  merger.channelCountMode = "explicit";
  merger.channelInterpretation = "discrete";

  const [leftPanMultiplier, rightPanMultiplier] = diagonalBalanceGains(route.pan);
  const leftPanGain = context.createGain();
  const rightPanGain = context.createGain();
  leftPanGain.gain.value = leftPanMultiplier;
  rightPanGain.gain.value = rightPanMultiplier;

  leftNode.connect(leftPanGain);
  rightNode.connect(rightPanGain);
  leftPanGain.connect(merger, 0, route.headphoneChannels[0]);
  rightPanGain.connect(merger, 0, route.headphoneChannels[1]);
  merger.connect(context.destination);

  return {
    context,
    merger,
    route: {
      version: route.version,
      totalChannels: route.totalChannels,
      headphoneChannels: [route.headphoneChannels[0], route.headphoneChannels[1]],
      tactileChannels: [route.tactileChannels[0], route.tactileChannels[1]],
      pan: route.pan,
    },
    disconnect: () => {
      try {
        leftNode.disconnect(leftPanGain);
      } catch {
        // Ignore already-disconnected headphone left node.
      }
      try {
        rightNode.disconnect(rightPanGain);
      } catch {
        // Ignore already-disconnected headphone right node.
      }
      try {
        leftPanGain.disconnect();
      } catch {
        // Ignore already-disconnected headphone left pan node.
      }
      try {
        rightPanGain.disconnect();
      } catch {
        // Ignore already-disconnected headphone right pan node.
      }
      try {
        merger.disconnect();
      } catch {
        // Ignore already-disconnected merger.
      }
    },
  };
}

/** Live playback destination owner capable of switching between stereo and discrete multichannel output. */
export interface DiscreteMultichannelHost {
  /** Maximum hardware output channels reported by the underlying destination (`>= 4` enables discrete routing). */
  readonly maxChannelCount: number;
  /**
   * Switch between explicit discrete multichannel output (`>= 4` ch) and default stereo (`null`).
   * Supplying `expectedOutput` when clearing ensures an earlier teardown never detaches a newer route.
   */
  setDiscreteMultichannelRoute(
    route: DiscreteMultichannelRouteV1 | null,
    expectedOwner?: DiscreteMultichannelOutput | symbol | null,
  ): DiscreteMultichannelRouteReceipt | null;
  /** Active discrete multichannel route, or `null` when operating in standard stereo mode. */
  getDiscreteMultichannelRoute(): DiscreteMultichannelRouteV1 | null;
  /** Active discrete multichannel output graph handle (used to attach a clock-locked tactile stem). */
  getDiscreteMultichannelOutput(): DiscreteMultichannelOutput | null;
  /**
   * Optional subscription invoked when a playback owner rebuilds the active discrete merger
   * (for example during a live seek) while preserving the logical route owner.
   */
  onDiscreteOutputReattached?(listener: (next: DiscreteMultichannelOutput) => void): () => void;
}

/** Internal handle returned by {@link createDiscreteMultichannelHost} for playback owners that rebuild graphs. */
export interface ManagedDiscreteMultichannelHost extends DiscreteMultichannelHost {
  /** Re-wire the active discrete route after an internal stereo graph rebuild (e.g. seek). */
  reattach(): void;
  /** Unconditionally release any active discrete output during host teardown. */
  dispose(): void;
}

/** Options required to bind a stereo playback owner to explicit discrete multichannel output. */
export interface DiscreteMultichannelHostOptions {
  /** Playback `BaseAudioContext` owning `destination`. */
  readonly context: BaseAudioContext;
  /** Return the current mono left headphone output node (or `null` before playback starts). */
  readonly getLeftNode: () => AudioNode | null;
  /** Return the current mono right headphone output node (or `null` before playback starts). */
  readonly getRightNode: () => AudioNode | null;
  /** Disconnect the owner's normal stereo path from `context.destination`. */
  readonly disconnectStereo: () => void;
  /** Reconnect the owner's normal stereo path to `context.destination`. */
  readonly reconnectStereo: () => void;
}

/**
 * Create a reusable {@link ManagedDiscreteMultichannelHost} so any Web Audio playback owner
 * (`/plans`, `/closedloop`, `/session`, `/studio`) can install a clock-locked discrete
 * multichannel route directly into its own `AudioDestinationNode`.
 */
export function createDiscreteMultichannelHost(
  options: DiscreteMultichannelHostOptions,
): ManagedDiscreteMultichannelHost {
  const { context, getLeftNode, getRightNode, disconnectStereo, reconnectStereo } = options;
  const maxChannelCount =
    typeof context.destination.maxChannelCount === "number" &&
    context.destination.maxChannelCount >= 1
      ? context.destination.maxChannelCount
      : 2;
  let discreteOutput: DiscreteMultichannelOutput | null = null;
  let activeRouteOwner: symbol | null = null;
  let routeEpoch = 0;
  const reattachListeners = new Set<(next: DiscreteMultichannelOutput) => void>();

  const restoreStereoDestination = () => {
    context.destination.channelCount = Math.min(2, maxChannelCount);
    context.destination.channelCountMode = "explicit";
    context.destination.channelInterpretation = "speakers";
    reconnectStereo();
  };

  return {
    maxChannelCount,
    setDiscreteMultichannelRoute: (
      nextRoute: DiscreteMultichannelRouteV1 | null,
      expectedOwner?: DiscreteMultichannelOutput | symbol | null,
    ) => {
      if (nextRoute === null) {
        if (!discreteOutput) return null;
        if (expectedOwner !== undefined) {
          if (typeof expectedOwner === "symbol") {
            if (activeRouteOwner !== expectedOwner) return null;
          } else if (discreteOutput !== expectedOwner) {
            return null;
          }
        }
        discreteOutput.disconnect();
        discreteOutput = null;
        activeRouteOwner = null;
        restoreStereoDestination();
        return null;
      }
      const leftNode = getLeftNode();
      const rightNode = getRightNode();
      if (!leftNode || !rightNode) {
        throw new Error(
          "Start audio playback on the primary multichannel interface before enabling discrete channel routing.",
        );
      }
      const receipt = discreteMultichannelRouteReceipt(
        nextRoute,
        maxChannelCount,
        ++routeEpoch,
        typeof context.currentTime === "number" && typeof context.sampleRate === "number"
          ? Math.round(context.currentTime * context.sampleRate)
          : null,
      );
      if (discreteOutput) {
        discreteOutput.disconnect();
        discreteOutput = null;
      } else {
        disconnectStereo();
      }
      activeRouteOwner =
        typeof expectedOwner === "symbol" ? expectedOwner : Symbol("discrete-route");
      discreteOutput = buildDiscreteMultichannelOutput(
        context,
        leftNode,
        rightNode,
        nextRoute,
      );
      return receipt;
    },
    getDiscreteMultichannelRoute: () => discreteOutput?.route ?? null,
    getDiscreteMultichannelOutput: () => discreteOutput,
    onDiscreteOutputReattached: (listener: (next: DiscreteMultichannelOutput) => void) => {
      reattachListeners.add(listener);
      return () => {
        reattachListeners.delete(listener);
      };
    },
    reattach: () => {
      if (!discreteOutput) return;
      const route = discreteOutput.route;
      const leftNode = getLeftNode();
      const rightNode = getRightNode();
      discreteOutput.disconnect();
      discreteOutput = null;
      if (!leftNode || !rightNode) return;
      disconnectStereo();
      const rebuilt = buildDiscreteMultichannelOutput(context, leftNode, rightNode, route);
      discreteOutput = rebuilt;
      for (const listener of reattachListeners) {
        listener(rebuilt);
      }
    },
    dispose: () => {
      activeRouteOwner = null;
      reattachListeners.clear();
      if (!discreteOutput) return;
      discreteOutput.disconnect();
      discreteOutput = null;
    },
  };
}

/** Shared Web Audio transport graph with diagonal stereo balance, discrete multichannel output, and mono-sink detection. */
export interface AudioGraph extends DiscreteMultichannelHost {
  /** Set output volume in `[0, 1]`. */
  setVolume(value: number): void;
  /** Cap the master gain at `value` in `[0, 1]` (`1` removes the cap): the output is `min(volume, ceiling)`. */
  setLevelCeiling(value: number): void;
  /** The ceiling last applied (`1` when none). */
  getLevelCeiling(): number;
  /** Set attenuation-only diagonal stereo balance in `[-1, 1]` without cross-channel mixing. */
  setBalance(value: number): void;
  /** Inspect the last applied `[leftGain, rightGain]` diagonal multipliers. */
  getBalanceGains(): readonly [number, number];
  /** Apply per-ear peaking cuts (`null` removes them); applies at once, so set it before playback. */
  setEarCompensation(compensation: EarCompensation | null): void;
  /** The per-ear cuts last applied, or `null`. */
  getEarCompensation(): EarCompensation | null;
  /** Switch between explicit discrete multichannel output (`>= 4` ch) and default stereo (`null`). */
  setDiscreteMultichannelRoute(
    route: DiscreteMultichannelRouteV1 | null,
    expectedOwner?: DiscreteMultichannelOutput | symbol | null,
  ): DiscreteMultichannelRouteReceipt | null;
  /** Active discrete multichannel route, or `null` when running in default stereo mode. */
  getDiscreteMultichannelRoute(): DiscreteMultichannelRouteV1 | null;
  /** Active discrete multichannel output stage for attaching a clock-locked tactile stem, or `null`. */
  getDiscreteMultichannelOutput(): DiscreteMultichannelOutput | null;
  /** Maximum discrete output channel count exposed by the hardware audio destination. */
  readonly maxChannelCount: number;
  /** True when the hardware/OS audio destination exposes only a single output channel. */
  readonly isMonoDestination: boolean;
  /** Analyser node for the oscilloscope and signal observer (strictly tapped off stereo headphones). */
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
 * Build the volume, diagonal stereo-identity balance, optional discrete multichannel matrix,
 * and analyser graph for an audio element.
 * Returns null when Web Audio is unavailable, so the caller can fall back to plain playback.
 */
export function createAudioGraph(element: HTMLAudioElement): AudioGraph | null {
  const Ctx = audioContextCtor();
  if (!Ctx) return null;

  requestPlaybackAudioSession(navigator as Navigator & AudioSessionNavigator);
  const context = new Ctx();
  const stopWatchingInterruptions = watchAudioInterruptions(
    context,
    () => !element.paused && !element.ended,
    document,
  );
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
  let filters: BiquadFilterNode[] = [];
  let appliedCompensation: EarCompensation | null = null;
  const route = (bands: readonly CompensationBand[], target: GainNode, output: number) => {
    let previous: AudioNode | null = null;
    for (const band of bands) {
      const filter = context.createBiquadFilter();
      filter.type = "peaking";
      filter.frequency.value = band.frequencyHz;
      filter.Q.value = bandQ(COMPENSATION_BANDWIDTH_OCTAVES);
      filter.gain.value = Math.min(0, band.gainDb);
      filters.push(filter);
      if (previous) previous.connect(filter);
      else splitter.connect(filter, output, 0);
      previous = filter;
    }
    if (previous) previous.connect(target);
    else splitter.connect(target, output, 0);
  };
  route([], leftGain, 0);
  route([], rightGain, 1);
  leftGain.connect(merger, 0, 0);
  rightGain.connect(merger, 0, 1);
  merger.connect(analyser);
  analyser.connect(context.destination);

  let appliedBalance: readonly [number, number] = [1, 1];
  let volume = 1;
  let ceiling = 1;
  let discreteOutput: DiscreteMultichannelOutput | null = null;
  let activeRouteOwner: symbol | null = null;
  let routeEpoch = 0;
  const rawMaxChannels = context.destination?.maxChannelCount;
  const maxChannelCount =
    typeof rawMaxChannels === "number" && Number.isFinite(rawMaxChannels) && rawMaxChannels >= 1
      ? Math.floor(rawMaxChannels)
      : 2;
  const isMonoDestination = maxChannelCount === 1;
  const applyMaster = () => applyAudioParam(gain.gain, Math.min(volume, ceiling), context);

  return {
    setVolume: (value: number) => {
      volume = clamp(value, 0, 1);
      applyMaster();
    },
    setLevelCeiling: (value: number) => {
      ceiling = clamp(value, 0, 1);
      applyMaster();
    },
    getLevelCeiling: () => ceiling,
    setBalance: (value: number) => {
      const [nextLeft, nextRight] = diagonalBalanceGains(value);
      appliedBalance = [nextLeft, nextRight];
      applyAudioParam(leftGain.gain, nextLeft, context);
      applyAudioParam(rightGain.gain, nextRight, context);
    },
    getBalanceGains: () => appliedBalance,
    setEarCompensation: (compensation: EarCompensation | null) => {
      splitter.disconnect();
      for (const filter of filters) filter.disconnect();
      filters = [];
      route(compensation?.left ?? [], leftGain, 0);
      route(compensation?.right ?? [], rightGain, 1);
      appliedCompensation = compensation;
    },
    getEarCompensation: () => appliedCompensation,
    setDiscreteMultichannelRoute: (
      nextRoute: DiscreteMultichannelRouteV1 | null,
      expectedOwner?: DiscreteMultichannelOutput | symbol | null,
    ) => {
      if (nextRoute === null) {
        if (discreteOutput) {
          if (expectedOwner !== undefined) {
            if (typeof expectedOwner === "symbol") {
              if (activeRouteOwner !== expectedOwner) return null;
            } else if (discreteOutput !== expectedOwner) {
              return null;
            }
          }
          discreteOutput.disconnect();
          discreteOutput = null;
          activeRouteOwner = null;
          context.destination.channelCount = Math.min(2, maxChannelCount);
          context.destination.channelCountMode = "explicit";
          context.destination.channelInterpretation = "speakers";
          analyser.connect(context.destination);
        }
        return null;
      }
      const receipt = discreteMultichannelRouteReceipt(
        nextRoute,
        maxChannelCount,
        ++routeEpoch,
        typeof context.currentTime === "number" && typeof context.sampleRate === "number"
          ? Math.round(context.currentTime * context.sampleRate)
          : null,
      );
      if (discreteOutput) {
        discreteOutput.disconnect();
        discreteOutput = null;
      } else {
        try {
          analyser.disconnect(context.destination);
        } catch {
          // Ignore if analyser was not directly connected to destination.
        }
      }
      activeRouteOwner =
        typeof expectedOwner === "symbol" ? expectedOwner : Symbol("discrete-route");
      discreteOutput = buildDiscreteMultichannelOutput(
        context,
        leftGain,
        rightGain,
        nextRoute,
      );
      return receipt;
    },
    getDiscreteMultichannelRoute: () => discreteOutput?.route ?? null,
    getDiscreteMultichannelOutput: () => discreteOutput,
    maxChannelCount,
    isMonoDestination,
    analyser,
    resume: () => (context.state === "closed" ? Promise.resolve() : context.resume()),
    dispose: () => {
      stopWatchingInterruptions();
      activeRouteOwner = null;
      discreteOutput?.disconnect();
      discreteOutput = null;
      if (context.state !== "closed") void context.close();
    },
  };
}
