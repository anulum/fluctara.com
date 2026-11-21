// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Portable project, receipt and teaching privacy consistency
import { EXPERIENCE_AV, EXPERIENCE_METADATA, type ExperienceFile } from "./experience-bundle-contract";
import { type ExperienceRights } from "./experience-bundle-rights";
import { experienceCount, experienceDigest, experienceRecord, experienceText, experienceFloat } from "./experience-bundle-wire";
import { studioCanonicalObject, studioExportSettingsJson } from "./studio-export-digest";
import { parseStudioExportSettings, type StudioAudioExportManifest, type StudioAudioExportReceipt, type StudioExportSettings } from "./studio-export-contract";
import { validateStudioVideoAudio } from "./studio-export-video-contract";
import { type PortableStudioProject, type StudioDocument } from "./studio-projects";
/** Token-free measured portable observation; no operation, saved-project or account identity. */
export interface ExperienceReceipt {
  /** Supported portable receipt version. */
  readonly schema_version: "fluctara.experience-receipt.v1";
  /** Exact projected project content identity. */
  readonly project_sha256: string;
  /** Native PCM attestation before compression. */
  readonly canonical_pcm_sha256: string;
  /** Original sample clock. */
  readonly sample_rate_hz: number;
  /** Original complete PCM frame count. */
  readonly frame_count: number;
  /** Original stereo routing. */
  readonly channels: 2;
  /** Original selected PCM precision. */
  readonly master_bit_depth: 16 | 24 | 32;
  /** Original complete output settings. */
  readonly settings: StudioExportSettings;
  /** Original actual source/dependency/version identity. */
  readonly renderer: StudioAudioExportManifest["renderer"];
  /** Original exact encoder classification. */
  readonly codec: string;
  /** Measured pre-clamp PCM observations. */
  readonly mastering: StudioAudioExportReceipt["mastering"];
}
/** Decode exact allowlisted portable receipt fields and original quality consistency. */
export function parseExperienceReceipt(value: unknown): ExperienceReceipt {
  const row = experienceRecord(value, ["schema_version", "project_sha256", "canonical_pcm_sha256", "sample_rate_hz", "frame_count", "channels", "master_bit_depth", "settings", "renderer", "codec", "mastering"]);
  const renderer = experienceRecord(row.renderer, ["renderer", "source_sha256", "dependency_sha256", "toolchain"]), mastering = experienceRecord(row.mastering, ["normalization", "sample_peak", "clipped_samples"]);
  const settings = parseStudioExportSettings(row.settings), frames = experienceCount(row.frame_count, 1, 192000 * 21600);
  const codec = settings.format === "wav" ? `pcm_${settings.bit_depth}bit` : settings.format === "flac" ? "flac" : settings.format === "mp3" ? "libmp3lame-320k" : "ffv1-pcm+h264-aac-review-package";
  const rendererName: StudioAudioExportManifest["renderer"]["renderer"] = settings.format === "audiovisual" ? "fluctara.studio-audiovisual-renderer.v1" : "fluctara.studio-audio-renderer.v1";
  if (row.schema_version !== "fluctara.experience-receipt.v1" || row.channels !== 2 || row.master_bit_depth !== settings.bit_depth || row.codec !== codec || renderer.renderer !== rendererName || mastering.normalization !== "none" || typeof mastering.sample_peak !== "number" || !Number.isFinite(mastering.sample_peak) || mastering.sample_peak < 0 || !renderer.toolchain || typeof renderer.toolchain !== "object" || Array.isArray(renderer.toolchain)) throw new Error("Experience receipt quality or renderer differs.");
  const versions = Object.entries(renderer.toolchain);
  if (!versions.length || versions.length > 16) throw new Error("Experience renderer versions are invalid.");
  return { schema_version: row.schema_version, project_sha256: experienceDigest(row.project_sha256), canonical_pcm_sha256: experienceDigest(row.canonical_pcm_sha256), sample_rate_hz: experienceCount(row.sample_rate_hz, 8000, 192000), frame_count: frames, channels: 2, master_bit_depth: settings.bit_depth, settings, codec, renderer: { renderer: rendererName, source_sha256: experienceDigest(renderer.source_sha256), dependency_sha256: experienceDigest(renderer.dependency_sha256), toolchain: Object.fromEntries(versions.map(([key, version]) => [experienceText(key, 64), experienceText(version, 256)])) }, mastering: { normalization: "none", sample_peak: mastering.sample_peak, clipped_samples: experienceCount(mastering.clipped_samples, 0, frames * 2) } };
}
/** Match the independently signed project to its actual clock, role family and teaching redaction. */
export function verifyExperienceContent(portable: PortableStudioProject, content: StudioDocument, receipt: ExperienceReceipt, rights: ExperienceRights, files: readonly ExperienceFile[]): void {
  if (portable.sha256 !== receipt.project_sha256 || (content.schema_version === "fluctara.studio-project.v1" && content.source_refs.length)) throw new Error("Experience project or linked source execution differs.");
  const rate = content.schema_version === "fluctara.studio-project.v2" ? content.sample_rate_hz : content.settings.parameters.sample_rate;
  const frames = content.schema_version === "fluctara.studio-project.v2" ? content.scenes.reduce((sum, scene) => sum + scene.duration_frames, 0) * receipt.settings.cycles : Math.max(1, Math.floor(Number(rate) * Number(content.settings.parameters.duration_s)));
  if (rate !== receipt.sample_rate_hz || frames !== receipt.frame_count || (receipt.settings.cycles > 1 && (content.schema_version !== "fluctara.studio-project.v2" || !content.loop)) || (receipt.settings.format === "mp3" && ![32000, 44100, 48000].includes(receipt.sample_rate_hz))) throw new Error("Experience receipt differs from the project's original clock.");
  if (rights.projection === "teaching" && (content.title !== "Teaching experience" || content.schema_version === "fluctara.studio-project.v2" && (content.scenes.some((scene, index) => scene.id !== `scene-${index + 1}` || scene.label !== `Scene ${index + 1}`) || content.markers.some((marker, index) => marker.id !== `marker-${index + 1}` || marker.label !== `Marker ${index + 1}`)))) throw new Error("Experience teaching projection contains private project labels.");
  const media = files.filter(file => !EXPERIENCE_METADATA.includes(file.file)), expected = receipt.settings.format === "audiovisual" ? EXPERIENCE_AV : [`audio.${receipt.settings.format}`];
  if (media.length !== expected.length || media.some(file => !expected.includes(file.file))) throw new Error("Experience media roles differ from its receipt.");
  if (receipt.settings.format === "audiovisual") validateStudioVideoAudio(receipt.settings.video, frames, receipt.sample_rate_hz);
}
/** Human-readable safe provenance must match the native producer exactly. */
export function experienceExplanation(rights: ExperienceRights): string {
  const claimLine = rights.claim_classification === undefined ? "" : `Claim classification: ${rights.claim_classification}\n`;
  return "FLUCTARA portable experience v1\n" + `Projection: ${rights.projection}\n` + claimLine +
    "Media: original synthesis; no external source material.\n" +
    "Attached references are metadata companions, not mixed audio or an execution grant.\n" +
    "Validate schema, hashes and the separately pinned issuer before opening.\n" +
    "Dependent references require current online ownership and permission checks.\n" +
    "Private working files retain project text; teaching files replace identifying labels.\n" +
    "Sharing a downloaded file is deliberate; downloaded copies cannot be recalled.\n" +
    "Manual playback only. No hardware, background, clinical or personal outcome qualification.\n" +
    "An authenticated save creates a new project; retain this file for receipt and companions.\n";
}

