// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Native signal paths and playback provenance
import type { SignalGraphSnapshot, SignalNodeSnapshot } from "../signal-graph";
import type { OutputLatency } from "../session-player";
import type { StudioProjectRevision } from "../studio-projects";
import type { StudioTimelineContent } from "../studio-timeline";

/** One read of the exact player and immutable revision owned by the Studio transport. */
export interface PlaybackSignalSnapshot {
  /** One bounded page read from the current transport's native connection ledger. */
  readonly graph: SignalGraphSnapshot;
  /** The saved revision frozen when this transport was started. */
  readonly revision: StudioProjectRevision<StudioTimelineContent>;
  /** Browser latency estimates in seconds, with unavailable values retained as null. */
  readonly latency: OutputLatency;
  /** The existing local listening owner returned a lease; its online/offline provenance is unavailable. */
  readonly admission: "local-listening-lease";
}

/** Read-only transport callback; it cannot start, seek, edit or reroute audio. */
export type ReadPlaybackSignal = (page: number) => PlaybackSignalSnapshot | null;

/** A source path found by walking actual incoming connection receipts. */
export interface SignalVoice {
  /** The connected scene envelope carrying its armed start and stop frames. */
  readonly envelope: SignalNodeSnapshot;
  /** An observed upstream volume-automation gain, or null when absent from this page. */
  readonly automation: SignalNodeSnapshot | null;
  /** An observed upstream native generator, or null when absent from this page. */
  readonly generator: SignalNodeSnapshot | null;
  /** Scheduling relative to the real native clock, not a physical-output claim. */
  readonly state: "current" | "scheduled" | "retiring" | "timing-unavailable";
}

/** Follow bounded incoming native edges; cycles and page-boundary omissions never recurse. */
function parents(graph: SignalGraphSnapshot, target: string): SignalNodeSnapshot[] {
  const ids = new Set<string>(), pending = [target];
  while (pending.length) {
    const id = pending.pop()!;
    if (ids.has(id)) continue;
    ids.add(id);
    for (const edge of graph.edges) if (edge.target === id) pending.push(edge.source);
  }
  return graph.nodes.filter(node => ids.has(node.id) && node.id !== target);
}

/** Resolve a selected scene only from its connected envelope and the actual source upstream of it. */
export function signalVoices(graph: SignalGraphSnapshot, sceneId: string): SignalVoice[] {
  return graph.nodes.filter(node => node.role === "scene-envelope" && node.activePath && node.configuration.sceneId === sceneId)
    .map(envelope => {
      const upstream = parents(graph, envelope.id);
      const start = envelope.configuration.startFrame, stop = envelope.configuration.stopFrame;
      const state = typeof start !== "number" || typeof stop !== "number" ? "timing-unavailable"
        : graph.contextFrame < start ? "scheduled" : graph.contextFrame >= stop ? "retiring" : "current";
      return { envelope, automation: upstream.find(node => node.role === "automation-gain") ?? null,
        generator: upstream.find(node => node.role === "generator") ?? null, state } satisfies SignalVoice;
    }).sort((left, right) => Number(right.state === "current") - Number(left.state === "current"));
}
