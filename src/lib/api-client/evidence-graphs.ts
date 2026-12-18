// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Backend client: owner-scoped evidence graphs, inspection and comparison

/**
 * Types and client methods for `/api/v1/evidence-graphs`: the latest revisions of the caller's
 * evidence graphs, the graphs that reference one delivery receipt, a redacted inspection of
 * one revision, and revision comparisons for display or download. A graph records exact
 * objects and non-causal relations; it never states a causal conclusion.
 *
 * @module
 */
import {
  parseEvidenceComparison,
  parseEvidenceComparisonExport,
  type EvidenceComparison,
  type EvidenceComparisonExport,
} from "../inspection/comparison";
import { parseEvidenceInspection, type EvidenceInspection } from "../inspection/evidence";
import { request } from "./transport";

/** Privacy-bounded state of one exact evidence object. */
export type EvidenceObjectState = "present" | "missing" | "withdrawn";

/** One exact, versioned object referenced by a graph revision. */
export interface EvidenceObject {
  /** Object identifier, unique within the revision. */
  object_id: string;
  /**
   * What the object is: `profile`, `context`, `programme`, `protocol_package`,
   * `compiler_run`, `setup_qualification`, `delivery_receipt`, `measure`, `outcome`,
   * `adverse_event`, `consent` or `claim_state`.
   */
  kind: string;
  /** Version of the referenced object. */
  version: string;
  /** Whether the object is present, missing or withdrawn; nothing is deleted to hide it. */
  state: EvidenceObjectState;
  /** Digest of the object; `null` exactly when it is missing. */
  digest: string | null;
  /** When the reference was recorded, as an ISO 8601 timestamp. */
  recorded_at: string;
  /** Small key-value details; identifying, secret or waveform keys are refused. */
  metadata: Record<string, boolean | number | string>;
}

/** One explicit, non-causal relationship between two objects of the revision. */
export interface EvidenceRelation {
  /** Relation identifier, unique within the revision. */
  relation_id: string;
  /** The object the relation starts from. */
  source_object_id: string;
  /** The object the relation points to. */
  target_object_id: string;
  /**
   * Kind of relation, for example `receipt_delivered`, `measure_observed_during`,
   * `supports_claim` or `contradicts_claim`.
   */
  relation_type: string;
}

/** One immutable, complete revision of an evidence graph. */
export interface EvidenceGraphRevision {
  /** Version of the evidence graph contract. */
  schema: "fluctara.evidence-graph.v1";
  /** Graph identifier. */
  graph_id: string;
  /** Revision number, from 1. */
  revision: number;
  /** The subject the graph is about. */
  subject_ref: string;
  /** The processing purpose that permits the graph. */
  purpose_id: string;
  /** When the revision was recorded, as an ISO 8601 timestamp. */
  recorded_at: string;
  /** Digest of the revision this one corrects; `null` exactly on revision 1. */
  previous_revision_digest: string | null;
  /** Coded reason for the correction; `null` exactly on revision 1. */
  correction_reason: string | null;
  /** Always `not_inferred`: the graph never states a causal conclusion. */
  causal_conclusion: "not_inferred";
  /** The referenced objects, at least one. */
  objects: EvidenceObject[];
  /** Relationships between those objects. */
  relations: EvidenceRelation[];
}

/** Derived state of a revision that keeps absence and contradiction visible. */
export interface EvidenceGraphSummary {
  /** Graph identifier. */
  graph_id: string;
  /** Revision summarised. */
  revision: number;
  /** Always `not_inferred`. */
  causal_conclusion: "not_inferred";
  /** Objects in the `missing` state, sorted. */
  missing_object_ids: string[];
  /** Objects in the `withdrawn` state, sorted. */
  withdrawn_object_ids: string[];
  /** Claim-state objects that are both supported and contradicted, sorted. */
  contradictory_claim_ids: string[];
}

/** Latest owner-scoped evidence graph revision returned by the backend. */
export interface EvidenceGraphEnvelope {
  /** The revision itself. */
  graph: EvidenceGraphRevision;
  /** Canonical SHA-256 digest of the revision. */
  revision_digest: string;
  /** What the revision shows to be missing, withdrawn or contradictory. */
  summary: EvidenceGraphSummary;
}

/** Client methods for the evidence graph routes, merged into the shared `api` object. */
export const evidenceGraphsApi = {
  /** Query latest owned evidence graphs that explicitly reference one receipt. */
  evidenceGraphsForDelivery: (receiptId: string) => {
    const params = new URLSearchParams({
      object_kind: "delivery_receipt",
      object_id: receiptId,
      limit: "20",
    });
    return request<EvidenceGraphEnvelope[]>(
      `/api/v1/evidence-graphs?${params.toString()}`,
      {},
      true,
    );
  },

  /** List only latest revisions owned by the current account. */
  evidenceGraphsForInspection: () =>
    request<EvidenceGraphEnvelope[]>("/api/v1/evidence-graphs?limit=100", {}, true),

  /** Resolve one owned graph's current revision before requesting its inspector. */
  evidenceGraphForInspection: (graphId: string) =>
    request<EvidenceGraphEnvelope>(`/api/v1/evidence-graphs/${encodeURIComponent(graphId)}`, {}, true),

  /** Read a redacted projection of the exact latest owned revision. */
  inspectEvidenceGraph: async (graphId: string, expectedRevision: number): Promise<EvidenceInspection> => {
    const path = `/api/v1/evidence-graphs/${encodeURIComponent(graphId)}/inspection?expected_revision=${expectedRevision}`;
    return parseEvidenceInspection(await request<unknown>(path, {}, true));
  },

  /** Read a current-head-bound historical diff without source-store inference. */
  compareEvidenceGraph: async (
    graphId: string, baseRevision: number, targetRevision: number, expectedCurrentRevision: number,
  ): Promise<EvidenceComparison> => {
    const params = new URLSearchParams({
      base_revision: String(baseRevision), target_revision: String(targetRevision),
      expected_current_revision: String(expectedCurrentRevision),
    });
    return parseEvidenceComparison(await request<unknown>(
      `/api/v1/evidence-graphs/${encodeURIComponent(graphId)}/comparison?${params}`, {}, true,
    ));
  },

  /** Fetch a redacted digest-bound machine-readable diff for explicit download. */
  exportEvidenceComparison: async (
    graphId: string, baseRevision: number, targetRevision: number, expectedCurrentRevision: number,
  ): Promise<EvidenceComparisonExport> => {
    const params = new URLSearchParams({
      base_revision: String(baseRevision), target_revision: String(targetRevision),
      expected_current_revision: String(expectedCurrentRevision),
    });
    return parseEvidenceComparisonExport(await request<unknown>(
      `/api/v1/evidence-graphs/${encodeURIComponent(graphId)}/comparison/export?${params}`, {}, true,
    ));
  },
};
