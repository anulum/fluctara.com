// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Dedicated portable experience source qualification
import { describe, expect, it } from "vitest";
import { canonicalExperienceRights, parseExperienceClaimClassification, parseExperienceReference, parseExperienceRights, requireUnexpiredExperienceRights } from "../src/lib/experience-bundle-rights";

/** Independent pointer metadata, never an asset body or entitlement provider. */
function purchase() { return { kind: "purchase", purchase_id: "purchase-original", asset: { asset_id: "original-audio", artifact_sha256: "a".repeat(64), byte_length: 44, media_type: "audio/wav" }, media_licence_version: "original-personal-v1", expires_at: "2026-10-23T00:00:00Z" }; }
/** Use the original closed workspace namespace. */
function workspace() { return { kind: "workspace", reference: { schema_version: "fluctara.workspace-reference.v1", kind: "source", authority: "soundscape", id: "original-source", version: "1", sha256: "b".repeat(64) } }; }
/** Explicit original synthesis remains distinct from metadata companions. */
function rights() { return { schema_version: "fluctara.experience-rights.v1", projection: "private", source_class: "original_synthesis", source_licence: "no_external_source_material", reference_use: "metadata_only_no_execution_grant", references: [workspace(), purchase()] }; }
describe("token-free reference snapshots", () => {
  it("retains both original namespaces and absolute expiry", () => {
    const parsed = parseExperienceRights(rights()); expect(parsed).toEqual(rights());
    expect(parseExperienceReference({ ...purchase(), expires_at: "2026-10-23T01:00:00+01:00" })).toEqual(purchase());
    expect(JSON.parse(canonicalExperienceRights(parsed))).toEqual(rights());
    requireUnexpiredExperienceRights(parsed, Date.parse("2026-10-22T00:00:00Z"));
    expect(() => requireUnexpiredExperienceRights(parsed, Date.parse(purchase().expires_at))).toThrow(/expired/);
    expect(() => requireUnexpiredExperienceRights(parsed, Date.parse("2027-01-01T00:00:00Z"))).toThrow(/expired/);
    const empty = parseExperienceRights({ ...rights(), projection: "teaching", references: [] });
    requireUnexpiredExperienceRights(empty, Date.parse("2030-01-01T00:00:00Z"));
    expect(JSON.parse(canonicalExperienceRights(empty)).references).toEqual([]);
    for (const claim of ["exploratory", "cultural"] as const) {
      expect(parseExperienceClaimClassification(claim)).toBe(claim);
      const classified = parseExperienceRights({ ...rights(), claim_classification: claim });
      expect(classified.claim_classification).toBe(claim);
      expect(JSON.parse(canonicalExperienceRights(classified)).claim_classification).toBe(claim);
    }
    for (const bad of ["clinical", "", null, 42]) expect(() => parseExperienceClaimClassification(bad)).toThrow(/claim classification/);
    expect(() => parseExperienceRights({ ...rights(), claim_classification: "clinical" })).toThrow(/claim classification/);
  });
  it("rejects fabricated reference kinds, private extras and invalid original bounds", () => {
    for (const value of [null, 3, {}, { ...purchase(), kind: "foreign" }, { ...workspace(), token: "must-not-travel" }]) expect(() => parseExperienceReference(value)).toThrow();
    for (const patch of [{ media_licence_version: 3 }, { media_licence_version: "" }, { media_licence_version: "original licence" }, { purchase_id: "" }]) expect(() => parseExperienceReference({ ...purchase(), ...patch })).toThrow();
    for (const patch of [{ media_type: 3 }, { media_type: "ab" }, { media_type: "a".repeat(129) }, { byte_length: Number.MAX_SAFE_INTEGER + 1 }, { artifact_sha256: "changed" }]) expect(() => parseExperienceReference({ ...purchase(), asset: { ...purchase().asset, ...patch } })).toThrow();
  });
  it("does not convert a snapshot into a licence or teaching disclosure", () => {
    for (const patch of [{ schema_version: "future" }, { source_class: "licensed" }, { source_licence: "new-grant" }, { reference_use: "execute" }, { references: {} }, { references: Array(33).fill(workspace()) }, { projection: "teaching" }, { references: [purchase(), purchase()] }, { references: [purchase(), { ...purchase(), expires_at: "2026-10-23T01:00:00+01:00" }] }]) expect(() => parseExperienceRights({ ...rights(), ...patch })).toThrow();
  });
});

it("preserves native microsecond expiry instead of refusing during the preceding millisecond", () => {
  const reference = { ...purchase(), expires_at: "2026-10-23T00:00:00.123456Z" };
  const snapshot = parseExperienceRights({ ...rights(), references: [reference] });
  expect(() => requireUnexpiredExperienceRights(snapshot, Date.parse("2026-10-23T00:00:00.123Z"))).not.toThrow();
  expect(() => requireUnexpiredExperienceRights(snapshot, Date.parse("2026-10-23T00:00:00.124Z"))).toThrow(/expired/);
});

it("refuses an unavailable or fractional observation clock instead of inferring reference permission", () => {
  for (const now of [NaN, Infinity, -Infinity, 1.5]) expect(() => requireUnexpiredExperienceRights(parseExperienceRights(rights()), now)).toThrow(/local time/);
});
