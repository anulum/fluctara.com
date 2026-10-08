// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Stereo output routing and AudioParam continuity

import { channelRouteMatrix, type ChannelRouteV1 } from "./channel-route";
import { connectSignalNodes, describeSignalNode, disconnectSignalNode } from "./signal-graph";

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
  disconnectSignalNode(graph.splitter);
  for (const gain of graph.crosspoints) disconnectSignalNode(gain);
  disconnectSignalNode(graph.merger);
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
  describeSignalNode(ctx, splitter, { role: "route-splitter", source: null, declaredOutputChannels: 1, configuration: {} });
  describeSignalNode(ctx, merger, { role: "route-merger", source: null, declaredOutputChannels: 2, configuration: {} });
  crosspoints.forEach((node, index) => describeSignalNode(ctx, node, { role: "route-crosspoint", source: null,
    declaredOutputChannels: null, configuration: { inputChannel: index % 2, outputChannel: Math.floor(index / 2) } }));
  connectSignalNodes(ctx, splitter, crosspoints[0], 0, 0);
  connectSignalNodes(ctx, splitter, crosspoints[1], 1, 0);
  connectSignalNodes(ctx, splitter, crosspoints[2], 0, 0);
  connectSignalNodes(ctx, splitter, crosspoints[3], 1, 0);
  connectSignalNodes(ctx, crosspoints[0], merger, 0, 0);
  connectSignalNodes(ctx, crosspoints[1], merger, 0, 0);
  connectSignalNodes(ctx, crosspoints[2], merger, 0, 1);
  connectSignalNodes(ctx, crosspoints[3], merger, 0, 1);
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
