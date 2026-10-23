// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Portable experience signed manifest wire
import { experienceBase64, experienceCount, experienceDigest, experienceIdentifier, experienceRecord, experienceUtcTime } from "./experience-bundle-wire";
/** Authored file-only refusal whose fixed text may be shown without exposing runtime exceptions. */
export class ExperienceFileRefusal extends Error {
  /** Safe classification, independent of uploaded text or private identifiers. */
  readonly code: "unsupported" | "assets";
  /** Explain an unsupported reader profile or incomplete fixed-role file. */
  constructor(code: "unsupported" | "assets") {
    super(code === "unsupported" ? "Unsupported experience file version or ZIP layout. Keep the original file and use a compatible reader." : "The experience file has missing or unsupported media roles, metadata assets or excessive total bytes. Keep the complete original ZIP.");
    this.code = code;
  }
}
/** Whole archive ceiling including ZIP overhead. */
export const MAX_EXPERIENCE_BYTES = 258 * 2 ** 20;
/** Separate ceiling for every metadata member and signed envelope. */
export const MAX_EXPERIENCE_METADATA_BYTES = 256 * 2 ** 10;
/** Explicit working or text-redacted teaching projection. */
export type ExperienceProjection = "private" | "teaching";
/** Closed portable names: no paths, paid-file bodies or executable members. */
export const EXPERIENCE_FILES = ["project.json", "receipt.json", "rights.json", "README.txt", "audio.wav", "audio.flac", "audio.mp3", "master.nut", "upload.mp4", "preview.mp4", "poster.png"] as const;
/** One fixed supported file role. */
export type ExperienceFilename = typeof EXPERIENCE_FILES[number];
/** All required metadata roles. */
export const EXPERIENCE_METADATA: readonly ExperienceFilename[] = ["project.json", "receipt.json", "rights.json", "README.txt"];
/** The original five AV media roles, excluding old private delivery/review text. */
export const EXPERIENCE_AV: readonly ExperienceFilename[] = ["master.nut", "upload.mp4", "preview.mp4", "poster.png", "audio.wav"];
/** One complete exact byte identity. */
export interface ExperienceFile {
  /** Safe fixed role. */
  readonly file: ExperienceFilename;
  /** Complete stored byte count. */
  readonly byte_length: number;
  /** Complete member SHA-256. */
  readonly sha256: string;
}
/** Signed canonical payload; source rights remain a separate original authority. */
export interface ExperienceManifest {
  /** Explicit file projection. */
  readonly projection: ExperienceProjection;
  /** Issuer's absolute generation time. */
  readonly issued_at: string;
  /** Project content identity. */
  readonly project_sha256: string;
  /** Ordered complete role set. */
  readonly files: readonly ExperienceFile[];
}
/** Detached signature over the SHA-256 bytes, requiring a separate issuer pin. */
export interface ExperienceSignature {
  /** Supported platform signature algorithm. */
  readonly algorithm: "ed25519";
  /** Separate configured issuer key identifier. */
  readonly key_id: string;
  /** Embedded key compared with the independently retained pin. */
  readonly public_key_b64: string;
  /** Exact Ed25519 signature. */
  readonly signature_b64: string;
  /** Manifest content digest signed by the key. */
  readonly signed_sha256: string;
}
/** Exact outer wire envelope, never automatically trusted. */
export interface SignedExperienceManifest {
  /** Supported retained reader version. */
  readonly schema_version: "fluctara.experience-bundle.v1";
  /** Same projection as the inner payload. */
  readonly projection: ExperienceProjection;
  /** Original canonical text; never rewritten for hashing. */
  readonly content_json: string;
  /** SHA-256 of exact UTF-8 content_json. */
  readonly sha256: string;
  /** Actual detached signature. */
  readonly signature: ExperienceSignature;
}
/** Decode one deliberate projection without defaulting unknown future states. */
export function parseExperienceProjection(value: unknown): ExperienceProjection {
  if (value !== "private" && value !== "teaching") throw new Error("Unsupported experience projection.");
  return value;
}
/** Decode fixed-role signed metadata and require exactly one complete media family. */
export function parseExperienceManifest(value: unknown): ExperienceManifest {
  const row = experienceRecord(value, ["projection", "issued_at", "project_sha256", "files"]);
  if (!Array.isArray(row.files) || row.files.length > 9) throw new Error("Experience file set is unsupported.");
  const files = row.files.map((value): ExperienceFile => {
    const item = experienceRecord(value, ["file", "byte_length", "sha256"]);
    if (typeof item.file !== "string" || !EXPERIENCE_FILES.includes(item.file as ExperienceFilename)) throw new Error("Unsupported experience file role.");
    const file = item.file as ExperienceFilename;
    return { file, byte_length: experienceCount(item.byte_length, 1, EXPERIENCE_METADATA.includes(file) ? MAX_EXPERIENCE_METADATA_BYTES : 256 * 2 ** 20), sha256: experienceDigest(item.sha256) };
  });
  const names = files.map(item => item.file), media = names.filter(name => !EXPERIENCE_METADATA.includes(name));
  if (names.some((name, index) => index > 0 && names[index - 1] >= name) || EXPERIENCE_METADATA.some(name => !names.includes(name)) || !(media.length === 1 && ["audio.wav", "audio.flac", "audio.mp3"].includes(media[0]) || media.length === 5 && EXPERIENCE_AV.every(name => media.includes(name))) || files.reduce((sum, item) => sum + item.byte_length, 0) > MAX_EXPERIENCE_BYTES) throw new ExperienceFileRefusal("assets");
  return { projection: parseExperienceProjection(row.projection), issued_at: experienceUtcTime(row.issued_at), project_sha256: experienceDigest(row.project_sha256), files };
}
/** Parse the exact bounded signed envelope; identity verification remains separate. */
export function parseSignedExperienceManifest(value: unknown): SignedExperienceManifest {
  const row = experienceRecord(value, ["schema_version", "projection", "content_json", "sha256", "signature"]);
  if (row.schema_version !== "fluctara.experience-bundle.v1") throw new ExperienceFileRefusal("unsupported");
  if (typeof row.content_json !== "string" || !row.content_json || new TextEncoder().encode(row.content_json).length > 65536) throw new Error("Unsupported signed experience manifest.");
  const signature = experienceRecord(row.signature, ["algorithm", "key_id", "public_key_b64", "signature_b64", "signed_sha256"]);
  if (signature.algorithm !== "ed25519" || typeof signature.public_key_b64 !== "string" || typeof signature.signature_b64 !== "string") throw new Error("Unsupported experience signature.");
  experienceBase64(signature.public_key_b64, 32); experienceBase64(signature.signature_b64, 64);
  return { schema_version: row.schema_version, projection: parseExperienceProjection(row.projection), content_json: row.content_json, sha256: experienceDigest(row.sha256), signature: { algorithm: "ed25519", key_id: experienceIdentifier(signature.key_id), public_key_b64: signature.public_key_b64, signature_b64: signature.signature_b64, signed_sha256: experienceDigest(signature.signed_sha256) } };
}
