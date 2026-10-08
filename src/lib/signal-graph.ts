// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Receipts for owned native audio connections
import type { ChannelRouteMatrix, ChannelRouteV1 } from "./channel-route";

/** Primitive configuration actually supplied by the owning native factory. */
export type SignalScalar = string | number | boolean;

/** One native owner's description, independent of an inspector's layout. */
export interface SignalNodeDescription {
  /** Responsibility assigned where this native node is created or connected. */
  readonly role: string;
  /** Worklet URL, or null for browser-provided nodes. */
  readonly source: string | null;
  /** Output channels explicitly supplied to native creation, otherwise unavailable. */
  readonly declaredOutputChannels: number | null;
  /** Exact factory/arming inputs; these are configuration, not PCM measurements. */
  readonly configuration: Readonly<Record<string, SignalScalar>>;
}

/** A scalar snapshot of a connected native node; no mutable AudioNode escapes. */
export interface SignalNodeSnapshot extends SignalNodeDescription {
  /** Stable identity within the exact context, retained across route edits. */
  readonly id: string;
  /** Actual native constructor name. */
  readonly nativeType: string;
  /** Actual native input/output port counts. */
  readonly inputs: number;
  /** Actual native output-port count, distinct from declared output channels. */
  readonly outputs: number;
  /** Native input-channel configuration, not a delivered channel measurement. */
  readonly configuredChannelCount: number;
  /** Native mixing rule governing that input-channel configuration. */
  readonly channelCountMode: ChannelCountMode;
  /** Actual channel interpretation used by this node. */
  readonly channelInterpretation: ChannelInterpretation;
  /** Current native gain AudioParam value, unavailable for other node kinds. */
  readonly gain: number | null;
  /** Connected upstream/downstream of the player's current master; other paths are retiring. */
  readonly activePath: boolean;
}

/** One successful native connection, including its exact zero-based ports. */
export interface SignalEdgeSnapshot {
  /** Stable context-local identity derived from endpoints and port numbers. */
  readonly id: string;
  /** Context-local ID of the connected source node. */
  readonly source: string;
  /** Context-local ID of the connected destination node. */
  readonly target: string;
  /** Zero-based native output port used by the successful connect call. */
  readonly output: number;
  /** Zero-based native input port used by the successful connect call. */
  readonly input: number;
}

/** State supplied by the live player's current routing authority. */
export interface SignalTransportSnapshot {
  /** Current transport generation identifying the graph rebuilt by start or seek. */
  readonly transportEpoch: number;
  /** Route requested through the existing validated player command. */
  readonly requestedRoute: ChannelRouteV1;
  /** Read directly from the current graph's four native crosspoint gains. */
  readonly configuredMatrix: ChannelRouteMatrix;
  /** Clamped master volume requested through the existing public player command. */
  readonly requestedVolume: number;
  /** True for running audio and false while the current transport is paused. */
  readonly playing: boolean;
}

/** Bounded page of actual owned connections, including still-connected retiring paths. */
export interface SignalGraphSnapshot extends SignalTransportSnapshot {
  /** Version of this scalar observation format. */
  readonly schema: "fluctara.signal-graph.v1";
  /** Identity of the exact native context that owns the ledger and current master. */
  readonly contextId: string;
  /** Sample rate reported by that native context, in hertz. */
  readonly sampleRateHz: number;
  /** Rounded currentTime multiplied by the native sample rate. */
  readonly contextFrame: number;
  /** Native running, suspended or closed state observed during this read. */
  readonly contextState: AudioContextState;
  /** Connected native-node snapshots included in this bounded page. */
  readonly nodes: readonly SignalNodeSnapshot[];
  /** Successful connection receipts whose two endpoints occur on this page, capped at 512. */
  readonly edges: readonly SignalEdgeSnapshot[];
  /** Zero-based page actually returned after clamping to the available page range. */
  readonly page: number;
  /** Number of available node pages, with a minimum of one for an empty ledger. */
  readonly pageCount: number;
  /** Number of distinct nodes participating in all currently retained connection receipts. */
  readonly totalNodes: number;
  /** Number of all currently retained connection receipts before page filtering and capping. */
  readonly totalEdges: number;
  /** Cross-page and capped relations are explicitly omitted, never invented. */
  readonly omittedEdges: number;
  /** Hard display-page caps; totals and omitted relations remain separately reported. */
  readonly limits: {
    /** Maximum native-node snapshots returned on one page. */
    readonly nodes: 256;
    /** Maximum connection receipts returned on one page. */
    readonly edges: 512;
  };
  /** Receipts originate in the native owners' successful connection and cleanup calls. */
  readonly provenance: "owned-native-connect-disconnect";
  /** Native configuration readback does not claim a delivered PCM or acoustic measurement. */
  readonly measurement: "configuration-not-delivered-pcm";
}

interface NativeEdge extends SignalEdgeSnapshot { from: AudioNode; to: AudioNode }
interface NativeNode extends SignalNodeDescription { id: string }
interface Ledger {
  contextId: string;
  nextId: number;
  nodes: WeakMap<AudioNode, NativeNode>;
  edges: Map<string, NativeEdge>;
}

const ledgers = new WeakMap<BaseAudioContext, Ledger>();
const owners = new WeakMap<AudioNode, Ledger>();
let contextSequence = 0;

