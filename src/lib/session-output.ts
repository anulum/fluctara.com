// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Stereo output routing and AudioParam continuity

import { channelRouteMatrix, type ChannelRouteV1 } from "./channel-route";

/** Explicit two-channel graph; matrix rows are outputs and columns are inputs. */
export interface RouteGraph {
  splitter: ChannelSplitterNode;
  merger: ChannelMergerNode;
  /** left→left, right→left, left→right, right→right */
  crosspoints: readonly [GainNode, GainNode, GainNode, GainNode];
}

/** Preserve the current gain before replacing its future automation. */
export function holdAudioParam(param: AudioParam, time: number): void {
  if (typeof param.cancelAndHoldAtTime === "function") {
    param.cancelAndHoldAtTime(time);
    param.setValueAtTime(param.value, time);
    return;
  }
  param.cancelScheduledValues(time);
  param.setValueAtTime(param.value, time);
}

/** Disconnect every node owned by one route graph. */
export function cleanupRouteGraph(graph: RouteGraph | null): void {
  if (!graph) return;
  graph.splitter.disconnect();
  for (const gain of graph.crosspoints) gain.disconnect();
  graph.merger.disconnect();
}

/** Build the four explicit stereo crosspoints without implicit downmixing. */
export function createRouteGraph(ctx: BaseAudioContext): RouteGraph {
  const splitter = ctx.createChannelSplitter(2);
  const merger = ctx.createChannelMerger(2);
  const crosspoints = [
    ctx.createGain(),
    ctx.createGain(),
    ctx.createGain(),
    ctx.createGain(),
  ] as const;
  splitter.connect(crosspoints[0], 0, 0);
  splitter.connect(crosspoints[1], 1, 0);
  splitter.connect(crosspoints[2], 0, 0);
  splitter.connect(crosspoints[3], 1, 0);
  crosspoints[0].connect(merger, 0, 0);
  crosspoints[1].connect(merger, 0, 0);
  crosspoints[2].connect(merger, 0, 1);
  crosspoints[3].connect(merger, 0, 1);
  return { splitter, merger, crosspoints };
}

/** Apply the channel matrix immediately or with an attenuation ramp in seconds. */
export function applyRouteGraph(
  graph: RouteGraph,
  route: ChannelRouteV1,
  time: number,
  rampS: number,
): void {
  const matrix = channelRouteMatrix(route);
  const values = [matrix[0][0], matrix[0][1], matrix[1][0], matrix[1][1]];
  graph.crosspoints.forEach((node, index) => {
    if (rampS > 0) {
      holdAudioParam(node.gain, time);
      node.gain.linearRampToValueAtTime(values[index], time + rampS);
    } else {
      node.gain.setValueAtTime(values[index], time);
    }
  });
}
