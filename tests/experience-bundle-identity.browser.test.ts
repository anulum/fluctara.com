// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Independent browser issuer trust and retained-key qualification
import { afterEach, expect, it } from "vitest";
import vectorText from "./fixtures/experience-bundles.json?raw";
import { parseExperienceKeys, retainedExperienceKeys, retainExperienceKeys, verifyExperienceManifest } from "../src/lib/experience-bundle-identity";
import { parseSignedExperienceManifest, type SignedExperienceManifest } from "../src/lib/experience-bundle-contract";
import { experienceSha256 } from "../src/lib/experience-bundle-wire";
const vectors: { archives: { pins: Record<string, string>; archive_b64: string }[] } = JSON.parse(vectorText);
const cache = "fluctara.experience-issuer-pins.v1";
/** Inspect the original native stored ZIP directory to locate its signed first member. */
function original(): SignedExperienceManifest {
  const bytes = Uint8Array.from(atob(vectors.archives[0].archive_b64), character => character.charCodeAt(0)), view = new DataView(bytes.buffer);
  const directory = view.getUint32(bytes.length - 6, true), size = view.getUint32(directory + 24, true);
  return parseSignedExperienceManifest(JSON.parse(new TextDecoder().decode(bytes.slice(43, 43 + size))));
}
afterEach(() => { localStorage.removeItem(cache); });

it("retains only independent bounded public pins and refuses corrupt or oversized retained configuration", () => {
  expect(retainedExperienceKeys()).toEqual({});
  const pins = parseExperienceKeys(vectors.archives[0].pins);
  expect(Object.isFrozen(pins)).toBe(true);
  retainExperienceKeys(pins); expect(retainedExperienceKeys()).toEqual(pins);
  for (const invalid of [null, [], "keys", Object.fromEntries(Array.from({ length: 17 }, (_, i) => ["key-" + i, Object.values(pins)[0]])), { issuer: "x".repeat(17000) }, { "invalid key": Object.values(pins)[0] }, { issuer: "short" }]) expect(() => parseExperienceKeys(invalid)).toThrow();
  localStorage.setItem(cache, "x".repeat(16385)); expect(() => retainedExperienceKeys()).toThrow(/Retained/);
  localStorage.setItem(cache, "{"); expect(() => retainedExperienceKeys()).toThrow();
});

it("verifies the original native Ed25519 signature and refuses substitution without enrolling a file's key", async () => {
  const envelope = original(), pins = vectors.archives[0].pins, signal = new AbortController().signal;
  expect((await verifyExperienceManifest(envelope, pins, signal)).envelope).toEqual(envelope);
  await expect(verifyExperienceManifest(envelope, {}, signal)).rejects.toThrow(/not trusted/);
  await expect(verifyExperienceManifest(envelope, { [envelope.signature.key_id]: btoa("z".repeat(32)) }, signal)).rejects.toThrow(/not trusted/);
  const signature = Uint8Array.from(atob(envelope.signature.signature_b64), character => character.charCodeAt(0)); signature[0] ^= 1;
  await expect(verifyExperienceManifest({ ...envelope, signature: { ...envelope.signature, signature_b64: btoa(String.fromCharCode(...signature)) } }, pins, signal)).rejects.toThrow(/signature is invalid/);
  const controller = new AbortController(); controller.abort();
  await expect(verifyExperienceManifest(envelope, pins, controller.signal)).rejects.toThrow();
  expect(retainedExperienceKeys()).toEqual({});
});

it("refuses unsigned digest substitutions, noncanonical content and inconsistent projections before exposing metadata", async () => {
  const envelope = original(), pins = vectors.archives[0].pins, signal = new AbortController().signal;
  await expect(verifyExperienceManifest({ ...envelope, sha256: "0".repeat(64) }, pins, signal)).rejects.toThrow();
  await expect(verifyExperienceManifest({ ...envelope, signature: { ...envelope.signature, signed_sha256: "0".repeat(64) } }, pins, signal)).rejects.toThrow();
  for (const content_json of [JSON.stringify(JSON.parse(envelope.content_json), null, 2), envelope.content_json.replace('"projection":"private"', '"projection":"teaching"'), envelope.content_json.replace(/\.123456Z/, ".000000Z")]) {
    const sha256 = await experienceSha256(new TextEncoder().encode(content_json).buffer);
    await expect(verifyExperienceManifest({ ...envelope, content_json, sha256, signature: { ...envelope.signature, signed_sha256: sha256 } }, pins, signal)).rejects.toThrow();
  }
});
