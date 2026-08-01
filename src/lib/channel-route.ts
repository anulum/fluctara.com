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
