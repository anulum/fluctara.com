// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Redacted evidence inspection wire contract

/** Availability recorded in the latest graph revision, not a live source check. */
export type InspectionStatus = "present" | "missing" | "withdrawn";

/** Redacted graph-local source reference displayed to the authenticated owner. */
export interface InspectionNode {
  node_id: string;
  kind: string;
  version: string;
  status: InspectionStatus;
  unit_ucum: string | null;
  source_ref: string;
  evidence_digest: string | null;
  contract_schema: "fluctara.evidence-graph.v1/EvidenceObject";
}

/** One recorded, explicitly non-causal relationship between source references. */
export interface InspectionEdge {
  edge_id: string;
  source_node_id: string;
  target_node_id: string;
  relation_type: string;
  source_status: InspectionStatus;
  target_status: InspectionStatus;
}

/** Bounded read-only projection of the owner's exact current graph revision. */
export interface EvidenceInspection {
  schema: "fluctara.evidence-inspection.v1";
  graph_id: string;
  revision: number;
  revision_digest: string;
  causal_conclusion: "not_inferred";
  nodes: InspectionNode[];
  edges: InspectionEdge[];
  limits: { max_nodes: 256; max_edges: 512 };
}

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function id(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= 128;
}

function sourceRef(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= 400;
}

function unit(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= 256;
}

function status(value: unknown): value is InspectionStatus {
  return value === "present" || value === "missing" || value === "withdrawn";
}

function digest(value: unknown): value is string {
  return typeof value === "string" && /^sha256:[0-9a-f]{64}$/.test(value);
}

/** Parse and copy only expected fields so an unexpected private key cannot enter UI state. */
export function parseEvidenceInspection(value: unknown): EvidenceInspection {
  if (!record(value) || value.schema !== "fluctara.evidence-inspection.v1" ||
      !id(value.graph_id) || !Number.isInteger(value.revision) || Number(value.revision) < 1 ||
      !digest(value.revision_digest) || value.causal_conclusion !== "not_inferred" ||
      !Array.isArray(value.nodes) || value.nodes.length > 256 ||
      !Array.isArray(value.edges) || value.edges.length > 512 ||
      !record(value.limits) || value.limits.max_nodes !== 256 || value.limits.max_edges !== 512) {
    throw new Error("Evidence inspection contract is unavailable or out of date");
  }
  const ids = new Set<string>();
  const nodes: InspectionNode[] = value.nodes.map((raw: unknown) => {
    if (!record(raw) || !id(raw.node_id) || ids.has(raw.node_id) || !id(raw.kind) ||
        !id(raw.version) || !status(raw.status) ||
        !(raw.unit_ucum === null || unit(raw.unit_ucum)) || !sourceRef(raw.source_ref) ||
        !(raw.evidence_digest === null || digest(raw.evidence_digest)) ||
        raw.contract_schema !== "fluctara.evidence-graph.v1/EvidenceObject") {
      throw new Error("Evidence inspection contains an invalid node");
    }
    ids.add(raw.node_id);
    return {
      node_id: raw.node_id, kind: raw.kind, version: raw.version,
      status: raw.status, unit_ucum: raw.unit_ucum, source_ref: raw.source_ref,
      evidence_digest: raw.evidence_digest, contract_schema: raw.contract_schema,
    };
  });
  const edgeIds = new Set<string>();
  const nodeStates = new Map(nodes.map((node) => [node.node_id, node.status]));
  const edges: InspectionEdge[] = value.edges.map((raw: unknown) => {
    if (!record(raw) || !id(raw.edge_id) || edgeIds.has(raw.edge_id) ||
        !id(raw.source_node_id) || !id(raw.target_node_id) ||
        !ids.has(raw.source_node_id) || !ids.has(raw.target_node_id) ||
        !id(raw.relation_type) || !status(raw.source_status) || !status(raw.target_status) ||
        nodeStates.get(raw.source_node_id) !== raw.source_status ||
        nodeStates.get(raw.target_node_id) !== raw.target_status) {
      throw new Error("Evidence inspection contains an unresolved relation");
    }
    edgeIds.add(raw.edge_id);
    return {
      edge_id: raw.edge_id, source_node_id: raw.source_node_id,
      target_node_id: raw.target_node_id, relation_type: raw.relation_type,
      source_status: raw.source_status, target_status: raw.target_status,
    };
  });
  return {
    schema: "fluctara.evidence-inspection.v1", graph_id: value.graph_id,
    revision: Number(value.revision), revision_digest: value.revision_digest,
    causal_conclusion: "not_inferred", nodes, edges,
    limits: { max_nodes: 256, max_edges: 512 },
  };
}
