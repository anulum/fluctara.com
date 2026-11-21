// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Portable source rights and token-free purchase companions
import { parseExperienceProjection, type ExperienceProjection } from "./experience-bundle-contract";
import { experienceCount, experienceDigest, experienceIdentifier, experienceRecord, experienceUtcTime } from "./experience-bundle-wire";
import { studioCanonicalObject } from "./studio-export-digest";
import { parseWorkspaceReference, type WorkspaceReference } from "./workspace-reference";
/** Exact paid asset metadata; no URL, account, bearer token or asset body. */
export interface ExperiencePurchaseAsset {
  /** Original purchased member identifier. */
  readonly asset_id: string;
  /** Original immutable paid bytes' digest. */
  readonly artifact_sha256: string;
  /** Exact complete original byte count. */
  readonly byte_length: number;
  /** Original media type. */
  readonly media_type: string;
}
/** Pointer to existing workspace material; the owner's resolver checks it before import. */
export interface WorkspaceExperienceReference {
  /** Existing workspace source/project/render namespace. */
  readonly kind: "workspace";
  /** Exact owner/lifecycle/digest checked by the existing resolver. */
  readonly reference: WorkspaceReference;
}
/** Safe companion pointer requiring its original authority before import. */
export type ExperienceReference = WorkspaceExperienceReference | {
  /** Purchased assets remain references, never copied media. */
  readonly kind: "purchase";
  /** Original account-claimed purchase. */
  readonly purchase_id: string;
  /** Exact original member. */
  readonly asset: ExperiencePurchaseAsset;
  /** Original accepted licence version, not today's policy replacement. */
  readonly media_licence_version: string;
  /** Original access window, separate from a previously downloaded file's lifetime. */
  readonly expires_at: string;
};
/** Explicit export selectors; the server supplies all purchase authority. */
export type ExperienceReferenceSelection = WorkspaceExperienceReference | {
  /** Existing purchase selection. */
  readonly kind: "purchase";
  /** Account-claimed original purchase. */
  readonly purchase_id: string;
  /** Exact immutable purchased member. */
  readonly asset_id: string;
};
/** Supported signed claim classifications for portable experiences. */
export type ExperienceClaimClassification = "exploratory" | "cultural";
/** Original synthesis provenance, separate from optional metadata companions. */
export interface ExperienceRights {
  /** Supported rights version. */
  readonly schema_version: "fluctara.experience-rights.v1";
  /** Explicit private/teaching projection. */
  readonly projection: ExperienceProjection;
  /** Describes bundled generated media, not companion execution. */
  readonly source_class: "original_synthesis";
  /** No software licence is asserted for paid media. */
  readonly source_licence: "no_external_source_material";
  /** References were not mixed into the media and convey no new permission. */
  readonly reference_use: "metadata_only_no_execution_grant";
  /** Optional signed claim classification; omitted in original six-key v1 archives. */
  readonly claim_classification?: ExperienceClaimClassification;
  /** Token-free original authority snapshots. */
  readonly references: readonly ExperienceReference[];
}
/** Decode one deliberate claim classification without defaulting unknown strings. */
export function parseExperienceClaimClassification(value: unknown): ExperienceClaimClassification {
  if (value !== "exploratory" && value !== "cultural") throw new Error("Unsupported experience claim classification.");
  return value;
}
/** Decode one strict safe reference without accepting a caller's entitlement claim. */
export function parseExperienceReference(value: unknown): ExperienceReference {
  if (!value || typeof value !== "object" || !("kind" in value)) throw new Error("Invalid experience reference.");
  if (value.kind === "workspace") {
    const row = experienceRecord(value, ["kind", "reference"]);
    return { kind: "workspace", reference: parseWorkspaceReference(row.reference) };
  }
  const row = experienceRecord(value, ["kind", "purchase_id", "asset", "media_licence_version", "expires_at"]);
  const asset = experienceRecord(row.asset, ["asset_id", "artifact_sha256", "byte_length", "media_type"]);
  if (row.kind !== "purchase" || typeof row.media_licence_version !== "string" || !/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(row.media_licence_version) || typeof asset.media_type !== "string" || Array.from(asset.media_type).length < 3 || Array.from(asset.media_type).length > 128) throw new Error("Unsupported experience purchase reference.");
  return { kind: "purchase", purchase_id: experienceIdentifier(row.purchase_id), asset: { asset_id: experienceIdentifier(asset.asset_id), artifact_sha256: experienceDigest(asset.artifact_sha256), byte_length: experienceCount(asset.byte_length, 1, Number.MAX_SAFE_INTEGER), media_type: asset.media_type }, media_licence_version: row.media_licence_version, expires_at: experienceUtcTime(row.expires_at) };
}
/** Decode exact reference-only rights; teaching must not disclose private identifiers. */
export function parseExperienceRights(value: unknown): ExperienceRights {
  const hasClaim = Boolean(value && typeof value === "object" && Object.hasOwn(value, "claim_classification"));
  const row = experienceRecord(value, hasClaim ? ["schema_version", "projection", "source_class", "source_licence", "reference_use", "claim_classification", "references"] : ["schema_version", "projection", "source_class", "source_licence", "reference_use", "references"]);
  if (row.schema_version !== "fluctara.experience-rights.v1" || row.source_class !== "original_synthesis" || row.source_licence !== "no_external_source_material" || row.reference_use !== "metadata_only_no_execution_grant" || !Array.isArray(row.references) || row.references.length > 32) throw new Error("Unsupported experience rights.");
  const projection = parseExperienceProjection(row.projection), references = row.references.map(parseExperienceReference);
  const identities = references.map(item => JSON.stringify(item));
  if (projection === "teaching" && references.length || new Set(identities).size !== identities.length) throw new Error("Experience references cannot repeat or appear in teaching files.");
  const base: ExperienceRights = { schema_version: row.schema_version, projection, source_class: row.source_class, source_licence: row.source_licence, reference_use: row.reference_use, references };
  return hasClaim ? { ...base, claim_classification: parseExperienceClaimClassification(row.claim_classification) } : base;
}
/** Refuse expired snapshots using exact reference microseconds and the observed whole-millisecond clock.
 * Local time cannot establish fresh offline revocation knowledge or a new grant.
 */
