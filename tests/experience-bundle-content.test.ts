// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Dedicated portable experience source qualification
import { describe, expect, it } from "vitest";
import vectorText from "./fixtures/experience-bundles.json?raw";
import { parseExperienceManifest } from "../src/lib/experience-bundle-contract";
import { canonicalExperienceReceipt, experienceExplanation, parseExperienceReceipt, verifyExperienceContent } from "../src/lib/experience-bundle-content";
import { canonicalExperienceRights, parseExperienceRights } from "../src/lib/experience-bundle-rights";
import { parseExperienceProject } from "../src/lib/experience-bundle-project";
const vectors: { archives: { project_json: string; receipt_json: string; rights_json: string; archive_b64: string; projection: string; format: string }[] } = JSON.parse(vectorText);
describe("native receipt and source metadata parity", () => {
  it("retains exact native float and sorted JSON for every format and project version", async () => {
    for (const row of vectors.archives) {
      const receipt = parseExperienceReceipt(JSON.parse(row.receipt_json)), rights = parseExperienceRights(JSON.parse(row.rights_json));
      const { portable, content } = await parseExperienceProject(JSON.parse(row.project_json));
      expect(canonicalExperienceReceipt(receipt)).toBe(row.receipt_json);
      expect(canonicalExperienceRights(rights)).toBe(row.rights_json);
      expect(experienceExplanation(rights)).toContain("metadata companions");
      expect(experienceExplanation({ ...rights, claim_classification: "cultural" })).toContain("Claim classification: cultural\n");
      expect(experienceExplanation({ ...rights, claim_classification: "exploratory" })).toContain("Claim classification: exploratory\n");
      const raw = Uint8Array.from(atob(row.archive_b64), character => character.charCodeAt(0)), view = new DataView(raw.buffer);
      const offset = view.getUint32(raw.length - 6, true), size = view.getUint32(offset + 24, true);
      const envelope = JSON.parse(new TextDecoder().decode(raw.slice(43, 43 + size)));
      const manifest = parseExperienceManifest(JSON.parse(envelope.content_json));
      verifyExperienceContent(portable, content, receipt, rights, manifest.files);
      for (const patch of [{ project_sha256: "0".repeat(64) }, { sample_rate_hz: 8000 }, { frame_count: receipt.frame_count + 1 }]) expect(() => verifyExperienceContent(portable, content, { ...receipt, ...patch }, rights, manifest.files)).toThrow();
      expect(() => verifyExperienceContent(portable, content, receipt, rights, [])).toThrow(/media roles/);
      if (row.projection === "teaching") expect(() => verifyExperienceContent(portable, { ...content, title: "Private original" }, receipt, rights, manifest.files)).toThrow(/private project labels/);
    }
  });
  it("rejects mismatched precision, renderer, observations and codec", () => {
    const row: Record<string, unknown> = JSON.parse(vectors.archives[0].receipt_json);
    const renderer: Record<string, unknown> = row.renderer as Record<string, unknown>;
    const mastering: Record<string, unknown> = row.mastering as Record<string, unknown>;
    for (const patch of [{ schema_version: "future" }, { channels: 1 }, { master_bit_depth: 16 }, { codec: "future" }, { renderer: { ...renderer, renderer: "future" } }, { mastering: { ...mastering, normalization: "peak" } }, { mastering: { ...mastering, sample_peak: "0.2" } }, { mastering: { ...mastering, sample_peak: Infinity } }, { mastering: { ...mastering, sample_peak: -0.1 } }, { renderer: { ...renderer, toolchain: null } }, { renderer: { ...renderer, toolchain: [] } }, { renderer: { ...renderer, toolchain: "future" } }, { renderer: { ...renderer, toolchain: {} } }, { renderer: { ...renderer, toolchain: Object.fromEntries(Array.from({ length: 17 }, (_, i) => [String(i), "v1"])) } }, { mastering: { ...mastering, clipped_samples: 999999 } }]) expect(() => parseExperienceReceipt({ ...row, ...patch })).toThrow();
  });
});
