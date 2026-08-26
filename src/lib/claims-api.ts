// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Accountable claim lifecycle API client
import { authenticatedJson } from "./api";

export type ClaimStage =
  | "cultural"
  | "speculative"
  | "exploratory"
  | "measured"
  | "analysed"
  | "replicated"
  | "product_supported";

export type ClaimOrigin = "cultural_record" | "experimental_lab" | "evidence_review";

export type ClaimIntendedUse =
  | "cultural_context"
  | "exploratory_hypothesis"
  | "evidence_statement"
  | "product_claim";

export interface ClaimEvidenceReference {
  graph_id: string;
  graph_revision: number;
  graph_sha256: string;
}

export interface ClaimLifecycleRevision {
  schema: "fluctara.claim-lifecycle.v1";
  claim_id: string;
  revision: number;
  owner_id: string;
  statement: string;
  origin: ClaimOrigin;
  intended_use: ClaimIntendedUse;
  stage: ClaimStage;
  disposition: "active" | "revoked";
  source: {
    source_id: string;
    source_version: string;
    source_sha256: string;
  };
  evidence: ClaimEvidenceReference[];
  expires_at: string;
  recorded_at: string;
  action: "submit" | "promote" | "correct" | "revoke";
  reason: string | null;
  reviewer_id: string | null;
  reviewer_kind: "accountable_human" | null;
  previous_record_sha256: string | null;
  record_sha256: string;
  integrity_mac: string;
}

export interface ClaimSubmissionRequest {
  idempotency_key: string;
  statement: string;
  origin: ClaimOrigin;
  intended_use: ClaimIntendedUse;
  stage: ClaimStage;
  source: ClaimLifecycleRevision["source"];
  evidence: ClaimEvidenceReference[];
  expires_at: string;
}

export interface ClaimPromotionRequest {
  expected_revision: number;
  target_stage: ClaimStage;
  evidence: ClaimEvidenceReference[];
  reason: string;
  expires_at: string;
  reviewer_kind: "accountable_human";
}

export interface ClaimCorrectionRequest {
  expected_revision: number;
  statement: string;
  intended_use: ClaimIntendedUse;
  evidence: ClaimEvidenceReference[];
  reason: string;
  expires_at: string;
}

/** Authenticated owner custody and operator-only review client. */
export const claimsApi = {
  list: (limit = 100) =>
    authenticatedJson<{ items: ClaimLifecycleRevision[] }>(`/api/v1/claims?limit=${limit}`),
  reviewQueue: (limit = 100) =>
    authenticatedJson<{ items: ClaimLifecycleRevision[] }>(
      `/api/v1/claims/review-queue?limit=${limit}`,
    ),
  history: (claimId: string) =>
    authenticatedJson<ClaimLifecycleRevision[]>(
      `/api/v1/claims/${encodeURIComponent(claimId)}/history`,
    ),
  submit: (request: ClaimSubmissionRequest) =>
    authenticatedJson<ClaimLifecycleRevision>("/api/v1/claims", {
      method: "POST",
      body: JSON.stringify(request),
    }),
  promote: (claimId: string, request: ClaimPromotionRequest) =>
    authenticatedJson<ClaimLifecycleRevision>(
      `/api/v1/claims/${encodeURIComponent(claimId)}/promotions`,
      { method: "POST", body: JSON.stringify(request) },
    ),
  correct: (claimId: string, request: ClaimCorrectionRequest) =>
    authenticatedJson<ClaimLifecycleRevision>(
      `/api/v1/claims/${encodeURIComponent(claimId)}/corrections`,
      { method: "POST", body: JSON.stringify(request) },
    ),
  revoke: (claimId: string, expectedRevision: number, reason: string) =>
    authenticatedJson<ClaimLifecycleRevision>(
      `/api/v1/claims/${encodeURIComponent(claimId)}/revocations`,
      {
        method: "POST",
        body: JSON.stringify({ expected_revision: expectedRevision, reason }),
      },
    ),
};
