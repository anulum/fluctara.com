// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Actual native connection map and accessible relation table
import { useState } from "react";
import type { SignalGraphSnapshot } from "@/lib/signal-graph";

const roles = ["generator", "automation-gain", "scene-envelope", "mix-master", "route-splitter", "route-crosspoint", "route-merger", "post-route-analysis", "output"];

/** Lay out receipt-bound native nodes; layout never creates or edits a signal relationship. */
export function SignalMap({ graph, onPage }: { graph: SignalGraphSnapshot; onPage: (page: number) => void }) {
  const [query, setQuery] = useState("");
  const [tablePage, setTablePage] = useState(0);
  const [selection, setSelection] = useState<{ context: string; kind: "node" | "edge"; id: string } | null>(null);
  const search = query.trim().toLocaleLowerCase();
  const visible = graph.nodes.filter(node => !search || [node.id, node.role, node.nativeType, node.source ?? ""].some(value => value.toLocaleLowerCase().includes(search)));
  const ids = new Set(visible.map(node => node.id));
  const edges = graph.edges.filter(edge => ids.has(edge.source) && ids.has(edge.target));
  const count = Math.max(1, Math.ceil(edges.length / 25)), current = Math.min(tablePage, count - 1);
  const selectedNode = selection?.context === graph.contextId && selection.kind === "node" ? graph.nodes.find(node => node.id === selection.id) : undefined;
  const selectedEdge = selection?.context === graph.contextId && selection.kind === "edge" ? graph.edges.find(edge => edge.id === selection.id) : undefined;
  const columns = new Map<number, number>();
  const points = new Map(visible.map(node => {
    const role = roles.indexOf(node.role), column = role < 0 ? roles.length : role;
    const row = columns.get(column) ?? 0;
    columns.set(column, row + 1);
    return [node.id, { x: column * 190 + 10, y: row * 75 + 10 }];
  }));
  const height = Math.max(90, ...[...columns.values()].map(rows => rows * 75 + 10));
  return <section aria-label="Signal map" className="min-w-0 space-y-3">
    <p>Context {graph.contextId} · epoch {graph.transportEpoch} · {graph.sampleRateHz} Hz · audio frame {graph.contextFrame} · {graph.contextState}.</p>
    <p>Successful connections from the native owners are shown, including paths still retiring after a seek. External connections beyond an injected output sink are outside this custody. Gain readings and declared channels are configuration, not delivered PCM.</p>
    <p>Requested route: {graph.requestedRoute.mode} · pan {graph.requestedRoute.pan}. Current native crosspoint matrix: <code>{JSON.stringify(graph.configuredMatrix)}</code>.</p>
    <label className="block">Search native nodes<input className="block min-h-11 w-full rounded border border-border bg-surface p-2" value={query} onChange={event => { setQuery(event.target.value); setTablePage(0); setSelection(null); }}/></label>
    <div className="max-h-96 max-w-full overflow-auto rounded border border-border">
      <svg role="img" aria-label="Native signal connections; the tables provide the text alternative" width="1900" height={height} className="text-foreground">
        {edges.map(edge => {
          const from = points.get(edge.source)!, to = points.get(edge.target)!;
          return <path key={edge.id} data-signal-edge={edge.id} d={`M ${from.x + 175} ${from.y + 25} L ${to.x} ${to.y + 25}`} stroke="currentColor" fill="none" opacity="0.45"/>;
        })}
        {visible.map(node => {
          const point = points.get(node.id)!;
          return <g key={node.id} data-signal-node={node.id} transform={`translate(${point.x},${point.y})`}>
            <rect width="175" height="58" rx="5" fill="var(--color-surface)" stroke="currentColor" strokeDasharray={node.activePath ? undefined : "4 3"}/>
            <text x="6" y="18" fill="currentColor" fontSize="12">{node.id} · {node.role}</text>
            <text x="6" y="35" fill="currentColor" fontSize="11">{node.inputs} input / {node.outputs} output ports</text>
            <text x="6" y="50" fill="currentColor" fontSize="11">{node.activePath ? "Current graph" : "Retiring connection"}</text>
          </g>;
        })}
      </svg>
    </div>
    <div className="max-w-full overflow-x-auto">
      <table className="w-full text-left text-sm" aria-label="Native signal nodes">
        <thead><tr><th scope="col" className="p-2">Node / responsibility</th><th scope="col" className="p-2">Native ports / channels</th><th scope="col" className="p-2">Gain / path</th></tr></thead>
        <tbody>{visible.map(node => <tr key={node.id} className="border-t border-border">
          <th scope="row" className="p-2"><button type="button" className="min-h-11 text-left underline" onClick={() => setSelection({ context: graph.contextId, kind: "node", id: node.id })}>{node.id} · {node.role}</button><p>{node.nativeType}</p></th>
          <td className="p-2">{node.inputs} in / {node.outputs} out ports<br/>Configured input count {node.configuredChannelCount} ({node.channelCountMode}, {node.channelInterpretation})<br/>Declared channels per output: {node.declaredOutputChannels ?? "Unavailable"}</td>
          <td className="p-2">Native gain: {node.gain ?? "Not a gain node"}<br/>{node.activePath ? "Current graph" : "Retiring connection"}</td>
        </tr>)}</tbody>
      </table>
      {visible.length === 0 && <p>No matching native nodes.</p>}
    </div>
    <div className="max-w-full overflow-x-auto">
      <table className="w-full text-left text-sm" aria-label="Native signal relations">
        <thead><tr><th scope="col" className="p-2">Connection</th><th scope="col" className="p-2">Native output → input</th></tr></thead>
        <tbody>{edges.slice(current * 25, (current + 1) * 25).map(edge => <tr key={edge.id} className="border-t border-border">
          <th scope="row" className="p-2"><button type="button" className="min-h-11 break-all text-left underline" onClick={() => setSelection({ context: graph.contextId, kind: "edge", id: edge.id })}>{edge.id}</button></th>
          <td className="p-2 break-all">{edge.source} output {edge.output} → {edge.target} input {edge.input}</td>
        </tr>)}</tbody>
      </table>
      {edges.length === 0 && <p>No matching native relations.</p>}
    </div>
    {count > 1 && <nav aria-label="Signal relation pages" className="flex flex-wrap items-center gap-3">
      <button type="button" className="min-h-11" disabled={current === 0} onClick={() => setTablePage(current - 1)}>Previous relations</button>
      <span>Relations page {current + 1} of {count}</span>
      <button type="button" className="min-h-11" disabled={current + 1 >= count} onClick={() => setTablePage(current + 1)}>Next relations</button>
    </nav>}
    <p>Native graph page {graph.page + 1} of {graph.pageCount}: {graph.nodes.length}/{graph.totalNodes} nodes and {graph.edges.length}/{graph.totalEdges} relations. {graph.omittedEdges} relations are outside this bounded page.</p>
    {graph.pageCount > 1 && <nav aria-label="Native graph pages" className="flex flex-wrap gap-3">
      <button type="button" className="min-h-11" disabled={graph.page === 0} onClick={() => onPage(graph.page - 1)}>Previous graph page</button>
      <button type="button" className="min-h-11" disabled={graph.page + 1 >= graph.pageCount} onClick={() => onPage(graph.page + 1)}>Next graph page</button>
    </nav>}
    <aside aria-live="polite" aria-label="Selected signal details" className="rounded border border-border p-3 break-words">
      {selectedNode ? <><p>{selectedNode.id} · {selectedNode.role} · source {selectedNode.source ?? "Browser native node"}</p><p className="break-all">Factory/arming inputs: {JSON.stringify(selectedNode.configuration)}</p></>
        : selectedEdge ? <p>{selectedEdge.source} output {selectedEdge.output} → {selectedEdge.target} input {selectedEdge.input}; native connect receipt.</p>
          : <p>Choose a native node or connection for its current details.</p>}
    </aside>
  </section>;
}
