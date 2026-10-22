// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Frozen audio export response validation
import { parsePortableStudioProject, parseStudioDocument, type PortableStudioProject } from "./studio-projects";
import { studioExportManifestDigest } from "./studio-export-digest";
import { parseStudioVideoSettings, validateStudioVideoAudio, type StudioAudiovisualExportSettings } from "./studio-export-video-contract";

/** Supported completed audio container; compressed formats retain a declared PCM master. */
export type StudioExportFormat = "wav" | "flac" | "mp3";
/** Standalone audio container or an explicit audiovisual review package. */
export type StudioExportContainer = StudioExportFormat | "audiovisual";
/** Supported PCM master precision; 32-bit WAV is IEEE float. */
export type StudioExportDepth = 16 | 24 | 32;
/** Durable job state; requesting cancellation alone does not make a job cancelled. */
export type StudioExportState = "queued" | "running" | "failed" | "succeeded" | "cancelled";
/** Explicit finite output settings, independent of later project edits. */
export interface StudioAudioExportSettings {
  /** Exact output container. */
  readonly format: StudioExportFormat;
  /** Master precision before optional lossy compression. */
  readonly bit_depth: StudioExportDepth;
  /** Finite authored loop cycles, at most 32. */
  readonly cycles: number;
}
/** Distinct settings variants preserve the original standalone audio wire fields. */
export type StudioExportSettings = StudioAudioExportSettings | StudioAudiovisualExportSettings;
/** Original rendering input returned by private encrypted custody. */
export interface StudioAudioExportManifest {
  /** Supported manifest version. */
  readonly schema_version: "fluctara.studio-audio-export.v1" | "fluctara.studio-audiovisual-export.v1";
  /** Owned saved project identity. */
  readonly project_id: string;
  /** Original immutable revision. */
  readonly revision: number;
  /** Exact original content and verified digest. */
  readonly portable: PortableStudioProject;
  /** Original explicit quality and finite cycle count. */
  readonly settings: StudioExportSettings;
  /** Actual maintained code, dependency hashes and bounded toolchain versions. */
  readonly renderer: {
    /** Renderer contract. */
    readonly renderer: "fluctara.studio-audio-renderer.v1" | "fluctara.studio-audiovisual-renderer.v1";
    /** Maintained source hash. */
    readonly source_sha256: string;
    /** Actual selected runtime-artifact/version hash. */
    readonly dependency_sha256: string;
    /** Measured versions without environment or account data. */
    readonly toolchain: Readonly<Record<string, string>>;
  };
  /** Original sample-clock rate; export does not silently resample. */
  readonly sample_rate_hz: number;
  /** Exact finite output frames. */
  readonly frame_count: number;
  /** Stereo identity routing. */
  readonly channels: 2;
}
/** Measured completed output, bound to its original manifest. */
export interface StudioAudioExportReceipt {
  /** Supported receipt version. */
  readonly schema_version: "fluctara.studio-audio-export-receipt.v1" | "fluctara.studio-audiovisual-export-receipt.v1";
  /** Original server-canonical manifest digest. */
  readonly manifest_sha256: string;
  /** Quantized PCM digest before compression. */
  readonly canonical_pcm_sha256: string;
  /** Exact downloadable artifact identity and measured bytes. */
  readonly artifact: {
    /** Original operation identity. */
    readonly asset_id: string;
    /** Safe attachment filename. */
    readonly filename: string;
    /** Completed encoded-byte SHA-256. */
    readonly artifact_sha256: string;
    /** Actual completed file length. */
    readonly byte_length: number;
  };
  /** Actual output media type. */
  readonly media_type: "audio/wav" | "audio/flac" | "audio/mpeg" | "application/zip";
  /** Original output rate. */
  readonly sample_rate_hz: number;
  /** Exact finite output frames. */
  readonly frame_count: number;
  /** Stereo output. */
  readonly channels: 2;
  /** PCM master precision. */
  readonly master_bit_depth: StudioExportDepth;
  /** Actual encoder identifier. */
  readonly codec: string;
  /** Actual pre-clamp sample observations; no inferred loudness/true-peak measurement. */
  readonly mastering: {
    /** No export mastering normalization. */
    readonly normalization: "none";
    /** Observed finite absolute sample peak before clamping. */
    readonly sample_peak: number;
    /** Actual samples beyond full scale before clamping. */
    readonly clipped_samples: number;
  };
}
/** Exact owned durable job; worker credentials are absent. */
export interface StudioAudioExportJob {
  /** Original server-generated operation ID. */
  readonly operation_id: string;
  /** Actual durable state. */
  readonly state: StudioExportState;
  /** Request acknowledgment, distinct from confirmed cancellation. */
  readonly cancellation_requested: boolean;
  /** Original frozen input. */
  readonly manifest: StudioAudioExportManifest;
  /** Original server-canonical manifest digest. */
  readonly manifest_sha256: string;
  /** Completed provenance only when succeeded. */
  readonly receipt: StudioAudioExportReceipt | null;
  /** Authored public reason only when failed. */
  readonly failure: string | null;
}

