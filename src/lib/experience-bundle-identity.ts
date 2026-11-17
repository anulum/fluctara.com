// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Independent issuer pins and native portable-file signature verification
import { parseExperienceManifest, parseSignedExperienceManifest, type ExperienceManifest, type SignedExperienceManifest } from "./experience-bundle-contract";
import { experienceBase64, experienceIdentifier, experienceSha256, experienceText } from "./experience-bundle-wire";
/** Separate operator-issued public verification map; contains no private or account keys. */
export type ExperienceKeys = Readonly<Record<string, string>>;
const cacheKey = "fluctara.experience-issuer-pins.v1";
/** Validate bounded independent key pins before accepting or retaining them. */
export function parseExperienceKeys(value: unknown): ExperienceKeys {
  if (!value || typeof value !== "object" || Array.isArray(value) || Object.keys(value).length > 16 || new TextEncoder().encode(JSON.stringify(value)).length > 16384) throw new Error("Experience issuer configuration is invalid.");
  const pairs = Object.entries(value).map(([key, encoded]) => {
    const value = experienceText(encoded, 44);
    experienceIdentifier(key); experienceBase64(value, 32);
    return [key, value] as const;
  });
  return Object.freeze(Object.fromEntries(pairs));
}
/** Retain only freshly received public pins; a file never populates its own trust map. */
export function retainExperienceKeys(keys: ExperienceKeys): void {
  localStorage.setItem(cacheKey, JSON.stringify(parseExperienceKeys(keys)));
}
/** Load last connected public pins for explicit offline verification. */
export function retainedExperienceKeys(): ExperienceKeys {
  const raw = localStorage.getItem(cacheKey);
  if (raw === null) return Object.freeze({});
  if (new TextEncoder().encode(raw).length > 16384) throw new Error("Retained experience issuer configuration is invalid.");
  return parseExperienceKeys(JSON.parse(raw));
}
/** Result of a successful portable-file verification. */
export interface VerifiedExperience {
  /** Signed envelope exactly as read from the file, after its signature and issuer pin were checked. */
  envelope: SignedExperienceManifest;
  /** Manifest parsed from the envelope's canonical content, whose hash the signature covers. */
  manifest: ExperienceManifest;
}
/** Verify canonical exact content, hash, signature and separately pinned issuer using WebCrypto. */
export async function verifyExperienceManifest(value: unknown, keys: ExperienceKeys, signal: AbortSignal): Promise<VerifiedExperience> {
  signal.throwIfAborted();
  const envelope = parseSignedExperienceManifest(value), pins = parseExperienceKeys(keys);
  if (!Object.hasOwn(pins, envelope.signature.key_id) || pins[envelope.signature.key_id] !== envelope.signature.public_key_b64) throw new Error("Experience issuer is not trusted. Connect to load this installation's public issuer keys.");
  const hash = await experienceSha256(new TextEncoder().encode(envelope.content_json).buffer);
  signal.throwIfAborted();
  const manifest = parseExperienceManifest(JSON.parse(envelope.content_json));
  const canonical = JSON.stringify({ files: manifest.files.map(item => ({ byte_length: item.byte_length, file: item.file, sha256: item.sha256 })), issued_at: manifest.issued_at, project_sha256: manifest.project_sha256, projection: manifest.projection });
  if (hash !== envelope.sha256 || hash !== envelope.signature.signed_sha256 || manifest.projection !== envelope.projection || canonical !== envelope.content_json || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.(?!000000)\d{6})?Z$/.test(manifest.issued_at)) throw new Error("Experience signed content does not match its canonical identity.");
  const key = await crypto.subtle.importKey("raw", experienceBase64(pins[envelope.signature.key_id], 32), "Ed25519", false, ["verify"]);
  const valid = await crypto.subtle.verify("Ed25519", key, experienceBase64(envelope.signature.signature_b64, 64), Uint8Array.from(hash.match(/../g)!, byte => parseInt(byte, 16)));
  signal.throwIfAborted();
  if (!valid) throw new Error("Experience signature is invalid.");
  return { envelope, manifest };
}