/** Resolve custody without retaining closed contexts or disconnected native nodes. */
function ledger(context: BaseAudioContext): Ledger {
  let value = ledgers.get(context);
  if (!value) {
    value = { contextId: `audio-context-${++contextSequence}`, nextId: 0, nodes: new WeakMap(), edges: new Map() };
    ledgers.set(context, value);
  }
  return value;
}

/** Bind a stable ID before a successful connection can refer to this native node. */
function nativeNode(value: Ledger, node: AudioNode): NativeNode {
  let description = value.nodes.get(node);
  if (!description) {
    description = { id: `node-${++value.nextId}`, role: "native-node", source: null, declaredOutputChannels: null, configuration: {} };
    value.nodes.set(node, description);
    owners.set(node, value);
  }
  return description;
}

/** Describe actual creation/arming inputs without changing native audio state. */
export function describeSignalNode(context: BaseAudioContext, node: AudioNode, description: SignalNodeDescription): void {
  const value = ledger(context), previous = nativeNode(value, node);
  value.nodes.set(node, { ...description, id: previous.id, configuration: { ...previous.configuration, ...description.configuration } });
}

/** Run the ordinary native connect first, recording only a successfully connected edge. */
export function connectSignalNodes(context: BaseAudioContext, source: AudioNode, target: AudioNode, output = 0, input = 0): AudioNode {
  const destination = source.connect(target, output, input);
  const value = ledger(context), from = nativeNode(value, source), to = nativeNode(value, target);
  const id = `${from.id}:${output}->${to.id}:${input}`;
  value.edges.set(id, { id, source: from.id, target: to.id, output, input, from: source, to: target });
  return destination;
}

/** Disconnect this owner's outgoing native edges and retire their receipts after success. */
export function disconnectSignalNode(node: AudioNode, target?: AudioNode): void {
  if (target) node.disconnect(target);
  else node.disconnect();
  const value = owners.get(node);
  if (value) for (const [id, edge] of value.edges) if (edge.from === node && (!target || edge.to === target)) value.edges.delete(id);
}

/** Read one connected node's native configuration and current gain without touching audio. */
function snapshotNode(value: Ledger, node: AudioNode, active: ReadonlySet<AudioNode>): SignalNodeSnapshot {
  const description = nativeNode(value, node);
  const gain = "gain" in node ? (node as GainNode).gain.value : null;
  return { ...description, configuration: { ...description.configuration }, nativeType: node.constructor.name,
    inputs: node.numberOfInputs, outputs: node.numberOfOutputs, configuredChannelCount: node.channelCount,
    channelCountMode: node.channelCountMode, channelInterpretation: node.channelInterpretation, gain, activePath: active.has(node) };
}

/** Traverse one direction from the real current bus, never back through a shared output sink. */
function connectedPath(master: AudioNode, edges: readonly NativeEdge[], upstream: boolean): Set<AudioNode> {
  const adjacent = new Map<AudioNode, AudioNode[]>();
  for (const edge of edges) {
    const from = upstream ? edge.to : edge.from, to = upstream ? edge.from : edge.to;
    const previous = adjacent.get(from);
    if (previous) previous.push(to);
    else adjacent.set(from, [to]);
  }
  const visited = new Set<AudioNode>(), pending = [master];
  while (pending.length) {
    const node = pending.pop()!;
    if (visited.has(node)) continue;
    visited.add(node);
    pending.push(...adjacent.get(node) ?? []);
  }
  return visited;
}

/** Read a deterministic bounded page; foreign, uninstrumented connections are outside this custody. */
export function readSignalGraph(context: BaseAudioContext, transport: SignalTransportSnapshot, master: AudioNode, page = 0): SignalGraphSnapshot {
  if (!Number.isSafeInteger(page) || page < 0) throw new RangeError("Signal graph page must be a nonnegative whole number.");
  if (master.context !== context) throw new RangeError("Signal graph bus must belong to its audio context.");
  const value = ledger(context), allEdges = [...value.edges.values()];
  const active = new Set([...connectedPath(master, allEdges, true), ...connectedPath(master, allEdges, false)]);
  const connected = [...new Set(allEdges.flatMap(edge => [edge.from, edge.to]))];
  if (connected.some(node => node.context !== context)) throw new RangeError("Signal graph contains a connection outside its audio context.");
  connected.sort((left, right) => Number(nativeNode(value, left).id.slice(5)) - Number(nativeNode(value, right).id.slice(5)));
  const pageCount = Math.max(1, Math.ceil(connected.length / 256));
  const currentPage = Math.min(page, pageCount - 1);
  const nodes = connected.slice(currentPage * 256, (currentPage + 1) * 256).map(node => snapshotNode(value, node, active));
  const ids = new Set(nodes.map(node => node.id));
  const edges = allEdges.filter(edge => ids.has(edge.source) && ids.has(edge.target)).slice(0, 512)
    .map(({ id, source, target, output, input }) => ({ id, source, target, output, input }));
  return { ...transport, requestedRoute: { ...transport.requestedRoute },
    configuredMatrix: [[...transport.configuredMatrix[0]], [...transport.configuredMatrix[1]]],
    schema: "fluctara.signal-graph.v1", contextId: value.contextId,
    sampleRateHz: context.sampleRate, contextFrame: Math.round(context.currentTime * context.sampleRate),
    contextState: context.state, nodes, edges, page: currentPage, pageCount,
    totalNodes: connected.length, totalEdges: allEdges.length, omittedEdges: allEdges.length - edges.length,
    limits: { nodes: 256, edges: 512 }, provenance: "owned-native-connect-disconnect", measurement: "configuration-not-delivered-pcm" };
}