/** Refuse a malformed wire object before extracting fields. */
function record(value: unknown, fields?: readonly string[]): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Invalid export record.");
  if (fields && Object.keys(value).some(key => !fields.includes(key))) throw new Error("Unknown export field.");
  return value as Record<string, unknown>;
}
/** Require printable bounded text instead of displaying interpreter or control content. */
function text(value: unknown, maximum = 256): string {
  if (typeof value !== "string" || !value || value.length > maximum || /[\u0000-\u001f]/.test(value)) throw new Error("Invalid export text.");
  return value;
}
/** Require safe whole nonnegative counts with explicit bounds. */
function integer(value: unknown, minimum: number, maximum: number): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < minimum || value > maximum) throw new Error("Invalid export count.");
  return value;
}
/** Require an exact lowercase SHA-256, not a storage URL. */
function digest(value: unknown): string {
  if (typeof value !== "string" || !/^[0-9a-f]{64}$/.test(value)) throw new Error("Invalid export digest.");
  return value;
}
/** Decode supported precision without implicit conversion. */
function depth(value: unknown): StudioExportDepth {
  if (value !== 16 && value !== 24 && value !== 32) throw new Error("Invalid export precision.");
  return value;
}
/** Decode finite quality, refusing an unsupported float FLAC master. */
export function parseStudioExportSettings(value: unknown): StudioExportSettings {
  const row = record(value);
  if (row.format === "audiovisual") {
    record(value, ["format", "bit_depth", "cycles", "video"]);
    return { format: "audiovisual", bit_depth: depth(row.bit_depth), cycles: integer(row.cycles, 1, 32), video: parseStudioVideoSettings(row.video) };
  }
  record(value, ["format", "bit_depth", "cycles"]);
  if (row.format !== "wav" && row.format !== "flac" && row.format !== "mp3") throw new Error("Unsupported export format.");
  const bits = depth(row.bit_depth);
  if (row.format === "flac" && bits === 32) throw new Error("FLAC needs a 16-bit or 24-bit master.");
  return { format: row.format, bit_depth: bits, cycles: integer(row.cycles, 1, 32) };
}
/** Verify original portable content, frame declarations and bounded measured renderer identity. */
export async function parseStudioExportManifest(value: unknown): Promise<StudioAudioExportManifest> {
  const row = record(value, ["schema_version", "project_id", "revision", "portable", "settings", "renderer", "sample_rate_hz", "frame_count", "channels"]);
  const renderer = record(row.renderer, ["renderer", "source_sha256", "dependency_sha256", "toolchain"]), versions = record(renderer.toolchain);
  if ((row.schema_version !== "fluctara.studio-audio-export.v1" && row.schema_version !== "fluctara.studio-audiovisual-export.v1") || typeof row.project_id !== "string" || !/^studio-[0-9a-f]{32}$/.test(row.project_id) || row.channels !== 2 || (renderer.renderer !== "fluctara.studio-audio-renderer.v1" && renderer.renderer !== "fluctara.studio-audiovisual-renderer.v1")) throw new Error("Unsupported export manifest.");
  const portable = await parsePortableStudioProject(record(row.portable, ["schema_version", "content_json", "sha256"]));
  const settings = parseStudioExportSettings(row.settings);
  if ((settings.format === "audiovisual") !== (row.schema_version === "fluctara.studio-audiovisual-export.v1") || (settings.format === "audiovisual") !== (renderer.renderer === "fluctara.studio-audiovisual-renderer.v1")) throw new Error("Export schema or renderer differs from its selected format.");
  const content = parseStudioDocument(JSON.parse(portable.content_json));
  const rate = integer(row.sample_rate_hz, 8000, 192000), frames = integer(row.frame_count, 1, 192000 * 21600);
  if (settings.format === "mp3" && ![32000, 44100, 48000].includes(rate)) throw new Error("MP3 cannot preserve 320 kbps at this saved sample rate.");
  const authoredRate = content.schema_version === "fluctara.studio-project.v2" ? content.sample_rate_hz : content.settings.parameters.sample_rate;
  const authoredFrames = content.schema_version === "fluctara.studio-project.v2"
    ? content.scenes.reduce((sum, scene) => sum + scene.duration_frames, 0) * settings.cycles
    : Math.max(1, Math.floor(rate * Number(content.settings.parameters.duration_s)));
  if (rate !== authoredRate || frames !== authoredFrames || (settings.cycles > 1 && (content.schema_version !== "fluctara.studio-project.v2" || !content.loop))) throw new Error("Export differs from its saved frame declaration.");
  if (settings.format === "audiovisual") validateStudioVideoAudio(settings.video, frames, rate);
  const entries = Object.entries(versions);
  if (!entries.length || entries.length > 16) throw new Error("Invalid export toolchain.");
  const toolchain = Object.fromEntries(entries.map(([key, version]) => [text(key, 64), text(version)]));
  return { schema_version: row.schema_version, project_id: row.project_id, revision: integer(row.revision, 1, Number.MAX_SAFE_INTEGER),
    portable, settings, sample_rate_hz: rate, frame_count: frames, channels: 2,
    renderer: { renderer: renderer.renderer, source_sha256: digest(renderer.source_sha256), dependency_sha256: digest(renderer.dependency_sha256), toolchain } };
}
/** Decode measured receipt only when every identity/quality/frame binding matches the job. */
function receipt(value: unknown, frozen: StudioAudioExportManifest, operation: string, hash: string): StudioAudioExportReceipt {
  const row = record(value, ["schema_version", "manifest_sha256", "canonical_pcm_sha256", "artifact", "media_type", "sample_rate_hz", "frame_count", "channels", "master_bit_depth", "codec", "mastering"]);
  const artifact = record(row.artifact, ["asset_id", "filename", "artifact_sha256", "byte_length"]);
  const mastering = record(row.mastering, ["normalization", "sample_peak", "clipped_samples"]);
  const media = { wav: "audio/wav", flac: "audio/flac", mp3: "audio/mpeg", audiovisual: "application/zip" } as const;
  const audiovisual = frozen.settings.format === "audiovisual";
  const filename = `${operation}.${audiovisual ? "zip" : frozen.settings.format}`;
  const schemaVersion = audiovisual ? "fluctara.studio-audiovisual-export-receipt.v1" : "fluctara.studio-audio-export-receipt.v1";
  if (row.schema_version !== schemaVersion || row.manifest_sha256 !== hash || artifact.asset_id !== operation || artifact.filename !== filename || row.sample_rate_hz !== frozen.sample_rate_hz || row.frame_count !== frozen.frame_count || row.channels !== 2 || row.master_bit_depth !== frozen.settings.bit_depth || row.media_type !== media[frozen.settings.format] || mastering.normalization !== "none") throw new Error("Export receipt differs from its original job.");
  if (typeof mastering.sample_peak !== "number" || !Number.isFinite(mastering.sample_peak) || mastering.sample_peak < 0) throw new Error("Invalid export mastering observation.");
  return { schema_version: schemaVersion, manifest_sha256: hash, canonical_pcm_sha256: digest(row.canonical_pcm_sha256),
    artifact: { asset_id: operation, filename, artifact_sha256: digest(artifact.artifact_sha256), byte_length: integer(artifact.byte_length, 1, audiovisual ? 256 * 2 ** 20 : 2 ** 32 + 65536) },
    media_type: media[frozen.settings.format], sample_rate_hz: frozen.sample_rate_hz, frame_count: frozen.frame_count, channels: 2,
    master_bit_depth: depth(row.master_bit_depth), codec: text(row.codec),
    mastering: { normalization: "none", sample_peak: mastering.sample_peak, clipped_samples: integer(mastering.clipped_samples, 0, frozen.frame_count * 2) } };
}
/** Validate original content and terminal-state consistency before accepting a private job. */
export async function parseStudioAudioExportJob(value: unknown): Promise<StudioAudioExportJob> {
  const row = record(value, ["operation_id", "state", "cancellation_requested", "manifest", "manifest_sha256", "receipt", "failure"]);
  if (typeof row.operation_id !== "string" || !/^[0-9a-f]{32}$/.test(row.operation_id) || typeof row.cancellation_requested !== "boolean" || (row.state !== "queued" && row.state !== "running" && row.state !== "failed" && row.state !== "succeeded" && row.state !== "cancelled")) throw new Error("Invalid export job state.");
  if ((row.state === "succeeded") !== (row.receipt !== null) || (row.state === "failed") !== (row.failure !== null)) throw new Error("Invalid export terminal custody.");
  const frozen = await parseStudioExportManifest(row.manifest), hash = digest(row.manifest_sha256);
  if (await studioExportManifestDigest(frozen) !== hash) throw new Error("Export manifest does not match its digest.");
  return { operation_id: row.operation_id, state: row.state, cancellation_requested: row.cancellation_requested, manifest: frozen, manifest_sha256: hash,
    receipt: row.receipt === null ? null : receipt(row.receipt, frozen, row.operation_id, hash), failure: row.failure === null ? null : text(row.failure) };
}
