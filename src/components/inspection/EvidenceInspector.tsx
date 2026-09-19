// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Accessible typed evidence inspector
"use client";

import { useMemo, useState } from "react";
import { API_BASE } from "@/lib/config";
import type { EvidenceInspection, InspectionEdge, InspectionNode, InspectionStatus } from "@/lib/inspection/evidence";

const PAGE_SIZE = 25;

function includes(value: string, query: string): boolean {
  return value.toLocaleLowerCase().includes(query);
}

/** A bounded table view, not an inferred causal network or editing surface. */
export function EvidenceInspector({ inspection }: { inspection: EvidenceInspection }) {
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<InspectionStatus | "all">("all");
  const [page, setPage] = useState(0);
  const [selectedNode, setSelectedNode] = useState<InspectionNode | null>(null);
  const [selectedEdge, setSelectedEdge] = useState<InspectionEdge | null>(null);
  const search = query.trim().toLocaleLowerCase();
  const nodes = useMemo(() => inspection.nodes.filter((node) =>
    (status === "all" || node.status === status) &&
    (!search || [node.node_id, node.kind, node.version, node.source_ref].some((value) => includes(value, search))),
  ), [inspection.nodes, search, status]);
  const visibleIds = useMemo(() => new Set(nodes.map((node) => node.node_id)), [nodes]);
  const edges = useMemo(() => inspection.edges.filter((edge) =>
    visibleIds.has(edge.source_node_id) || visibleIds.has(edge.target_node_id) ||
    (search !== "" && includes(edge.relation_type, search) && status === "all"),
  ), [inspection.edges, visibleIds, search, status]);
  const pageCount = Math.max(1, Math.ceil(edges.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount - 1);
  const pageEdges = edges.slice(currentPage * PAGE_SIZE, (currentPage + 1) * PAGE_SIZE);

  return (
    <section aria-label="Evidence relation inspector" className="space-y-6">
      <p className="text-sm text-muted">
        Graph {inspection.graph_id}, revision {inspection.revision}. Exact revision digest: <code className="break-all">{inspection.revision_digest}</code>.
        Relationships are recorded references, not causal or clinical conclusions.
      </p>
      <div className="flex flex-wrap gap-3">
        <label className="flex flex-col gap-1 text-sm">
          Search nodes or relation types
          <input value={query} onChange={(event) => { setQuery(event.target.value); setPage(0); setSelectedNode(null); setSelectedEdge(null); }}
            className="min-h-11 rounded-lg border border-border bg-surface px-3 focus-visible:outline-2 focus-visible:outline-accent" />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          Node status
          <select value={status} onChange={(event) => { setStatus(event.target.value as InspectionStatus | "all"); setPage(0); setSelectedNode(null); setSelectedEdge(null); }}
            className="min-h-11 rounded-lg border border-border bg-surface px-3 focus-visible:outline-2 focus-visible:outline-accent">
            <option value="all">All states</option>
            <option value="present">Present</option>
            <option value="missing">Missing</option>
            <option value="withdrawn">Withdrawn</option>
          </select>
        </label>
      </div>
      <details open className="rounded-xl border border-border p-4">
        <summary className="cursor-pointer font-semibold">Nodes ({nodes.length})</summary>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead><tr><th scope="col" className="p-2">Node</th><th scope="col" className="p-2">Kind</th><th scope="col" className="p-2">Status</th><th scope="col" className="p-2">Unit</th></tr></thead>
            <tbody>{nodes.map((node) => (
              <tr key={node.node_id} className="border-t border-border">
                <th scope="row" className="p-2"><button type="button" onClick={() => { setSelectedNode(node); setSelectedEdge(null); }}
                  className="min-h-11 text-left underline focus-visible:outline-2 focus-visible:outline-accent">{node.node_id}</button></th>
                <td className="p-2">{node.kind}</td><td className="p-2">{node.status}</td><td className="p-2">{node.unit_ucum ?? "unknown"}</td>
              </tr>
            ))}</tbody>
          </table>
          {nodes.length === 0 ? <p className="p-2">No matching nodes.</p> : null}
        </div>
      </details>
      <details open className="rounded-xl border border-border p-4">
        <summary className="cursor-pointer font-semibold">Relations ({edges.length})</summary>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead><tr><th scope="col" className="p-2">Relation</th><th scope="col" className="p-2">From</th><th scope="col" className="p-2">To</th><th scope="col" className="p-2">Type</th></tr></thead>
            <tbody>{pageEdges.map((edge) => (
              <tr key={edge.edge_id} className="border-t border-border">
                <th scope="row" className="p-2"><button type="button" onClick={() => { setSelectedEdge(edge); setSelectedNode(null); }}
                  className="min-h-11 text-left underline focus-visible:outline-2 focus-visible:outline-accent">{edge.edge_id}</button></th>
                <td className="p-2">{edge.source_node_id} ({edge.source_status})</td>
                <td className="p-2">{edge.target_node_id} ({edge.target_status})</td>
                <td className="p-2">{edge.relation_type}</td>
              </tr>
            ))}</tbody>
          </table>
          {edges.length === 0 ? <p className="p-2">No matching relations.</p> : null}
        </div>
        {edges.length > PAGE_SIZE ? <nav aria-label="Relation pages" className="mt-3 flex items-center gap-3">
          <button type="button" disabled={currentPage === 0} onClick={() => setPage(currentPage - 1)} className="min-h-11 rounded-lg border border-border px-3 disabled:opacity-50">Previous</button>
          <span>Page {currentPage + 1} of {pageCount}</span>
          <button type="button" disabled={currentPage + 1 >= pageCount} onClick={() => setPage(currentPage + 1)} className="min-h-11 rounded-lg border border-border px-3 disabled:opacity-50">Next</button>
        </nav> : null}
      </details>
      <aside aria-live="polite" aria-label="Selected evidence details" className="rounded-xl border border-border p-4 text-sm">
        <h2 className="font-semibold">Details</h2>
        {selectedNode ? <div className="mt-2 space-y-1">
          <p>Node: {selectedNode.node_id}; version: {selectedNode.version}; status: {selectedNode.status}.</p>
          <p>Source reference: <code>{selectedNode.source_ref}</code></p>
          <p>Redacted evidence digest: <code className="break-all">{selectedNode.evidence_digest ?? "unavailable"}</code></p>
          <p>Contract: <a className="underline" href={`${API_BASE}/docs`}>{selectedNode.contract_schema}</a>. This reference does not verify the current external source record.</p>
        </div> : null}
        {selectedEdge ? <p className="mt-2">{selectedEdge.source_node_id} → {selectedEdge.target_node_id}: {selectedEdge.relation_type}. This is a recorded non-causal relation.</p> : null}
        {!selectedNode && !selectedEdge ? <p className="mt-2 text-muted">Choose a node or relation to inspect its recorded reference.</p> : null}
      </aside>
    </section>
  );
}
