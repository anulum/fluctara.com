// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for reviewed claim disclosure resolution and citation counting
import { describe, expect, it } from "vitest";
import type { EvidenceGraphEnvelope } from "./api";
import type { ClaimEvidenceDisclosure } from "./claims-api";
import {
  countEvidenceCitations,
  formatLookupCount,
  resolveReviewedEvidence,
} from "./reviewed-evidence";

function makeDisclosure(overrides: Partial<ClaimEvidenceDisclosure> = {}): ClaimEvidenceDisclosure {
  return {
    claim_id: "clm-1",
    revision: 2,
    origin: "evidence_review",
    stage: "replicated",
    disposition: "active",
    expired: false,
    active_for_disclosure: true,
    evidence_class: "established_science",
    evidence_label: "Established science",
    source: { source_id: "proto-1", source_version: "1", source_sha256: "sha256:" + "a".repeat(64) },
    evidence: [{ graph_id: "g-1", graph_revision: 1, graph_sha256: "sha256:" + "b".repeat(64) }],
    expires_at: "2099-01-01T00:00:00Z",
    ...overrides,
  };
}

function makeGraph(kinds: string[]): EvidenceGraphEnvelope {
  return {
    graph: {
      schema: "fluctara.evidence-graph.v1",
      graph_id: "g-1",
      revision: 1,
      subject_ref: "sub-1",
      purpose_id: "p-1",
      recorded_at: "2026-11-28T00:00:00Z",
      previous_revision_digest: null,
      correction_reason: null,
      causal_conclusion: "not_inferred",
      objects: kinds.map((kind, i) => ({
        object_id: `obj-${i}`,
        kind,
        version: "1",
        state: "present",
        digest: null,
        recorded_at: "2026-11-28T00:00:00Z",
        metadata: {},
      })),
      relations: [],
    },
    revision_digest: "sha256:" + "b".repeat(64),
    summary: {
      graph_id: "g-1",
      revision: 1,
      causal_conclusion: "not_inferred",
      missing_object_ids: [],
      withdrawn_object_ids: [],
      contradictory_claim_ids: [],
    },
  };
}

describe("reviewed-evidence", () => {
  it("models loading, unavailable, absent, verified, and mixed disclosures explicitly", () => {
    expect(resolveReviewedEvidence({ disclosures: [], claimsState: "loading" })).toEqual({
      kind: "loading",
    });
    expect(
      resolveReviewedEvidence({ disclosures: [], claimsState: "ready", evidenceState: "loading" }),
    ).toEqual({ kind: "loading" });
    expect(resolveReviewedEvidence({ disclosures: [], claimsState: "unavailable" })).toEqual({
      kind: "unavailable",
    });
    expect(resolveReviewedEvidence({ disclosures: [], claimsState: "ready" })).toEqual({
      kind: "absent",
    });

    // Revoked/inactive claims are ignored
    expect(
      resolveReviewedEvidence({
        disclosures: [makeDisclosure({ active_for_disclosure: false })],
        claimsState: "ready",
        sourceIds: ["proto-1"],
      }),
    ).toEqual({ kind: "absent" });

    // Single reviewed class bound to source or evidence graph revision
    const verified = resolveReviewedEvidence({
      disclosures: [makeDisclosure()],
      claimsState: "ready",
      evidenceGraphs: [makeGraph(["citation"])],
    });
    expect(verified).toEqual({
      kind: "verified",
      evidenceClass: "established_science",
      label: "Established science",
      claimIds: ["clm-1"],
      revisions: [2],
    });

    // Mixed reviewed classes across scenes/claims produce explicit mixed disclosure
    const mixed = resolveReviewedEvidence({
      disclosures: [
        makeDisclosure({ claim_id: "c1", revision: 3, source: { source_id: "s1", source_version: "1", source_sha256: "sha256:" + "a".repeat(64) } }),
        makeDisclosure({
          claim_id: "c2",
          revision: 1,
          origin: "cultural_record",
          stage: "cultural",
          evidence_class: "esoteric_tradition",
          evidence_label: "Esoteric tradition",
          source: { source_id: "s2", source_version: "1", source_sha256: "sha256:" + "c".repeat(64) },
        }),
      ],
      claimsState: "ready",
      sourceIds: ["s1", "s2"],
    });
    expect(mixed).toEqual({
      kind: "mixed",
      classes: ["established_science", "esoteric_tradition"],
      labels: ["Established science", "Esoteric tradition"],
      claimIds: ["c1", "c2"],
      revisions: [3, 1],
    });
  });

  it("counts citation objects separately from evidence graphs and preserves lookup states", () => {
    const graphs = [makeGraph(["delivery_receipt", "citation", "literature_citation"])];
    expect(countEvidenceCitations(graphs)).toBe(2);
    expect(formatLookupCount(0, "loading", "graph", "graphs")).toBe("Loading…");
    expect(formatLookupCount(0, "unavailable", "citation", "citations")).toBe("Lookup unavailable");
    expect(formatLookupCount(0, "ready", "citation", "citations")).toBe("None attached");
    expect(formatLookupCount(1, "ready", "graph", "graphs")).toBe("1 graph");
    expect(formatLookupCount(2, "ready", "citation", "citations")).toBe("2 citations");
  });
});
