// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Evidence inspection wire regression

import { describe, expect, it } from "vitest";
import { parseEvidenceInspection } from "./evidence";

const DIGEST = `sha256:${"a".repeat(64)}`;

function fixture() {
  return {
    schema: "fluctara.evidence-inspection.v1",
    graph_id: "graph-1",
    revision: 2,
    revision_digest: DIGEST,
    causal_conclusion: "not_inferred",
    nodes: [
      { node_id: "node-a", kind: "measure", version: "v1", status: "missing", unit_ucum: "uV", source_ref: "measure:node-a@v1", evidence_digest: null, contract_schema: "fluctara.evidence-graph.v1/EvidenceObject" },
      { node_id: "node-b", kind: "claim_state", version: "v1", status: "withdrawn", unit_ucum: null, source_ref: "claim_state:node-b@v1", evidence_digest: DIGEST, contract_schema: "fluctara.evidence-graph.v1/EvidenceObject" },
    ],
    edges: [{ edge_id: "relation-1", source_node_id: "node-a", target_node_id: "node-b", relation_type: "contradicts_claim", source_status: "missing", target_status: "withdrawn" }],
    limits: { max_nodes: 256, max_edges: 512 },
    subject_ref: "subject:must-not-leak",
  };
}

describe("parseEvidenceInspection", () => {
  it("keeps only contract fields and distinct missing/withdrawn states", () => {
    const value = parseEvidenceInspection(fixture());
    expect(value.nodes.map((node) => node.status)).toEqual(["missing", "withdrawn"]);
    expect(JSON.stringify(value)).not.toContain("subject:must-not-leak");
    expect(value.edges[0].edge_id).toBe("relation-1");
  });

  it("refuses stale schemas, duplicate nodes and unresolved relations", () => {
    expect(() => parseEvidenceInspection({ ...fixture(), schema: "old" })).toThrow();
    const duplicate = fixture();
    duplicate.nodes[1].node_id = "node-a";
    expect(() => parseEvidenceInspection(duplicate)).toThrow();
    const unresolved = fixture();
    unresolved.edges[0].target_node_id = "foreign-node";
    expect(() => parseEvidenceInspection(unresolved)).toThrow();
    const conflicting = fixture();
    conflicting.edges[0].target_status = "present";
    expect(() => parseEvidenceInspection(conflicting)).toThrow();
  });
});
