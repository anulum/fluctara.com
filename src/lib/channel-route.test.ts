// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
import { describe, expect, it } from "vitest";
import {
  CHANNEL_ROUTE_VERSION,
  channelRouteMatrix,
  channelRouteReceipt,
  routeStereoFrame,
  MULTICHANNEL_ROUTE_RECEIPT_VERSION,
  MULTICHANNEL_ROUTE_VERSION,
  availableStereoChannelPairs,
  defaultDiscreteMultichannelRoute,
  discreteMultichannelRouteReceipt,
  validateChannelRoute,
  validateDiscreteMultichannelRoute,
  type ChannelRouteV1,
  type DiscreteMultichannelRouteV1,
} from "./channel-route";

const binaural = {
  type: "binaural" as const,
  carrierHz: 200,
  beatHz: 10,
  amplitude: 0.5,
};
const noise = { type: "noise" as const, color: "pink" as const, amplitude: 0.3 };

function route(mode: ChannelRouteV1["mode"], pan = 0): ChannelRouteV1 {
  return { version: CHANNEL_ROUTE_VERSION, mode, pan };
}

describe("channel route contract", () => {
  it("keeps stereo identity diagonal while applying attenuation-only balance", () => {
    expect(channelRouteMatrix(route("stereo-identity"))).toEqual([
      [1, 0],
      [0, 1],
    ]);
    const right = channelRouteMatrix(route("stereo-identity", 0.5));
    expect(right[0][1]).toBe(0);
    expect(right[1][0]).toBe(0);
    expect(right[0][0]).toBeGreaterThan(0);
    expect(right[1][1]).toBeGreaterThan(right[0][0]);
    expect(right.flat().every((gain) => gain <= 1)).toBe(true);
    expect(routeStereoFrame(right, 0.25, -0.5)).toEqual([
      0.25 * right[0][0],
      -0.5,
    ]);
  });

  it("permits an explicit mono dual route only for mono-safe bodies", () => {
    expect(() => validateChannelRoute(route("mono-dual"), [noise])).not.toThrow();
    expect(channelRouteMatrix(route("mono-dual"))).toEqual([
      [0.5, 0.5],
      [0.5, 0.5],
    ]);
    expect(() => validateChannelRoute(route("mono-dual"), [binaural])).toThrow(
      /forbidden/,
    );
  });

  it("rejects unknown versions, non-finite pan, and channel-silencing extremes", () => {
    expect(() =>
      validateChannelRoute(
        { version: "future" as typeof CHANNEL_ROUTE_VERSION, mode: "stereo-identity", pan: 0 },
        [noise],
      ),
    ).toThrow(/version/);
    expect(() => validateChannelRoute(route("stereo-identity", Number.NaN), [noise])).toThrow(
      /pan/,
    );
    expect(() => validateChannelRoute(route("stereo-identity", 1), [noise])).toThrow(/pan/);
  });

  it("emits an immutable-value receipt with epoch, frame and exact matrix", () => {
    const authored = route("stereo-identity", -0.25);
    const receipt = channelRouteReceipt(authored, 7, 48_000);
    authored.pan = 0.5;
    expect(receipt).toMatchObject({
      version: "fluctara.channel-route-receipt.v1",
      transportEpoch: 7,
      appliedAtFrame: 48_000,
      preservesChannelIdentity: true,
      inputChannels: 2,
      outputChannels: 2,
      route: { pan: -0.25 },
    });
    expect(receipt.waveformProbe.input).toEqual([0.25, -0.5]);
    expect(receipt.waveformProbe.output[0]).toBe(0.25);
    expect(receipt.waveformProbe.output[1]).toBeGreaterThan(-0.5);
  });
});

