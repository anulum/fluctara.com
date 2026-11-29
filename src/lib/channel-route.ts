// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Versioned, explicit stereo routing without browser-default downmix.

import type { SceneBody } from "./session-plans";

/** Schema identifier for authored channel routes. */
export const CHANNEL_ROUTE_VERSION = "fluctara.channel-route.v1" as const;
/** Schema identifier for channel-route application receipts. */
export const CHANNEL_ROUTE_RECEIPT_VERSION =
  "fluctara.channel-route-receipt.v1" as const;
/** Largest supported attenuation-only pan magnitude. */
export const MAX_SAFE_PAN = 0.95;

/** Supported explicit stereo routing strategies. */
export type ChannelRouteMode = "stereo-identity" | "mono-dual";

/** Versioned channel-route configuration. */
export interface ChannelRouteV1 {
  version: typeof CHANNEL_ROUTE_VERSION;
  mode: ChannelRouteMode;
  /** Attenuation-only balance. -0.95 favours left; +0.95 favours right. */
  pan: number;
}

/** Rows are output L/R; columns are input L/R. */
export type ChannelRouteMatrix = readonly [
  readonly [number, number],
  readonly [number, number],
];

/** Evidence describing the exact matrix applied to the output graph. */
export interface ChannelRouteReceipt {
  version: typeof CHANNEL_ROUTE_RECEIPT_VERSION;
  route: ChannelRouteV1;
  matrix: ChannelRouteMatrix;
  transportEpoch: number;
  appliedAtFrame: number | null;
  preservesChannelIdentity: boolean;
  inputChannels: 2;
  outputChannels: 2;
  /** Deterministic signed-stereo probe makes crossfeed/swap visible in the receipt. */
  waveformProbe: {
    input: readonly [number, number];
    output: readonly [number, number];
  };
}

/** Error raised when a channel route violates the supported contract. */
export class ChannelRouteError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ChannelRouteError";
  }
}

/** Identity-preserving default route. */
export const DEFAULT_CHANNEL_ROUTE: Readonly<ChannelRouteV1> = Object.freeze({
  version: CHANNEL_ROUTE_VERSION,
  mode: "stereo-identity",
  pan: 0,
});

function isPhaseSensitive(body: SceneBody): boolean {
  return body.type === "binaural" || body.type === "solfeggio";
}

/**
 * Validate an authored route against every scene it can reach. Phase-sensitive
 * stereo may only use a diagonal identity-preserving matrix; it is never
 * implicitly summed, swapped, or converted to mono.
 */
export function validateChannelRoute(
  route: ChannelRouteV1,
  bodies: readonly SceneBody[],
): void {
  if (route.version !== CHANNEL_ROUTE_VERSION) {
    throw new ChannelRouteError(`unsupported route version ${String(route.version)}`);
  }
  if (route.mode !== "stereo-identity" && route.mode !== "mono-dual") {
    throw new ChannelRouteError(`unsupported route mode ${String(route.mode)}`);
  }
  if (!Number.isFinite(route.pan) || Math.abs(route.pan) > MAX_SAFE_PAN) {
    throw new ChannelRouteError(
      `pan ${route.pan} outside [-${MAX_SAFE_PAN}, ${MAX_SAFE_PAN}]`,
    );
  }
  if (route.mode === "mono-dual" && bodies.some(isPhaseSensitive)) {
    throw new ChannelRouteError(
      "mono-dual routing is forbidden for binaural or independent-stereo scenes",
    );
  }
}

function balanceGains(pan: number): readonly [number, number] {
  if (pan === 0) return [1, 1];
  if (pan > 0) return [Math.cos((pan * Math.PI) / 2), 1];
  return [1, Math.cos((-pan * Math.PI) / 2)];
}

/** Resolve the exact 2x2 matrix that the Web Audio graph must apply. */
export function channelRouteMatrix(route: ChannelRouteV1): ChannelRouteMatrix {
  const [leftGain, rightGain] = balanceGains(route.pan);
  if (route.mode === "mono-dual") {
    return [
      [0.5 * leftGain, 0.5 * leftGain],
      [0.5 * rightGain, 0.5 * rightGain],
    ];
  }
  return [
    [leftGain, 0],
    [0, rightGain],
  ];
}

/** Apply a route matrix to one stereo frame, with no implicit browser mixing. */
export function routeStereoFrame(
  matrix: ChannelRouteMatrix,
  left: number,
  right: number,
): readonly [number, number] {
  return [
    matrix[0][0] * left + matrix[0][1] * right,
    matrix[1][0] * left + matrix[1][1] * right,
  ];
}

