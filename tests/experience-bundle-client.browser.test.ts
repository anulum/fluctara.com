// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Dedicated portable experience source qualification
import { beforeEach, expect, it } from "vitest";
import { commands } from "vitest/browser";
import { ExperienceBundles } from "../src/lib/experience-bundle-client";
import { readExperienceArchive } from "../src/lib/experience-bundle-archive";
import { StudioAudioExports } from "../src/lib/studio-export-client";
import type { StudioAudioExportJob } from "../src/lib/studio-export-contract";
import { studioProjects } from "../src/lib/studio-projects";
let owner = "";
beforeEach(async () => { owner = (await commands.selectCymaticsAccount(0)).id; });
const signal = () => new AbortController().signal;

/** Observe only actual persisted native jobs within the original fifteen-second completion budget. */
async function completed(api: StudioAudioExports, initial: StudioAudioExportJob): Promise<StudioAudioExportJob> {
  const deadline = performance.now() + 15000;
  let job = initial;
  while (job.state === "queued" || job.state === "running") {
    if (performance.now() >= deadline) throw new Error("Actual export did not complete within its original test budget");
    await new Promise(resolve => setTimeout(resolve, 50));
    job = await api.read(initial.operation_id, signal());
  }
  expect(job.state).toBe("succeeded"); return job;
}

it("takes actual owned native output to a verified file and independent matching native project", async () => {
  const bundles = new ExperienceBundles(owner), exports = new StudioAudioExports(owner);
  const capabilities = await bundles.capabilities(signal());
  expect(capabilities.export_enabled).toBe(true); expect(capabilities.import_enabled).toBe(true);
  const choices = await bundles.references(signal()); expect(choices.references).toHaveLength(7);
  expect((await bundles.references(signal(), JSON.stringify(["zz", "zz"]))).references).toEqual([]);
  const original = await studioProjects.save({ schema_version: "fluctara.studio-project.v1", title: "Private original native browser experience",
    settings: { generator_schema: "audio-generators.v1", generator: "binaural", parameters: { duration_s: 0.2 } }, source_refs: [] }, crypto.randomUUID(), null, signal());
  const quality = { format: "wav" as const, bit_depth: 24 as const, cycles: 1 };
  const job = await completed(exports, await exports.submit(original, quality, crypto.randomUUID(), signal()));
  expect(job.receipt).not.toBeNull();
  const file = await bundles.export(job.operation_id, "private", [], signal());
  const opened = await readExperienceArchive(file, capabilities.trusted_keys, signal());
  expect(opened.portable.sha256).toBe(original.sha256);
  expect(opened.receipt.canonical_pcm_sha256).toBe(job.receipt!.canonical_pcm_sha256);
  const key = "experience-import:" + opened.envelope_sha256;
  const saved = await bundles.import(file, key, signal());
  expect(saved.project_id).not.toBe(original.project_id); expect(saved.sha256).toBe(original.sha256);
  expect(await bundles.import(file, key, signal())).toEqual(saved);
  const rerendered = await completed(exports, await exports.submit(saved, quality, crypto.randomUUID(), signal()));
  expect(rerendered.receipt?.canonical_pcm_sha256).toBe(job.receipt!.canonical_pcm_sha256);
  const teaching = await bundles.export(job.operation_id, "teaching", [], signal());
  const redacted = await readExperienceArchive(teaching, capabilities.trusted_keys, signal());
  expect(redacted.content.title).toBe("Teaching experience"); expect(redacted.receipt.canonical_pcm_sha256).toBe(opened.receipt.canonical_pcm_sha256);
  await expect(bundles.import(teaching, key, signal())).rejects.toMatchObject({ status: 409 });
  const corrupt = new Uint8Array(await file.arrayBuffer()); corrupt[0] ^= 1;
  await expect(bundles.import(new Blob([corrupt]), crypto.randomUUID(), signal())).rejects.toMatchObject({ status: 422 });
  await commands.selectCymaticsAccount(1);
  await expect(bundles.import(file, crypto.randomUUID(), signal())).rejects.toMatchObject({ status: 409 });
}, 40000);

it("rejects invalid or cancelled intentions without inventing provider success", async () => {
  const api = new ExperienceBundles(owner), controller = new AbortController(); controller.abort();
  await expect(api.capabilities(controller.signal)).rejects.toThrow();
  await expect(api.export("invalid", "private", [], signal())).rejects.toThrow(/identity/);
  await expect(api.import(new Blob(), crypto.randomUUID(), signal())).rejects.toThrow(/whole-file/);
  await expect(api.export("0".repeat(32), "private", [], signal())).rejects.toMatchObject({ status: 404 });
  await expect(api.references(signal(), "invalid cursor")).rejects.toMatchObject({ status: 422 });
});
