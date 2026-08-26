// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Claim lifecycle API client tests
import { beforeEach, describe, expect, it, vi } from "vitest";

const transport = vi.hoisted(() => ({ authenticatedJson: vi.fn() }));
vi.mock("./api", () => transport);

import {
  claimsApi,
  type ClaimCorrectionRequest,
  type ClaimPromotionRequest,
  type ClaimSubmissionRequest,
} from "./claims-api";

const evidence = [{ graph_id: "graph.1", graph_revision: 2, graph_sha256: "sha256:test" }];
const submission: ClaimSubmissionRequest = {
  idempotency_key: "submit.1",
  statement: "Bounded statement",
  origin: "evidence_review",
  intended_use: "product_claim",
  stage: "speculative",
  source: { source_id: "source.1", source_version: "1", source_sha256: "sha256:test" },
  evidence,
  expires_at: "2027-08-26T00:00:00Z",
};
const promotion: ClaimPromotionRequest = {
  expected_revision: 1,
  target_stage: "exploratory",
  evidence,
  reason: "Human review",
  expires_at: submission.expires_at,
  reviewer_kind: "accountable_human",
};
const correction: ClaimCorrectionRequest = {
  expected_revision: 2,
  statement: "Corrected statement",
  intended_use: "evidence_statement",
  evidence,
  reason: "Source correction",
  expires_at: submission.expires_at,
};

beforeEach(() => transport.authenticatedJson.mockReset().mockResolvedValue({}));

describe("claimsApi", () => {
  it("uses bounded owner read routes", async () => {
    await claimsApi.list(7);
    expect(transport.authenticatedJson).toHaveBeenLastCalledWith("/api/v1/claims?limit=7");
    await claimsApi.reviewQueue(9);
    expect(transport.authenticatedJson).toHaveBeenLastCalledWith(
      "/api/v1/claims/review-queue?limit=9",
    );
    await claimsApi.history("claim/1");
    expect(transport.authenticatedJson).toHaveBeenLastCalledWith(
      "/api/v1/claims/claim%2F1/history",
    );
  });

  it("serializes every append-only lifecycle action", async () => {
    await claimsApi.submit(submission);
    expect(transport.authenticatedJson).toHaveBeenLastCalledWith(
      "/api/v1/claims",
      expect.objectContaining({ method: "POST", body: JSON.stringify(submission) }),
    );
    await claimsApi.promote("claim/1", promotion);
    expect(transport.authenticatedJson).toHaveBeenLastCalledWith(
      "/api/v1/claims/claim%2F1/promotions",
      expect.objectContaining({ body: JSON.stringify(promotion) }),
    );
    await claimsApi.correct("claim/1", correction);
    expect(transport.authenticatedJson).toHaveBeenLastCalledWith(
      "/api/v1/claims/claim%2F1/corrections",
      expect.objectContaining({ body: JSON.stringify(correction) }),
    );
    await claimsApi.revoke("claim/1", 3, "Evidence withdrawn");
    expect(transport.authenticatedJson).toHaveBeenLastCalledWith(
      "/api/v1/claims/claim%2F1/revocations",
      expect.objectContaining({
        body: JSON.stringify({ expected_revision: 3, reason: "Evidence withdrawn" }),
      }),
    );
  });
});