describe("discrete multichannel route contract", () => {
  it("enumerates stereo pairs and builds default 4-8 channel routes only when >= 4 channels exist", () => {
    expect(availableStereoChannelPairs(1)).toEqual([]);
    expect(availableStereoChannelPairs(Number.NaN)).toEqual([]);
    expect(availableStereoChannelPairs(2)).toEqual([[0, 1]]);
    expect(availableStereoChannelPairs(6)).toEqual([[0, 1], [2, 3], [4, 5]]);
    expect(defaultDiscreteMultichannelRoute(2)).toBeNull();
    expect(defaultDiscreteMultichannelRoute(Number.NaN)).toBeNull();
    expect(defaultDiscreteMultichannelRoute(6)).toEqual({
      version: MULTICHANNEL_ROUTE_VERSION,
      totalChannels: 6,
      headphoneChannels: [0, 1],
      tactileChannels: [2, 3],
      pan: 0,
    });
    expect(defaultDiscreteMultichannelRoute(16)?.totalChannels).toBe(8);
  });

  it("refuses stereo sinks, bad versions, out-of-bounds indices, duplicate ears, overlapping pairs, and bad pan", () => {
    const valid: DiscreteMultichannelRouteV1 = {
      version: MULTICHANNEL_ROUTE_VERSION,
      totalChannels: 6,
      headphoneChannels: [0, 1],
      tactileChannels: [4, 5],
      pan: 0,
    };
    expect(() => validateDiscreteMultichannelRoute(valid, 6)).not.toThrow();
    expect(() =>
      validateDiscreteMultichannelRoute({ ...valid, version: "bad" as typeof MULTICHANNEL_ROUTE_VERSION }, 6),
    ).toThrow(/version/);
    expect(() => validateDiscreteMultichannelRoute(valid, 2)).toThrow(/at least 4/);
    expect(() => validateDiscreteMultichannelRoute({ ...valid, totalChannels: 8 }, 6)).toThrow(/totalChannels/);
    expect(() => validateDiscreteMultichannelRoute({ ...valid, totalChannels: 2 }, 6)).toThrow(/totalChannels/);
    expect(() => validateDiscreteMultichannelRoute({ ...valid, headphoneChannels: [-1, 1] }, 6)).toThrow(/indices/);
    expect(() => validateDiscreteMultichannelRoute({ ...valid, tactileChannels: [4, 6] }, 6)).toThrow(/indices/);
    expect(() => validateDiscreteMultichannelRoute({ ...valid, headphoneChannels: [0, 0] }, 6)).toThrow(/headphone/);
    expect(() => validateDiscreteMultichannelRoute({ ...valid, tactileChannels: [4, 4] }, 6)).toThrow(/tactile/);
    expect(() => validateDiscreteMultichannelRoute({ ...valid, tactileChannels: [1, 3] }, 6)).toThrow(/overlap/);
    expect(() => validateDiscreteMultichannelRoute({ ...valid, pan: 1.0 }, 6)).toThrow(/pan/);
  });

  it("emits a discrete receipt proving exact channel placement and zero tactile bleed into headphones", () => {
    const receipt = discreteMultichannelRouteReceipt(
      {
        version: MULTICHANNEL_ROUTE_VERSION,
        totalChannels: 6,
        headphoneChannels: [0, 1],
        tactileChannels: [4, 5],
        pan: 0,
      },
      6,
      3,
      96_000,
    );
    expect(receipt.version).toBe(MULTICHANNEL_ROUTE_RECEIPT_VERSION);
    expect(receipt.channelCountMode).toBe("explicit");
    expect(receipt.channelInterpretation).toBe("discrete");
    expect(receipt.headphoneBleedFromTactile).toBe(0);
    expect(receipt.waveformProbe.output).toEqual([0.25, -0.5, 0, 0, 0.125, -0.125]);
  });

  it("marks discreteMultichannelRouteReceipt as predicted_route_matrix with exact diagonal balance gains", () => {
    const receipt = discreteMultichannelRouteReceipt(
      {
        version: MULTICHANNEL_ROUTE_VERSION,
        totalChannels: 4,
        headphoneChannels: [0, 1],
        tactileChannels: [2, 3],
        pan: 0.6,
      },
      6,
      7,
      512,
    );
    expect(receipt.evidenceBasis).toBe("predicted_route_matrix");
    expect(receipt.headphoneBalanceGains[0]).toBeCloseTo(Math.cos((0.6 * Math.PI) / 2), 10);
    expect(receipt.headphoneBalanceGains[1]).toBe(1);
    expect(receipt.waveformProbe.output[0]).toBeCloseTo(0.25 * Math.cos((0.6 * Math.PI) / 2), 10);
    expect(receipt.waveformProbe.output[1]).toBe(-0.5);
  });
});