/** Encode the exact portable receipt, retaining Python float and Unicode key ordering. */
export function canonicalExperienceReceipt(receipt: ExperienceReceipt): string {
  const object = studioCanonicalObject;
  return object({ schema_version: JSON.stringify(receipt.schema_version), project_sha256: JSON.stringify(receipt.project_sha256), canonical_pcm_sha256: JSON.stringify(receipt.canonical_pcm_sha256), sample_rate_hz: JSON.stringify(receipt.sample_rate_hz), frame_count: JSON.stringify(receipt.frame_count), channels: JSON.stringify(receipt.channels), master_bit_depth: JSON.stringify(receipt.master_bit_depth), settings: studioExportSettingsJson(receipt.settings), codec: JSON.stringify(receipt.codec),
    renderer: object({ renderer: JSON.stringify(receipt.renderer.renderer), source_sha256: JSON.stringify(receipt.renderer.source_sha256), dependency_sha256: JSON.stringify(receipt.renderer.dependency_sha256), toolchain: object(Object.fromEntries(Object.entries(receipt.renderer.toolchain).map(([key, value]) => [key, JSON.stringify(value)]))) }),
    mastering: object({ normalization: JSON.stringify(receipt.mastering.normalization), sample_peak: experienceFloat(receipt.mastering.sample_peak), clipped_samples: JSON.stringify(receipt.mastering.clipped_samples) }) });
}
