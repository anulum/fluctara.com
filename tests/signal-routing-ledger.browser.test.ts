// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Native connection receipts and independent stereo PCM qualification
import { expect, it } from "vitest";
import { connectSignalNodes, describeSignalNode, disconnectSignalNode, readSignalGraph, type SignalTransportSnapshot } from "../src/lib/signal-graph";
import { applyRouteGraph, cleanupRouteGraph, createRouteGraph } from "../src/lib/session-output";
import { CHANNEL_ROUTE_VERSION } from "../src/lib/channel-route";

/** Ordinary identity transport inputs; these never provide the expected connection topology. */
function transport(): SignalTransportSnapshot {
  return { transportEpoch: 1, requestedRoute: { version: CHANNEL_ROUTE_VERSION, mode: "stereo-identity", pan: 0 },
    configuredMatrix: [[1, 0], [0, 1]], requestedVolume: 1, playing: true };
}

it("records successful native ports once and retires only the disconnected observation branch", () => {
  const context = new OfflineAudioContext(2, 128, 48000);
  const source = context.createChannelSplitter(2), master = context.createGain(), tap = context.createAnalyser();
  describeSignalNode(context, master, { role: "mix-master", source: null, declaredOutputChannels: 2, configuration: { factory: "gain" } });
  describeSignalNode(context, master, { role: "mix-master", source: null, declaredOutputChannels: 2, configuration: { armed: true } });
  expect(connectSignalNodes(context, source, master, 1, 0)).toBe(master);
  connectSignalNodes(context, source, master, 1, 0);
  connectSignalNodes(context, master, context.destination);
  connectSignalNodes(context, source, tap);
  const before = readSignalGraph(context, transport(), master);
  expect(before.edges).toHaveLength(3);
  expect(before.edges.filter(edge => edge.output === 1)).toHaveLength(1);
  const bus = before.nodes.find(node => node.role === "mix-master")!;
  expect(bus.configuration).toEqual({ factory: "gain", armed: true });
  expect(bus.nativeType).toBe("GainNode");
  expect(bus.gain).toBe(master.gain.value);
  expect(before.nodes.find(node => node.nativeType === "AnalyserNode")?.gain).toBeNull();
  expect(before.nodes.find(node => node.nativeType === "AnalyserNode")?.activePath).toBe(false);
  // Editing a returned DTO must never edit the native owner or its next read.
  Object.assign(bus.configuration, { factory: "changed-copy" });
  Object.assign(before.configuredMatrix[0], { 0: 0 });
  const next = readSignalGraph(context, transport(), master);
  expect(next.nodes.find(node => node.id === bus.id)?.configuration.factory).toBe("gain");
  expect(next.configuredMatrix).toEqual([[1, 0], [0, 1]]);
  disconnectSignalNode(source, tap);
  expect(readSignalGraph(context, transport(), master).edges).toHaveLength(2);
  expect(() => disconnectSignalNode(source, tap)).toThrow();
  expect(readSignalGraph(context, transport(), master).edges).toHaveLength(2);
  disconnectSignalNode(source);
  disconnectSignalNode(master);
  disconnectSignalNode(context.createGain());
  expect(readSignalGraph(context, transport(), master).totalNodes).toBe(0);
});