/** Build deterministic evidence for an applied channel route. */
export function channelRouteReceipt(
  route: ChannelRouteV1,
  transportEpoch: number,
  appliedAtFrame: number | null,
): ChannelRouteReceipt {
  const matrix = channelRouteMatrix(route);
  const probeInput = [0.25, -0.5] as const;
  return {
    version: CHANNEL_ROUTE_RECEIPT_VERSION,
    route: { ...route },
    matrix,
    transportEpoch,
    appliedAtFrame,
    preservesChannelIdentity: route.mode === "stereo-identity",
    inputChannels: 2,
    outputChannels: 2,
    waveformProbe: {
      input: probeInput,
      output: routeStereoFrame(matrix, ...probeInput),
    },
  };
}

/** Schema identifier for discrete multichannel output routing (`>= 4` hardware channels). */
export const MULTICHANNEL_ROUTE_VERSION = "fluctara.multichannel-route.v1" as const;

/** Schema identifier for discrete multichannel routing receipts. */
export const MULTICHANNEL_ROUTE_RECEIPT_VERSION =
  "fluctara.multichannel-route-receipt.v1" as const;

/** Zero-based `[left, right]` discrete hardware channel pair. */
export type StereoChannelPair = readonly [number, number];

/** Versioned discrete multichannel output route keeping headphones and tactile isolated. */
export interface DiscreteMultichannelRouteV1 {
  /** Schema identifier (`fluctara.multichannel-route.v1`). */
  readonly version: typeof MULTICHANNEL_ROUTE_VERSION;
  /** Total explicit discrete output channels configured on the destination (`>= 4`). */
  readonly totalChannels: number;
  /** Zero-based `[left, right]` output channels assigned exclusively to dichotic headphones. */
  readonly headphoneChannels: StereoChannelPair;
  /** Zero-based `[left, right]` output channels assigned exclusively to the 25–80 Hz tactile stem. */
  readonly tactileChannels: StereoChannelPair;
  /** Attenuation-only headphone balance in `[-0.95, 0.95]`. */
  readonly pan: number;
}

/** Deterministic receipt proving discrete headphone/tactile isolation on a single sample clock. */
export interface DiscreteMultichannelRouteReceipt {
  /** Schema identifier (`fluctara.multichannel-route-receipt.v1`). */
  readonly version: typeof MULTICHANNEL_ROUTE_RECEIPT_VERSION;
  /** Applied discrete multichannel route snapshot. */
  readonly route: DiscreteMultichannelRouteV1;
  /** Hardware destination maximum channel count observed at validation time. */
  readonly hardwareMaxChannelCount: number;
  /** Explicit Web Audio destination channel count mode. */
  readonly channelCountMode: "explicit";
  /** Explicit Web Audio destination channel interpretation (never `"speakers"`). */
  readonly channelInterpretation: "discrete";
  /** Monotonic transport epoch counter. */
  readonly transportEpoch: number;
  /** Hardware sample frame index when applied, or `null` before start. */
  readonly appliedAtFrame: number | null;
  /** Always `true`: headphone channels preserve dichotic identity with zero tactile bleed. */
  readonly preservesChannelIdentity: true;
  /** Guaranteed linear bleed from tactile channels into headphone channels (`0`). */
  readonly headphoneBleedFromTactile: 0;
  /** Marks this receipt as a deterministic route-matrix prediction rather than measured PCM. */
  readonly evidenceBasis: "predicted_route_matrix";
  /** Attenuation-only headphone `[leftGain, rightGain]` multipliers applied in the discrete output graph. */
  readonly headphoneBalanceGains: readonly [number, number];
  /** Deterministic predicted probe mapping `[headphoneL, headphoneR, tactileL, tactileR]` onto all outputs. */
  readonly waveformProbe: {
    /** Captured samples before applying the route. */
    readonly input: readonly [number, number, number, number];
    /** Captured samples after applying the route. */
    readonly output: readonly number[];
  };
}

/**
 * List consecutive stereo channel pairs `[0, 1], [2, 3], ...` exposed by a hardware destination.
 *
 * @param maxChannelCount Hardware `AudioDestinationNode.maxChannelCount`.
 * @returns Non-overlapping zero-based stereo pairs (empty when fewer than 2 channels exist).
 */
export function availableStereoChannelPairs(
  maxChannelCount: number,
): readonly StereoChannelPair[] {
  if (!Number.isFinite(maxChannelCount) || maxChannelCount < 2) return [];
  const count = Math.floor(maxChannelCount);
  const pairs: StereoChannelPair[] = [];
  for (let ch = 0; ch + 1 < count; ch += 2) {
    pairs.push([ch, ch + 1]);
  }
  return pairs;
}

/**
 * Build the default discrete multichannel route (`Ch 1–2` headphones, `Ch 3–4` tactile)
 * when the audio destination exposes at least 4 discrete channels, or `null` otherwise.
 *
 * @param maxChannelCount Hardware `AudioDestinationNode.maxChannelCount`.
 * @returns Default `DiscreteMultichannelRouteV1` or `null` on stereo/mono devices.
 */
