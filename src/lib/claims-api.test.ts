// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Claim lifecycle API client tests
// Fluctara — governed claims, answered by the real application
import { performance } from "node:perf_hooks";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { actualJson, selectAccount, startRuntime, stopRuntime } from "../../tests/neuron-model-runtime";
import {
  claimsApi, type ClaimCorrectionRequest, type ClaimEvidenceReference, type ClaimLifecycleRevision,
  type ClaimPromotionRequest, type ClaimSubmissionRequest,
} from "./claims-api";
import type { EvidenceGraphEnvelope } from "./api-client/evidence-graphs";

const [OWNER, STRANGER, REVIEWER] = [0, 1, 4];
const digest = `sha256:${"a".repeat(64)}`;
const recordedAt = new Date().toISOString();
const expiresAt = new Date(Date.now() + 30 * 86_400_000).toISOString();

/** Store one evidence graph of the owner; a promotion needs one that names the claim itself. */
async function evidence(name: string, claimId?: string): Promise<ClaimEvidenceReference> {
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

function submission(name: string, reference: ClaimEvidenceReference): ClaimSubmissionRequest {
  return {
    idempotency_key: `submit-${name}`, statement: `Bounded statement ${name}.`, origin: "evidence_review",
    intended_use: "product_claim", stage: "speculative",
    source: { source_id: `record-${name}`, source_version: "1", source_sha256: digest },
    evidence: [reference], expires_at: expiresAt,
  };
}

/** The addresses that this process asked for, as Node records them a moment after each answer. */
const sentUrls = () => performance.getEntriesByType("resource").map((entry) => entry.name);

const ids = (page: { items: readonly { claim_id: string }[] }) => page.items.map((item) => item.claim_id).sort();
let first: ClaimLifecycleRevision;
let second: ClaimLifecycleRevision;

beforeAll(async () => {
  await startRuntime();
  first = await claimsApi.submit(submission("first", await evidence("first")));
  second = await claimsApi.submit(submission("second", await evidence("second")));
}, 120_000);
afterAll(stopRuntime, 120_000);

describe("claims of one owner", () => {
  it("lists them up to the limit and hides them from another account", async () => {
    expect(ids(await claimsApi.list())).toEqual([first.claim_id, second.claim_id].sort());
    expect((await claimsApi.list(1)).items).toHaveLength(1);
    expect(await claimsApi.history(first.claim_id)).toEqual([first]);
    selectAccount(STRANGER);
    expect(await claimsApi.list()).toEqual({ items: [] });
    await expect(claimsApi.history(first.claim_id)).rejects.toThrow("Claim not found");
    selectAccount(OWNER);
  });

  it("keeps a question mark inside the identifier, so no other route answers", async () => {
    const id = `${first.claim_id}?`;
    const { evidence: references } = first;
    await expect(claimsApi.history(id)).rejects.toThrow("Claim not found");
    await expect(claimsApi.revoke(id, 1, "No such claim")).rejects.toThrow("Claim not found");
    await expect(claimsApi.correct(id, {
      expected_revision: 1, statement: "No such claim.", intended_use: "evidence_statement",
      evidence: references, reason: "No such claim", expires_at: expiresAt,
    })).rejects.toThrow("Claim not found");
    selectAccount(REVIEWER);
    await expect(claimsApi.promote(id, {
      expected_revision: 1, target_stage: "exploratory", evidence: references, reason: "No such claim",
      expires_at: expiresAt, reviewer_kind: "accountable_human",
    })).rejects.toThrow("claim is unavailable");
    selectAccount(OWNER);
  });

  it("filters the disclosures by source, by graph and by lists of both", async () => {
    const both = [first.claim_id, second.claim_id].sort();
    const [graph, otherGraph] = [first.evidence[0].graph_id, second.evidence[0].graph_id];
    expect(ids(await claimsApi.disclosures())).toEqual(both);
    expect(ids(await claimsApi.disclosures({}))).toEqual(both);
    expect(ids(await claimsApi.disclosures({ sourceId: "record-first" }))).toEqual([first.claim_id]);
    expect(ids(await claimsApi.disclosures({ evidenceGraphId: otherGraph }))).toEqual([second.claim_id]);
    expect(ids(await claimsApi.disclosures({ sourceIds: [" record-first ", "absent"] }))).toEqual([first.claim_id]);
    expect(ids(await claimsApi.disclosures({ evidenceGraphIds: [otherGraph, "  "] }))).toEqual([second.claim_id]);
    expect(ids(await claimsApi.disclosures({ evidenceGraphIds: [graph], sourceIds: ["record-second"] }))).toEqual(both);
    // Blank entries ask for nothing, so they must not narrow the answer.
    expect(ids(await claimsApi.disclosures({ evidenceGraphIds: [" "], sourceIds: [""] }))).toEqual(both);
    // The server forgives spaces too, so only the request shows that they never leave the browser.
    performance.clearResourceTimings();
    await claimsApi.disclosures({ limit: 57, evidenceGraphIds: [` ${graph} `, " "], sourceIds: [" record-first ", " "] });
    await expect.poll(sentUrls, { timeout: 15_000 }).toContainEqual(
      expect.stringMatching(new RegExp(`/disclosures\\?limit=57&evidence_graph_ids=${graph}&source_ids=record-first$`)),
    );
    expect(await claimsApi.disclosures({ limit: 1 })).toMatchObject({ truncated: true, items: [{ disposition: "active" }] });
  });
});

describe("life of one claim", () => {
  it("is promoted by a second person, corrected and revoked by its owner", async () => {
    const id = first.claim_id;
    const reviewed = await evidence("review", id);
    const review: ClaimPromotionRequest = {
      expected_revision: 1, target_stage: "exploratory", evidence: [reviewed], reason: "Human review",
      expires_at: expiresAt, reviewer_kind: "accountable_human",
    };
    await expect(claimsApi.reviewQueue()).rejects.toThrow("Operator role required");
    await expect(claimsApi.promote(id, review)).rejects.toThrow("Operator role required");
    selectAccount(REVIEWER);
    expect(ids(await claimsApi.reviewQueue())).toEqual([first.claim_id, second.claim_id].sort());
    expect((await claimsApi.reviewQueue(1)).items).toHaveLength(1);
    expect(await claimsApi.promote(id, review)).toMatchObject({ revision: 2, stage: "exploratory", action: "promote", reason: "Human review" });

    selectAccount(OWNER);
    const correction: ClaimCorrectionRequest = {
      expected_revision: 2, statement: "Corrected statement.", intended_use: "evidence_statement",
      evidence: [await evidence("correction")], reason: "Source correction", expires_at: expiresAt,
    };
    expect(await claimsApi.correct(id, correction)).toMatchObject({ revision: 3, statement: "Corrected statement.", stage: "speculative" });
    await expect(claimsApi.revoke(id, 1, "Stale revision")).rejects.toThrow("revision");
    expect(await claimsApi.revoke(id, 3, "Evidence withdrawn")).toMatchObject({ revision: 4, disposition: "revoked", reason: "Evidence withdrawn" });
    expect((await claimsApi.history(id)).map((row) => row.action)).toEqual(["submit", "promote", "correct", "revoke"]);
  });
});
