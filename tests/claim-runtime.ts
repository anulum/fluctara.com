// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Evidence graphs and reviewed claims stored through the test application
import { actualJson, selectAccount } from "./neuron-model-runtime";
import { claimsApi, type ClaimEvidenceReference, type ClaimStage, type ClaimSubmissionRequest } from "@/lib/claims-api";
import type { EvidenceGraphEnvelope } from "@/lib/api-client/evidence-graphs";

const digest = `sha256:${"a".repeat(64)}`;
const recordedAt = new Date().toISOString();
/** Expiry shared by one submission and its reviews. */
export const expiresAt = new Date(Date.now() + 30 * 86_400_000).toISOString();

/** Store one evidence graph of the owner; a promotion needs one that names the claim itself. */
export async function evidence(name: string, claimId?: string): Promise<ClaimEvidenceReference> {
  const source = { object_id: `source-${name}`, kind: "measure", version: "1", state: "present", digest, recorded_at: recordedAt, metadata: {} };
  const { graph, revision_digest } = await actualJson("/api/v1/evidence-graphs", JSON.stringify({
    subject_id: "claim-subject", idempotency_key: `graph-${name}`, purpose_id: "claim-review",
    objects: claimId ? [source, { ...source, object_id: claimId, kind: "claim_state" }] : [source],
    relations: claimId ? [{
      relation_id: `relation-${name}`, source_object_id: source.object_id, target_object_id: claimId, relation_type: "supports_claim",
    }] : [],
  })) as EvidenceGraphEnvelope;
  return { graph_id: graph.graph_id, graph_revision: graph.revision, graph_sha256: revision_digest };
}

/** Prepare an initial claim citing a graph stored by its owner. */
export function submission(name: string, reference: ClaimEvidenceReference): ClaimSubmissionRequest {
  return {
    idempotency_key: `submit-${name}`, statement: `Bounded statement ${name}.`, origin: "evidence_review",
    intended_use: "product_claim", stage: "speculative",
    source: { source_id: `record-${name}`, source_version: "1", source_sha256: digest },
    evidence: [reference], expires_at: expiresAt,
  };
}

/** Submit as the owner and have a different account review each adjacent stage. */
export async function reviewedClaim(sourceId: string, target: "replicated" | "product_supported") {
  const request = submission(sourceId, await evidence(sourceId));
  const first = await claimsApi.submit({ ...request, source: { ...request.source, source_id: sourceId } });
  const stages: ClaimStage[] = ["exploratory", "measured", "analysed", "replicated"];
  if (target === "product_supported") stages.push(target);
  const support: ClaimEvidenceReference[] = [];
  for (const stage of stages) support.push(await evidence(stage, first.claim_id));
  let current = first;
  selectAccount(4);
  try {
    for (const [index, stage] of stages.entries()) {
      current = await claimsApi.promote(first.claim_id, {
        expected_revision: current.revision, target_stage: stage, evidence: [support[index]!],
        reason: "Human review", expires_at: expiresAt, reviewer_kind: "accountable_human",
      });
    }
    return current;
  } finally {
    selectAccount(0);
  }
}