export function defaultDiscreteMultichannelRoute(
  maxChannelCount: number,
): DiscreteMultichannelRouteV1 | null {
  if (!Number.isFinite(maxChannelCount) || maxChannelCount < 4) return null;
  return {
    version: MULTICHANNEL_ROUTE_VERSION,
    totalChannels: Math.min(8, Math.floor(maxChannelCount)),
    headphoneChannels: [0, 1],
    tactileChannels: [2, 3],
    pan: 0,
  };
}

function isValidChannelIndex(index: number, totalChannels: number): boolean {
  return Number.isInteger(index) && index >= 0 && index < totalChannels;
}

/**
 * Fail-closed validation of a discrete multichannel output route against hardware capability.
 * Refuses `< 4` hardware channels, out-of-bounds indices, duplicate ears, and any overlap
 * between the headphone and tactile channel pairs.
 *
 * @param route Authored discrete multichannel route.
 * @param maxChannelCount Observed `AudioDestinationNode.maxChannelCount`.
 */
export function validateDiscreteMultichannelRoute(
  route: DiscreteMultichannelRouteV1,
  maxChannelCount: number,
): void {
  if (route.version !== MULTICHANNEL_ROUTE_VERSION) {
    throw new ChannelRouteError(`unsupported multichannel route version ${String(route.version)}`);
  }
  if (!Number.isInteger(maxChannelCount) || maxChannelCount < 4) {
    throw new ChannelRouteError(
      `discrete multichannel routing requires at least 4 hardware channels (found ${maxChannelCount})`,
    );
  }
  if (
    !Number.isInteger(route.totalChannels) ||
    route.totalChannels < 4 ||
    route.totalChannels > maxChannelCount
  ) {
    throw new ChannelRouteError(
      `totalChannels ${route.totalChannels} outside [4, ${maxChannelCount}]`,
    );
  }
  const [hL, hR] = route.headphoneChannels;
  const [tL, tR] = route.tactileChannels;
  if (
    !isValidChannelIndex(hL, route.totalChannels) ||
    !isValidChannelIndex(hR, route.totalChannels) ||
    !isValidChannelIndex(tL, route.totalChannels) ||
    !isValidChannelIndex(tR, route.totalChannels)
  ) {
    throw new ChannelRouteError(
      `channel indices must be integers within [0, ${route.totalChannels - 1}]`,
    );
  }
  if (hL === hR) {
    throw new ChannelRouteError("headphone left and right channels must be distinct");
  }
  if (tL === tR) {
    throw new ChannelRouteError("tactile left and right channels must be distinct");
  }
  if (hL === tL || hL === tR || hR === tL || hR === tR) {
    throw new ChannelRouteError(
      "tactile channels must not overlap headphone channels",
    );
  }
  if (!Number.isFinite(route.pan) || Math.abs(route.pan) > MAX_SAFE_PAN) {
    throw new ChannelRouteError(
      `pan ${route.pan} outside [-${MAX_SAFE_PAN}, ${MAX_SAFE_PAN}]`,
    );
  }
}

/**
 * Build deterministic routing evidence proving exact channel placement and zero tactile bleed
 * into the dichotic headphone pair on a discrete multichannel hardware sink.
 *
 * @param route Validated discrete multichannel route.
 * @param maxChannelCount Hardware `AudioDestinationNode.maxChannelCount`.
 * @param transportEpoch Monotonic transport epoch counter.
 * @param appliedAtFrame Sample frame index when applied, or `null`.
 * @returns Immutable receipt with a 4-input discrete waveform probe.
 */
export function discreteMultichannelRouteReceipt(
  route: DiscreteMultichannelRouteV1,
  maxChannelCount: number,
  transportEpoch: number,
  appliedAtFrame: number | null,
): DiscreteMultichannelRouteReceipt {
  validateDiscreteMultichannelRoute(route, maxChannelCount);
  const [leftGain, rightGain] = balanceGains(route.pan);
  const probeInput = [0.25, -0.5, 0.125, -0.125] as const;
  const output = new Array<number>(route.totalChannels).fill(0);
  output[route.headphoneChannels[0]] = leftGain * probeInput[0];
  output[route.headphoneChannels[1]] = rightGain * probeInput[1];
  output[route.tactileChannels[0]] = probeInput[2];
  output[route.tactileChannels[1]] = probeInput[3];
  return {
    version: MULTICHANNEL_ROUTE_RECEIPT_VERSION,
    route: {
      version: route.version,
      totalChannels: route.totalChannels,
      headphoneChannels: [route.headphoneChannels[0], route.headphoneChannels[1]],
      tactileChannels: [route.tactileChannels[0], route.tactileChannels[1]],
      pan: route.pan,
    },
    hardwareMaxChannelCount: maxChannelCount,
    channelCountMode: "explicit",
    channelInterpretation: "discrete",
    transportEpoch,
    appliedAtFrame,
    preservesChannelIdentity: true,
    headphoneBleedFromTactile: 0,
    evidenceBasis: "predicted_route_matrix",
    headphoneBalanceGains: [leftGain, rightGain],
    waveformProbe: {
      input: probeInput,
      output,
    },
  };
}