it("rejects impossible native connections and invalid observation scope without fabricated receipts", () => {
  const context = new OfflineAudioContext(2, 128, 44100), other = new OfflineAudioContext(2, 128, 44100);
  const master = context.createGain(), source = context.createGain();
  expect(() => connectSignalNodes(context, source, master, 3)).toThrow();
  expect(() => connectSignalNodes(context, source, other.destination)).toThrow();
  expect(readSignalGraph(context, transport(), master).edges).toHaveLength(0);
  for (const page of [-1, 0.5, Number.NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
    expect(() => readSignalGraph(context, transport(), master, page)).toThrow(RangeError);
  }
  expect(() => readSignalGraph(context, transport(), other.destination)).toThrow(/belong/);
  connectSignalNodes(other, source, master);
  expect(() => readSignalGraph(other, transport(), other.destination)).toThrow(/outside/);
  disconnectSignalNode(source);
});

it("bounds native node pages, clamps old pages and reports crossing or capped edges", () => {
  const context = new OfflineAudioContext(2, 128, 48000), master = context.createGain();
  const sources = Array.from({ length: 260 }, () => context.createGain());
  for (const source of sources) connectSignalNodes(context, source, master);
  const first = readSignalGraph(context, transport(), master), second = readSignalGraph(context, transport(), master, 1);
  expect(first.nodes).toHaveLength(256);
  expect(first.totalNodes).toBe(261);
  expect(first.pageCount).toBe(2);
  expect(second.nodes).toHaveLength(5);
  expect(new Set([...first.nodes, ...second.nodes].map(node => node.id)).size).toBe(261);
  expect(first.omittedEdges).toBe(first.totalEdges - first.edges.length);
  expect(second.edges).toHaveLength(0);
  expect(readSignalGraph(context, transport(), master, 100).page).toBe(1);
  for (const source of sources) disconnectSignalNode(source);
  const mesh = Array.from({ length: 24 }, () => context.createGain());
  for (const source of mesh) for (const target of mesh) if (source !== target) connectSignalNodes(context, source, target);
  const dense = readSignalGraph(context, transport(), mesh[0]);
  expect(dense.totalEdges).toBe(552);
  expect(dense.edges).toHaveLength(512);
  expect(dense.omittedEdges).toBe(40);
  expect(dense.nodes.every(node => node.activePath)).toBe(true);
  for (const source of mesh) disconnectSignalNode(source);
});

it("keeps a retiring bus separate when old and current buses share their output", () => {
  const context = new OfflineAudioContext(2, 128, 48000), old = context.createGain(), current = context.createGain();
  connectSignalNodes(context, old, context.destination);
  connectSignalNodes(context, current, context.destination);
  describeSignalNode(context, old, { role: "retiring-bus", source: null, declaredOutputChannels: 2, configuration: {} });
  const graph = readSignalGraph(context, transport(), current);
  expect(graph.nodes.find(node => node.role === "retiring-bus")?.activePath).toBe(false);
  expect(graph.nodes.filter(node => node.activePath)).toHaveLength(2);
  disconnectSignalNode(old);
  expect(readSignalGraph(context, transport(), current).nodes).toHaveLength(2);
  disconnectSignalNode(current);
});

it.each([44100, 48000])("preserves independent stereo PCM across observation and mono/stereo routing at %i Hz", async rate => {
  /** Render real two-channel input through the public native route owner and optional inspector branch. */
  async function render(mode: "stereo-identity" | "mono-dual", inspected: boolean) {
    const context = new OfflineAudioContext(2, 2048, rate), buffer = context.createBuffer(2, 2048, rate);
    for (let frame = 0; frame < buffer.length; frame++) {
      buffer.getChannelData(0)[frame] = Math.sin(2 * Math.PI * 220 * frame / rate) * 0.25;
      buffer.getChannelData(1)[frame] = Math.cos(2 * Math.PI * 331 * frame / rate) * 0.125;
    }
    const source = context.createBufferSource(); source.buffer = buffer;
    const route = createRouteGraph(context);
    applyRouteGraph(route, { version: CHANNEL_ROUTE_VERSION, mode, pan: 0 }, 0, 0);
    connectSignalNodes(context, source, route.splitter);
    connectSignalNodes(context, route.merger, context.destination);
    if (inspected) {
      const tap = context.createAnalyser();
      connectSignalNodes(context, route.merger, tap);
      for (let read = 0; read < 20; read++) expect(readSignalGraph(context, transport(), route.merger).edges).toHaveLength(11);
      disconnectSignalNode(route.merger, tap);
      expect(readSignalGraph(context, transport(), route.merger).edges).toHaveLength(10);
    }
    source.start();
    const rendered = await context.startRendering();
    for (let frame = 0; frame < buffer.length; frame++) {
      const left = buffer.getChannelData(0)[frame], right = buffer.getChannelData(1)[frame];
      expect(rendered.getChannelData(0)[frame]).toBeCloseTo(mode === "mono-dual" ? (left + right) / 2 : left, 7);
      expect(rendered.getChannelData(1)[frame]).toBeCloseTo(mode === "mono-dual" ? (left + right) / 2 : right, 7);
    }
    disconnectSignalNode(source); cleanupRouteGraph(route); cleanupRouteGraph(null);
    expect(readSignalGraph(context, transport(), route.merger).edges).toHaveLength(0);
    return rendered;
  }
  for (const mode of ["stereo-identity", "mono-dual"] as const) {
    const plain = await render(mode, false), observed = await render(mode, true);
    expect(observed.getChannelData(0)).toEqual(plain.getChannelData(0));
    expect(observed.getChannelData(1)).toEqual(plain.getChannelData(1));
  }
});
