// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Dedicated portable experience source qualification
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import vectorText from "./fixtures/experience-bundles.json?raw";
import { readExperienceArchive } from "../src/lib/experience-bundle-archive";
const vectors: { archives: { pins: Record<string, string>; archive_b64: string; project_json: string; receipt_json: string; rights_json: string; format: string; projection: string }[]; invalid_archives: { case: string; pins: Record<string, string>; archive_b64: string }[] } = JSON.parse(vectorText);
/** Restore native original signed archive bytes, with no JavaScript producer or signature substitute. */
function original(encoded: string): Blob { return new Blob([Uint8Array.from(atob(encoded), character => character.charCodeAt(0))], { type: "application/zip" }); }
it.each(vectors.archives)("reassembles archive %# ($format / $projection) and rejects incomplete transfers", async row => {
  const originalFile = original(row.archive_b64);
  const project = JSON.parse(row.project_json);
  const receipt = JSON.parse(row.receipt_json);
  const cuts = await fc.sample(fc.integer({ min: 1, max: originalFile.size - 1 }), { seed: originalFile.size, numRuns: 3 });
  for (const cut of [1, ...cuts, originalFile.size - 1]) {
    const prefix = originalFile.slice(0, cut);
    const restored = new Blob([prefix, originalFile.slice(cut)], { type: originalFile.type });
    const archive = await readExperienceArchive(restored, row.pins, new AbortController().signal);
    expect(archive.portable).toEqual(project);
    expect(archive.receipt).toEqual(receipt);
    await expect(readExperienceArchive(prefix, row.pins, new AbortController().signal)).rejects.toThrow();
  }
});

describe("actual browser verifies native signed portable bytes offline", () => {
  it("opens every native original profile without network or automatic media output", async () => {
    for (const row of vectors.archives) {
      const file = original(row.archive_b64), archive = await readExperienceArchive(file, row.pins, new AbortController().signal);
      expect(archive.source).toBe(file); expect(archive.portable).toEqual(JSON.parse(row.project_json));
      expect(archive.receipt).toEqual(JSON.parse(row.receipt_json)); expect(archive.rights).toEqual(JSON.parse(row.rights_json));
      expect(archive.manifest.projection).toBe(row.projection);
      expect(archive.media.size).toBe(row.format === "audiovisual" ? 5 : 1);
    }
  });
  it("refuses changed bytes, untrusted pins, truncation and prior cancellation", async () => {
    const row = vectors.archives[0], file = original(row.archive_b64), controller = new AbortController();
    await expect(readExperienceArchive(file, {}, controller.signal)).rejects.toThrow(/not trusted/);
    const raw = new Uint8Array(await file.arrayBuffer()); raw[0] ^= 1;
    await expect(readExperienceArchive(new Blob([raw]), row.pins, controller.signal)).rejects.toThrow(/local identity/);
    await expect(readExperienceArchive(file.slice(0, file.size - 1), row.pins, controller.signal)).rejects.toThrow();
    controller.abort(); await expect(readExperienceArchive(file, row.pins, controller.signal)).rejects.toThrow();
    await expect(readExperienceArchive(new Blob(), row.pins, new AbortController().signal)).rejects.toThrow(/whole-file/);
  });
  it("refuses native signed noncanonical metadata, project substitution and invented provenance", async () => {
    for (const row of vectors.invalid_archives) await expect(readExperienceArchive(original(row.archive_b64), row.pins, new AbortController().signal), row.case).rejects.toThrow();
  });
  it("refuses concrete truncated, hidden, mismatched and oversized ZIP regions", async () => {
    const row = vectors.archives[0], file = original(row.archive_b64), bytes = new Uint8Array(await file.arrayBuffer());
    const view = new DataView(bytes.buffer), directory = view.getUint32(bytes.length - 6, true), manifestSize = view.getUint32(directory + 24, true);
    for (const name of ["range", "manifest-directory", "descriptor", "hash", "role-count", "central-identity", "hidden-gap", "directory-padding"]) {
      let raw = bytes.slice(), edited = new DataView(raw.buffer);
      if (name === "range") { edited.setUint32(raw.length - 6, raw.length - 30, true); edited.setUint32(raw.length - 10, 8, true); }
      if (name === "manifest-directory") raw[directory] ^= 1;
      if (name === "descriptor") raw[43 + manifestSize + 4] ^= 1;
      if (name === "hash") {
        let cursor = directory;
        while (new TextDecoder().decode(raw.slice(cursor + 46, cursor + 46 + edited.getUint16(cursor + 28, true))) !== "audio.wav") cursor += 46 + edited.getUint16(cursor + 28, true);
        const local = edited.getUint32(cursor + 42, true); raw[local + 30 + "audio.wav".length] ^= 1;
      }
      if (name === "role-count") { edited.setUint16(raw.length - 14, 10, true); edited.setUint16(raw.length - 12, 10, true); }
      if (name === "central-identity") raw[directory + 38] ^= 1;
      if (name === "hidden-gap" || name === "directory-padding") {
        const at = name === "hidden-gap" ? directory : raw.length - 22;
        const expanded = new Uint8Array(raw.length + 1); expanded.set(raw.slice(0, at)); expanded.set(raw.slice(at), at + 1); raw = expanded; edited = new DataView(raw.buffer);
        if (name === "hidden-gap") edited.setUint32(raw.length - 6, directory + 1, true);
        else edited.setUint32(raw.length - 10, view.getUint32(bytes.length - 10, true) + 1, true);
      }
      await expect(readExperienceArchive(new Blob([raw.buffer]), row.pins, new AbortController().signal), name).rejects.toThrow();
    }
    const oversized = new Blob(Array.from({ length: Math.ceil(258 * 2 ** 20 / file.size) + 1 }, () => file));
    await expect(readExperienceArchive(oversized, row.pins, new AbortController().signal)).rejects.toThrow(/whole-file/);
  });
});
