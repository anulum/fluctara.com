// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Dedicated portable experience source qualification
import { ExperienceBundles, type ExperienceCapabilities } from "../src/lib/experience-bundle-client";
import { readExperienceArchive, type ExperienceArchive } from "../src/lib/experience-bundle-archive";
import { StudioAudioExports } from "../src/lib/studio-export-client";
import { parseStudioExportSettings, type StudioAudioExportJob, type StudioAudioExportReceipt } from "../src/lib/studio-export-contract";
import { studioProjects } from "../src/lib/studio-projects";
import { HANGING_STEP_MS } from "../config/test/limits";
/** Actual native HTTP output, reusable immutable bytes and independently verified local metadata. */
export interface ExperienceBrowserFixture {
  /** Exact disposable authenticated principal. */
  readonly owner: string;
  /** Account-bound actual HTTP SDK. */
  readonly api: ExperienceBundles;
  /** Observed operator state and independent issuer pins. */
  readonly capabilities: ExperienceCapabilities;
  /** Genuine completed original native job. */
  readonly job: StudioAudioExportJob & { readonly state: "succeeded"; readonly receipt: StudioAudioExportReceipt };
  /** Whole private file returned by the actual authenticated export API. */
  readonly file: Blob;
  /** Independently verified original file observations. */
  readonly archive: ExperienceArchive;
}
/** Complete an original native job independently of file-purpose signing availability. */
export async function nativeExperienceJob(owner: string, options: { title?: string; duration_s?: number; bit_depth?: 16 | 24 | 32; format?: "wav" | "flac" | "mp3" | "audiovisual" } = {}): Promise<Omit<ExperienceBrowserFixture, "file" | "archive">> {
  const signal = () => new AbortController().signal;
  const api = new ExperienceBundles(owner), exports = new StudioAudioExports(owner);
  const capabilities = await api.capabilities(signal());
  const saved = await studioProjects.save({ schema_version: "fluctara.studio-project.v1", title: options.title ?? "Private original local workspace",
    settings: { generator_schema: "audio-generators.v1", generator: "binaural", parameters: { duration_s: options.duration_s ?? 4 } }, source_refs: [] }, crypto.randomUUID(), null, signal());
  const quality = parseStudioExportSettings({ format: options.format ?? "wav", bit_depth: options.bit_depth ?? 24, cycles: 1,
    ...(options.format === "audiovisual" ? { video: { width: 640, height: 360, frame_rate: { numerator: 30000, denominator: 1001 }, scenes: [{ start_audio_frame: 0, figure: "spiral-right", seed: 42 }] } } : {}),
  });
  let job = await exports.submit(saved, quality, crypto.randomUUID(), signal());
  const deadline = performance.now() + HANGING_STEP_MS;
  while (job.state === "queued" || job.state === "running") {
    if (performance.now() >= deadline) throw new Error("Actual native fixture did not end");
    await new Promise(resolve => setTimeout(resolve, 50)); job = await exports.read(job.operation_id, signal());
  }
  if (job.state !== "succeeded" || !job.receipt) throw new Error("The actual native fixture did not produce completed original media");
  return { owner, api, capabilities, job: { ...job, state: "succeeded", receipt: job.receipt } };
}
/** Create a real owned native file with enough original duration to observe manual playback custody. */
export async function nativeExperience(owner: string): Promise<ExperienceBrowserFixture> {
  const original = await nativeExperienceJob(owner);
  const { api, capabilities, job } = original;
  const signal = () => new AbortController().signal;
  const file = await api.export(job.operation_id, "private", [], signal());
  const archive = await readExperienceArchive(file, capabilities.trusted_keys, signal());
  return { ...original, file, archive };
}
