// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Actual export response and corruption refusal
import { describe, expect, it } from "vitest";
import { parseStudioAudioExportJob, parseStudioExportSettings } from "../src/lib/studio-export-contract";
import generator from "./studio-export-generator.json";
import timeline from "./studio-export-timeline.json";
import orderingVectors from "./studio-export-digest-vectors.json";

describe("qualified actual HTTP export responses", () => {
  it.each([generator, timeline])("retains original verified content and measured receipt", async fixture => {
    const job = await parseStudioAudioExportJob(fixture);
    expect(job.state).toBe("succeeded");
    expect(job.manifest.portable.sha256).toBe(fixture.manifest.portable.sha256);
    expect(job.receipt?.artifact.artifact_sha256).toBe(fixture.receipt?.artifact.artifact_sha256);
    expect(job.receipt?.frame_count).toBe(job.manifest.frame_count);
  });

  it.each([generator, timeline])("refuses matching false job and receipt digests", async fixture => {
    const altered = structuredClone(fixture);
    altered.manifest_sha256 = "0".repeat(64);
    altered.receipt.manifest_sha256 = altered.manifest_sha256;
    await expect(parseStudioAudioExportJob(altered)).rejects.toThrow("manifest does not match its digest");
  });

  it.each(orderingVectors)("matches backend numeric and Unicode toolchain key ordering", async fixture => {
    const job = await parseStudioAudioExportJob(fixture);
    expect(job.manifest_sha256).toBe(fixture.manifest_sha256);
    expect(job.manifest.renderer.toolchain).toEqual(fixture.manifest.renderer.toolchain);
  });

  it("refuses MP3 quality that cannot retain 320 kbps at its declared rate", async () => {
    const altered = structuredClone(generator);
    altered.manifest.settings.format = "mp3";
    altered.manifest.sample_rate_hz = 8000;
    await expect(parseStudioAudioExportJob(altered)).rejects.toThrow("MP3 cannot preserve 320 kbps");
  });

  it.each([generator, timeline])("refuses extra cycles for an authored non-looping source", async fixture => {
    const altered = structuredClone(fixture);
    altered.manifest.settings.cycles = 2;
    if (altered.manifest.portable.schema_version === "fluctara.studio-export.v2") altered.manifest.frame_count *= 2;
    await expect(parseStudioAudioExportJob(altered)).rejects.toThrow("saved frame declaration");
  });

  it.each([0, 17])("refuses an out-of-contract toolchain with %i entries", async count => {
    const toolchain = Object.fromEntries(Array.from({ length: count },
      (_, index) => [`compiler-${index}`, "version"]));
    const altered = { ...generator, manifest: { ...generator.manifest,
      renderer: { ...generator.manifest.renderer, toolchain } } };
    await expect(parseStudioAudioExportJob(altered)).rejects.toThrow("Invalid export toolchain");
  });

  it.each([NaN, Infinity, -0.1, "0.25"])("refuses invalid observed sample peak %s", async peak => {
    await expect(parseStudioAudioExportJob({ ...generator, receipt: { ...generator.receipt,
      mastering: { ...generator.receipt.mastering, sample_peak: peak } } })).rejects.toThrow("mastering observation");
  });

  it.each(["queued", "running", "cancelled", "failed"])("accepts only actual %s terminal custody", async state => {
    const job = await parseStudioAudioExportJob({ ...generator, state, receipt: null,
      failure: state === "failed" ? "Studio export stopped before retaining a complete file" : null });
    expect(job.state).toBe(state);
    expect(job.receipt).toBeNull();
  });

  it.each([
    { operation_id: "foreign" }, { state: "complete" }, { cancellation_requested: "false" },
    { manifest_sha256: "url" }, { state: "queued" }, { failure: "unexpected failure" },
    { receipt: null }, { failure: "\u0000" },
  ])("refuses inconsistent job identity/state %j", async change => {
    await expect(parseStudioAudioExportJob({ ...generator, ...change })).rejects.toThrow();
  });

  it.each([
    { frame_count: generator.manifest.frame_count + 1 }, { sample_rate_hz: 48000 },
    { channels: 1 }, { revision: 0 }, { schema_version: "future" }, { project_id: "foreign" },
  ])("refuses altered frozen declaration %j", async change => {
    await expect(parseStudioAudioExportJob({ ...generator, manifest: { ...generator.manifest, ...change } })).rejects.toThrow();
  });

  it.each([
    { frame_count: 1 }, { sample_rate_hz: 48000 }, { channels: 1 }, { master_bit_depth: 16 },
    { manifest_sha256: "0".repeat(64) }, { media_type: "application/json" },
    { codec: "\u0000" }, { canonical_pcm_sha256: "url" },
  ])("refuses altered completed receipt %j", async change => {
    await expect(parseStudioAudioExportJob({ ...generator, receipt: { ...generator.receipt, ...change } })).rejects.toThrow();
  });

  it("detects actual portable content alteration before accepting output", async () => {
    await expect(parseStudioAudioExportJob({ ...timeline, manifest: { ...timeline.manifest,
      portable: { ...timeline.manifest.portable, content_json: timeline.manifest.portable.content_json.replace("Carrier composition", "Changed composition") } } })).rejects.toThrow();
  });

  it.each(["job", "manifest", "portable", "renderer", "settings", "receipt", "artifact", "mastering"])(
    "refuses unknown %s fields under the same closed backend contract", async target => {
      const value = structuredClone(generator);
      const row = target === "job" ? value : target === "manifest" ? value.manifest
        : target === "portable" ? value.manifest.portable : target === "renderer" ? value.manifest.renderer
          : target === "settings" ? value.manifest.settings : target === "receipt" ? value.receipt
            : target === "artifact" ? value.receipt.artifact : value.receipt.mastering;
      Object.assign(row, { unexpected: "unqualified" });
      await expect(parseStudioAudioExportJob(value)).rejects.toThrow("Unknown export field");
    });

  it.each([
    null, [], { format: "ogg", bit_depth: 24, cycles: 1 },
    { format: "wav", bit_depth: 24.1, cycles: 1 }, { format: "flac", bit_depth: 32, cycles: 1 },
    { format: "wav", bit_depth: 24, cycles: 0 }, { format: "wav", bit_depth: 24, cycles: 33 },
  ])("refuses unsupported quality %j", value => {
    expect(() => parseStudioExportSettings(value)).toThrow();
  });

  it.each([16, 24, 32])("retains explicitly selected WAV precision %i", bit_depth => {
    expect(parseStudioExportSettings({ format: "wav", bit_depth, cycles: 1 }).bit_depth).toBe(bit_depth);
  });
});
