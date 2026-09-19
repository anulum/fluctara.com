// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Evidence comparison parser regression

import { describe, expect, it } from "vitest";
import { parseEvidenceComparison, parseEvidenceComparisonExport } from "./comparison";

const DIGEST = `sha256:${"a".repeat(64)}`;

/** Complete owner comparison fixture for parser and presentation regressions. */
export function comparisonFixture() {
  return {
    schema: "fluctara.evidence-comparison.v1",
    base_revision: 1, base_revision_digest: DIGEST,
    target_revision: 2, target_revision_digest: `sha256:${"b".repeat(64)}`,
    current_revision: 2, current_revision_digest: `sha256:${"b".repeat(64)}`,
    causal_conclusion: "not_inferred", inference_status: "unavailable", source_state_basis: "recorded_graph_only",
    delivery: Object.fromEntries(["programme", "compiler", "qualification", "receipt", "observation"].map((stage) =>
      [stage, { availability: stage === "observation" ? "missing" : "present", source_refs: [`${stage}:source`], exact_intervals: [] as { start: string; end: string }[], interval_status: "unavailable" }])),
    evidence: { supports: ["claim_state:claim-1"], contradicts: ["claim_state:claim-1"], unavailable: [], adverse_events: ["adverse_event:event-1"], outcomes: ["outcome:outcome-1"] },
    objects: [{ source_ref: "programme:programme-1", base: { kind: "programme", version: "v1", state: "present", digest: DIGEST, recorded_at: "2026-01-01T00:00:00Z", unit_ucum: "Hz", parameter_status: "unavailable", route_ref: null, interval: null as { start: string; end: string } | null }, target: { kind: "programme", version: "v2", state: "present", digest: `sha256:${"b".repeat(64)}`, recorded_at: "2026-01-01T00:00:00Z", unit_ucum: "Hz", parameter_status: "unavailable", route_ref: null, interval: null as { start: string; end: string } | null }, changed_fields: ["digest", "version"], old_evidence_transfer: "requires_new_evidence", qualification_implication: "recheck_required" }],
    relations: [] as { relation_id: string; base: [string, string, string] | null; target: [string, string, string] | null }[], subject_ref: "must-not-enter-state",
  };
}

/** Intentionally private-key-bearing share fixture for redaction regressions. */
export function exportFixture() {
  return {
    schema: "fluctara.evidence-comparison-export.v1",
    base_revision: 1, base_revision_digest: DIGEST,
    target_revision: 2, target_revision_digest: `sha256:${"b".repeat(64)}`,
    current_revision: 2, current_revision_digest: `sha256:${"b".repeat(64)}`,
    causal_conclusion: "not_inferred", inference_status: "unavailable", source_state_basis: "recorded_graph_only",
    delivery: Object.fromEntries(["programme", "compiler", "qualification", "receipt", "observation"].map((stage) =>
      [stage, { availability: stage === "observation" ? "missing" : "present", source_count: 1, interval_status: "unavailable" }])),
    evidence: { supports: 1, contradicts: 1, unavailable: 0, adverse_events: 1, outcomes: 1 },
    objects: [{ handle: "object-001", kind: "programme", changed_fields: ["digest", "version"], base_state: "present", target_state: "present", base_digest: DIGEST, target_digest: `sha256:${"b".repeat(64)}`, old_evidence_transfer: "requires_new_evidence", qualification_implication: "recheck_required", private_value: "must-not-enter-export" }],
    changed_relation_count: 0, subject_ref: "must-not-enter-export",
  };
}