export function requireUnexpiredExperienceRights(rights: ExperienceRights, now: number): void {
  if (!Number.isSafeInteger(now)) throw new Error("Experience local time is unavailable.");
  const observed = BigInt(now) * BigInt(1000);
  const expired = rights.references.some(item => {
    if (item.kind !== "purchase") return false;
    const utc = experienceUtcTime(item.expires_at), fraction = /\.(\d{6})Z$/.exec(utc);
    const remaining = fraction ? fraction[1].slice(3) : "0";
    return BigInt(Date.parse(utc)) * BigInt(1000) + BigInt(remaining) <= observed;
  });
  if (expired) throw new Error("Experience purchase reference access has expired. Existing downloaded purchased files remain separate.");
}

/** Encode validated rights exactly as the native producer's compact sorted metadata. */
export function canonicalExperienceRights(rights: ExperienceRights): string {
  const object = studioCanonicalObject;
  const references = rights.references.map(reference => reference.kind === "workspace" ? object({ kind: JSON.stringify(reference.kind), reference: object(Object.fromEntries(Object.entries(reference.reference).map(([key, value]) => [key, JSON.stringify(value)]))) }) : object({ kind: JSON.stringify(reference.kind), purchase_id: JSON.stringify(reference.purchase_id), media_licence_version: JSON.stringify(reference.media_licence_version), expires_at: JSON.stringify(reference.expires_at), asset: object(Object.fromEntries(Object.entries(reference.asset).map(([key, value]) => [key, JSON.stringify(value)]))) }));
  return object({ schema_version: JSON.stringify(rights.schema_version), projection: JSON.stringify(rights.projection), source_class: JSON.stringify(rights.source_class), source_licence: JSON.stringify(rights.source_licence), reference_use: JSON.stringify(rights.reference_use), ...(rights.claim_classification === undefined ? {} : { claim_classification: JSON.stringify(rights.claim_classification) }), references: `[${references.join(",")}]` });
}
