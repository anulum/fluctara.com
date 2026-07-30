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
  validateChannelRoute,
  type ChannelRouteV1,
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