describe("evidence comparison wire parser", () => {
  it("retains exact changed fields and drops private response keys", () => {
    const parsed = parseEvidenceComparison(comparisonFixture());
    expect(parsed.objects[0].changed_fields).toEqual(["digest", "version"]);
    expect(parsed.delivery.observation.availability).toBe("missing");
    expect(JSON.stringify(parsed)).not.toContain("must-not-enter-state");
  });

  it("refuses invalid revision order, missing stages and malformed changes", () => {
    expect(() => parseEvidenceComparison({ ...comparisonFixture(), target_revision: 1 })).toThrow();
    const missing = comparisonFixture();
    delete missing.delivery.observation;
    expect(() => parseEvidenceComparison(missing)).toThrow();
    const malformed = comparisonFixture();
    malformed.objects[0].target = null as never;
    malformed.objects[0].base = null as never;
    expect(() => parseEvidenceComparison(malformed)).toThrow();
  });

  it("copies only share-safe export fields and rejects stale or malformed exports", () => {
    const parsed = parseEvidenceComparisonExport(exportFixture());
    expect(parsed.objects[0].handle).toBe("object-001");
    expect(JSON.stringify(parsed)).not.toContain("must-not-enter-export");
    expect(() => parseEvidenceComparisonExport({ ...exportFixture(), current_revision_digest: "bad" })).toThrow();
    const invalid = exportFixture();
    invalid.objects[0].handle = "private-source-id";
    expect(() => parseEvidenceComparisonExport(invalid)).toThrow();
  });

  it("accepts typed interval and relation values but rejects unresolved wire shapes", () => {
    const valid = comparisonFixture();
    valid.delivery.receipt.exact_intervals = [{ start: "2026-09-19T12:00:00Z", end: "2026-09-19T12:10:00Z" }];
    valid.delivery.receipt.interval_status = "recorded";
    valid.objects[0].target.interval = { start: "2026-09-19T12:00:00Z", end: "2026-09-19T12:10:00Z" } as never;
    valid.relations = [{ relation_id: "link-1", base: null, target: ["programme-1", "claim-1", "supports_claim"] }] as never;
    expect(parseEvidenceComparison(valid).relations[0].target?.[2]).toBe("supports_claim");
    const duplicate = comparisonFixture();
    duplicate.objects.push({ ...duplicate.objects[0] });
    expect(() => parseEvidenceComparison(duplicate)).toThrow("invalid object");
    const invalidField = comparisonFixture();
    invalidField.objects[0].changed_fields = ["private_value"];
    expect(() => parseEvidenceComparison(invalidField)).toThrow("invalid object");
    const invalidRelation = comparisonFixture();
    invalidRelation.relations = [{ relation_id: "link-1", base: ["too-short"], target: null }] as never;
    expect(() => parseEvidenceComparison(invalidRelation)).toThrow("invalid relation");
    const invalidInterval = comparisonFixture();
    invalidInterval.delivery.receipt.exact_intervals = [{ start: "2026-09-19T12:10:00Z", end: "2026-09-19T12:00:00Z" }];
    expect(() => parseEvidenceComparison(invalidInterval)).toThrow("invalid delivery stage");
  });

  it("refuses malformed share-stage counts and private changed-field names", () => {
    const badStage = exportFixture();
    badStage.delivery.receipt.source_count = -1;
    expect(() => parseEvidenceComparisonExport(badStage)).toThrow("invalid stage");
    const badCount = exportFixture();
    badCount.evidence.adverse_events = -1;
    expect(() => parseEvidenceComparisonExport(badCount)).toThrow("invalid evidence count");
    const badField = exportFixture();
    badField.objects[0].changed_fields = ["subject_name"];
    expect(() => parseEvidenceComparisonExport(badField)).toThrow("invalid object");
    const badDigest = exportFixture();
    badDigest.objects[0].target_digest = "secret";
    expect(() => parseEvidenceComparisonExport(badDigest)).toThrow("invalid object");
  });

  it("refuses a corrupted evidence lens rather than rendering unknown claims", () => {
    const invalid = comparisonFixture();
    invalid.evidence.supports = ["claim_state:claim-1", "\u0000hidden"];
    expect(() => parseEvidenceComparison(invalid)).toThrow("invalid evidence lens");
  });
});
