// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Dedicated portable experience source qualification
import { describe, expect, it } from "vitest";
import { EXPERIENCE_METADATA, EXPERIENCE_AV, MAX_EXPERIENCE_BYTES, parseExperienceProjection, parseExperienceManifest, parseSignedExperienceManifest } from "../src/lib/experience-bundle-contract";

/** Form closed role declarations; these opaque digests do not qualify codecs or signatures. */
function manifest(media = ["audio.wav"]) {
  return { projection: "private", issued_at: "2026-10-22T12:00:00Z", project_sha256: "a".repeat(64), files: [...EXPERIENCE_METADATA, ...media].sort().map(file => ({ file, byte_length: 1, sha256: "b".repeat(64) })) };
}
/** Isolate outer structural reading from the separate real Ed25519 verifier. */
function envelope() {
  return { schema_version: "fluctara.experience-bundle.v1", projection: "private", content_json: "{}", sha256: "a".repeat(64), signature: { algorithm: "ed25519", key_id: "fixture", public_key_b64: btoa("a".repeat(32)), signature_b64: btoa("b".repeat(64)), signed_sha256: "a".repeat(64) } };
}
describe("closed portable manifest wire before cryptographic verification", () => {
  it("retains explicit projections and complete ordered audio and AV declarations", () => {
    expect(parseExperienceProjection("private")).toBe("private"); expect(parseExperienceProjection("teaching")).toBe("teaching");
    expect(() => parseExperienceProjection("future")).toThrow();
    for (const media of [["audio.wav"], ["audio.flac"], ["audio.mp3"], [...EXPERIENCE_AV]]) {
      const row = manifest(media); expect(parseExperienceManifest(row)).toEqual(row);
    }
    const offset = { ...manifest(), issued_at: "2026-10-22T13:00:00+01:00" };
    expect(parseExperienceManifest(offset).issued_at).toBe("2026-10-22T12:00:00Z");
  });
  it("refuses incomplete, duplicate, reordered, excessive and unknown roles", () => {
    for (const files of [null, Array(10).fill(manifest().files[0]), manifest().files.slice(1), [...manifest().files].reverse(), [...manifest().files, manifest().files[0]], manifest(["audio.wav", "audio.flac"]).files, manifest(["master.nut"]).files, manifest(["../private"]).files]) expect(() => parseExperienceManifest({ ...manifest(), files })).toThrow();
    for (const file of [1, null, "unknown"] ) expect(() => parseExperienceManifest({ ...manifest(), files: [{ file, byte_length: 1, sha256: "a".repeat(64) }] })).toThrow();
    for (const file of ["audio.wav", "project.json"]) expect(() => parseExperienceManifest({ ...manifest(), files: manifest().files.map(item => item.file === file ? { ...item, byte_length: 256 * 2**20 + 1 } : item) })).toThrow();
    const excessive = manifest([...EXPERIENCE_AV]);
    excessive.files = excessive.files.map(item => ({ ...item, byte_length: EXPERIENCE_METADATA.includes(item.file as typeof EXPERIENCE_METADATA[number]) ? 1 : 256 * 2**20 }));
    expect(excessive.files.reduce((n, row) => n + row.byte_length, 0)).toBeGreaterThan(MAX_EXPERIENCE_BYTES);
    expect(() => parseExperienceManifest(excessive)).toThrow(/total bytes/);
  });
  it("retains exact content text but refuses unsupported or unbounded envelopes", () => {
    expect(parseSignedExperienceManifest(envelope())).toEqual(envelope());
    for (const patch of [{ schema_version: "future" }, { content_json: 3 }, { content_json: "" }, { content_json: "é".repeat(32769) }]) expect(() => parseSignedExperienceManifest({ ...envelope(), ...patch })).toThrow();
    for (const patch of [{ algorithm: "rsa" }, { public_key_b64: 3 }, { signature_b64: 3 }, { signature_b64: "invalid" }, { public_key_b64: "invalid" }, { key_id: "" }, { signed_sha256: "X".repeat(64) }]) expect(() => parseSignedExperienceManifest({ ...envelope(), signature: { ...envelope().signature, ...patch } })).toThrow();
  });
});
