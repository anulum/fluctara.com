// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Public native player setup, seek and bounded graph read cost
import { createSessionPlayer } from "../src/lib/session-player";
import { compileStudioTimeline, parseStudioTimeline } from "../src/lib/studio-timeline";
import fixture from "./fixtures/studio-timeline.json";

/** The driver selects exact historical owner source, whose graph API did not yet exist. */
declare const ROUTING_COST_BASELINE: boolean;

/** One native workload with raw monotonic millisecond timings and actual connection counts. */
interface RoutingCost {
  rate: number; scenes: number; startMs: number[]; seekMs: number[]; readBatchMs: number[];
  readsPerBatch: number; nodesAfterSeek: number | null; edgesAfterSeek: number | null; pagesAfterSeek: number | null;
}
/** Expose only this owned local benchmark's result to its driver. */
declare global { interface Window { routingBenchmark: { complete: boolean; error: string | null; rows: RoutingCost[] } } }
window.routingBenchmark = { complete: false, error: null, rows: [] };

/** Use the ordinary native factories and transport commands; physical output stays silent. */
async function run(): Promise<void> {
  for (const rate of [44100, 48000] as const) for (const count of [1, 64]) {
    const base = parseStudioTimeline(fixture);
    const content = parseStudioTimeline({ ...base, sample_rate_hz: rate, markers: [],
      scenes: Array.from({ length: count }, (_, index) => ({ ...base.scenes[0], id: `cost-${index}`,
        duration_frames: count === 1 ? rate * 10 : rate / 50, transition_frames: rate / 50,
        volume: [{ frame: 0, value: 1, rule: "step" }] })) });
    const compiled = compileStudioTimeline(content);
    const row: RoutingCost = { rate, scenes: count, startMs: [], seekMs: [], readBatchMs: [], readsPerBatch: ROUTING_COST_BASELINE ? 0 : 100,
      nodesAfterSeek: null, edgesAfterSeek: null, pagesAfterSeek: null };
    for (let repeat = 0; repeat < 25; repeat++) {
      const context = new AudioContext({ sampleRate: rate }), silent = context.createGain();
      silent.gain.value = 0; silent.connect(context.destination);
      const player = createSessionPlayer(compiled.plan, { contextFactory: () => context, outputNode: silent, sceneVolume: compiled.sceneVolume });
      try {
        const begin = performance.now(); await player.start(); const started = performance.now();
        await player.pause();
        const seekAt = performance.now();
        const receipt = await player.seek(count === 1 ? 5000 : 640);
        const sought = performance.now();
        if (!receipt || receipt.transportEpoch !== 2) throw new Error("The real paused seek did not replace its transport.");
        const graph = ROUTING_COST_BASELINE ? null : player.getSignalGraph();
        if (!ROUTING_COST_BASELINE && (!graph || graph.sampleRateHz !== rate || graph.transportEpoch !== 2)) throw new Error("The native graph does not belong to the sought transport.");
        row.nodesAfterSeek = graph?.totalNodes ?? null; row.edgesAfterSeek = graph?.totalEdges ?? null; row.pagesAfterSeek = graph?.pageCount ?? null;
        const reading = performance.now();
        for (let read = 0; graph && read < row.readsPerBatch; read++) {
          const page = player.getSignalGraph(read % graph.pageCount);
          if (!page || page.nodes.length > 256 || page.edges.length > 512) throw new Error("A read escaped the native graph bounds.");
        }
        if (repeat >= 5) {
          row.startMs.push(started - begin); row.seekMs.push(sought - seekAt);
          if (graph) row.readBatchMs.push(performance.now() - reading);
        }
      } finally { player.dispose(); silent.disconnect(); if (context.state !== "closed") await context.close(); }
    }
    window.routingBenchmark.rows.push(row);
  }
}

const button = document.querySelector("button");
if (!button) throw new Error("The explicit benchmark start control is absent.");
button.addEventListener("click", () => {
  button.disabled = true;
  void run().then(() => { window.routingBenchmark.complete = true; })
    .catch(error => { window.routingBenchmark.error = error instanceof Error ? error.message : "Native routing benchmark failed."; window.routingBenchmark.complete = true; });
}, { once: true });
