// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Bounded previews from authenticated audiovisual packages
import { parseStudioExportManifest, type StudioAudioExportJob } from "./studio-export-contract";
import { studioExportManifestDigest } from "./studio-export-digest";

const files = {
  lossless_master: "master.nut", upload: "upload.mp4", preview: "preview.mp4",
  poster: "poster.png", audio_master: "audio.wav", review_draft: "review.txt",
} as const;
const names = new Set<string>([...Object.values(files), "delivery.json"]);
const maximumBytes = 256 * 2 ** 20;

/** One stored asset range, without extraction to a caller-chosen filesystem path. */
interface StoredEntry {
  /** Exact byte offset of the entry's local ZIP header. */
  readonly offset: number;
  /** Exact uncompressed and stored byte length, at most the whole package ceiling. */
  readonly length: number;
  /** Header flags, limited to the optional UTF-8 filename marker. */
  readonly flags: number;
  /** Original measured CRC field, which must match the local header. */
  readonly crc: number;
}

/** Actual original-job previews with their verified inner asset digests. */
export interface StudioAudiovisualPreview {
  /** Static first frame from the same immutable renderer/revision. */
  readonly poster: Blob;
  /** Compressed first up-to-ten-second prefix; playback remains explicit. */
  readonly video: Blob;
}

/** Refuse unknown archive metadata fields and nonrecord values. */
function record(value: unknown, fields: readonly string[]): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value) || Object.keys(value).some(key => !fields.includes(key))) throw new Error("Unsupported audiovisual package record.");
  return value as Record<string, unknown>;
}

/** Read a bounded Blob slice while fencing late completion after an account switch. */
async function bytes(blob: Blob, start: number, length: number, signal: AbortSignal): Promise<Uint8Array> {
  signal.throwIfAborted();
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(length) || start < 0 || length < 0 || start + length > blob.size) throw new Error("Audiovisual package range is invalid.");
  const result = new Uint8Array(await blob.slice(start, start + length).arrayBuffer());
  signal.throwIfAborted();
  if (result.length !== length) throw new Error("Audiovisual package is incomplete.");
  return result;
}

/** Decode only the producer's fixed-role, stored ZIP profile and bounded central directory. */
async function directory(blob: Blob, signal: AbortSignal): Promise<{ entries: Map<string, StoredEntry>; offset: number }> {
  if (blob.size < 22 || blob.size > maximumBytes) throw new Error("Audiovisual package size is unsupported.");
  const footer = new DataView((await bytes(blob, blob.size - 22, 22, signal)).buffer);
  if (footer.getUint32(0, true) !== 0x06054b50 || footer.getUint16(4, true) !== 0 || footer.getUint16(6, true) !== 0 || footer.getUint16(8, true) !== 7 || footer.getUint16(10, true) !== 7 || footer.getUint16(20, true) !== 0) throw new Error("Audiovisual archive directory is unsupported.");
  const length = footer.getUint32(12, true), offset = footer.getUint32(16, true);
  if (length > 65536 || offset + length !== blob.size - 22) throw new Error("Audiovisual directory exceeds its bound.");
  const raw = await bytes(blob, offset, length, signal), view = new DataView(raw.buffer);
  const entries = new Map<string, StoredEntry>();
  let cursor = 0;
  while (cursor < raw.length) {
    if (cursor + 46 > raw.length || view.getUint32(cursor, true) !== 0x02014b50) throw new Error("Audiovisual directory entry is incomplete.");
    const flags = view.getUint16(cursor + 8, true), stored = view.getUint32(cursor + 20, true);
    const size = view.getUint32(cursor + 24, true), nameLength = view.getUint16(cursor + 28, true);
    const extraLength = view.getUint16(cursor + 30, true), commentLength = view.getUint16(cursor + 32, true);
    const headerOffset = view.getUint32(cursor + 42, true);
    const end = cursor + 46 + nameLength + extraLength + commentLength;
    if ((flags & ~0x800) !== 0 || view.getUint16(cursor + 10, true) !== 0 || stored !== size || size < 1 || size > maximumBytes || nameLength < 1 || nameLength > 64 || extraLength > 1024 || commentLength !== 0 || view.getUint16(cursor + 34, true) !== 0 || (view.getUint32(cursor + 38, true) >>> 16 & 0xf000) !== 0x8000 || end > raw.length || headerOffset >= offset) throw new Error("Audiovisual stored entry is unsupported.");
    const name = new TextDecoder("utf-8", { fatal: true }).decode(raw.subarray(cursor + 46, cursor + 46 + nameLength));
    if (!names.has(name) || entries.has(name)) throw new Error("Audiovisual package roles changed.");
    entries.set(name, { offset: headerOffset, length: size, flags, crc: view.getUint32(cursor + 16, true) });
    cursor = end;
  }
  if (entries.size !== names.size) throw new Error("Audiovisual package roles are incomplete.");
  return { entries, offset };
}

/** Check one local header, including the producer's ZIP64 local sizes, before slicing data. */
async function assetRange(blob: Blob, name: string, entry: StoredEntry, directoryOffset: number, signal: AbortSignal): Promise<{ start: number; end: number }> {
  const fixed = new DataView((await bytes(blob, entry.offset, 30, signal)).buffer);
  const nameLength = fixed.getUint16(26, true), extraLength = fixed.getUint16(28, true);
  if (fixed.getUint32(0, true) !== 0x04034b50 || fixed.getUint16(6, true) !== entry.flags || fixed.getUint16(8, true) !== 0 || fixed.getUint32(14, true) !== entry.crc || nameLength > 64 || extraLength > 1024) throw new Error("Audiovisual local header changed.");
  const suffix = await bytes(blob, entry.offset + 30, nameLength + extraLength, signal);
  if (new TextDecoder("utf-8", { fatal: true }).decode(suffix.subarray(0, nameLength)) !== name) throw new Error("Audiovisual local filename changed.");
  const stored = fixed.getUint32(18, true), size = fixed.getUint32(22, true);
  if (stored === 0xffffffff && size === 0xffffffff) {
    const extra = new DataView(suffix.buffer, nameLength, extraLength);
    if (extraLength !== 20 || extra.getUint16(0, true) !== 1 || extra.getUint16(2, true) !== 16 || extra.getBigUint64(4, true) !== BigInt(entry.length) || extra.getBigUint64(12, true) !== BigInt(entry.length)) throw new Error("Audiovisual ZIP64 sizes changed.");
  } else if (stored !== entry.length || size !== entry.length) throw new Error("Audiovisual local sizes changed.");
  const start = entry.offset + 30 + nameLength + extraLength, end = start + entry.length;
  if (end > directoryOffset) throw new Error("Audiovisual asset overlaps its directory.");
  return { start, end };
}

/**
 * Read previews from the immutable Blob returned by the authenticated, outer-SHA-verified download.
 * @param blob Complete original ZIP Blob returned by StudioAudioExports.download.
 * @param job Validated completed audiovisual job from the same mounted account.
 * @param signal Current action's account/lifecycle cancellation signal.
 * @returns Original-job poster and preview after inner-manifest and selected-asset digest checks.
 * @throws Error If archive structure, original input, declared bytes or selected assets disagree.
 */
export async function readStudioAudiovisualPreview(blob: Blob, job: StudioAudioExportJob, signal: AbortSignal): Promise<StudioAudiovisualPreview> {
  if (job.state !== "succeeded" || !job.receipt || job.manifest.settings.format !== "audiovisual" || job.receipt.media_type !== "application/zip" || blob.size !== job.receipt.artifact.byte_length) throw new Error("This export has no completed audiovisual package.");
  const listing = await directory(blob, signal), ranges = new Map<string, { start: number; end: number }>();
  const ordered = [...listing.entries].sort((left, right) => left[1].offset - right[1].offset);
  let previousEnd = 0;
  for (const [name, entry] of ordered) {
    if (entry.offset !== previousEnd) throw new Error("Audiovisual package entries overlap or have gaps.");
    const range = await assetRange(blob, name, entry, listing.offset, signal);
    ranges.set(name, range); previousEnd = range.end;
  }
  if (previousEnd !== listing.offset) throw new Error("Audiovisual package contains unbound bytes.");
  const metadata = ranges.get("delivery.json")!;
  if (metadata.end - metadata.start > 2 ** 20) throw new Error("Audiovisual metadata exceeds its bound.");
  const decoded: unknown = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(await bytes(blob, metadata.start, metadata.end - metadata.start, signal)));
  if (!decoded || typeof decoded !== "object" || !("schema_version" in decoded) || decoded.schema_version !== "fluctara.studio-audiovisual-package.v1" || !("publication_state" in decoded) || decoded.publication_state !== "offline_candidate_not_published" || !("input_manifest_sha256" in decoded) || decoded.input_manifest_sha256 !== job.manifest_sha256 || !("input_manifest" in decoded) || !("assets" in decoded) || !Array.isArray(decoded.assets) || decoded.assets.length !== 6) throw new Error("Audiovisual metadata differs from its original job.");
  const frozen = await parseStudioExportManifest(decoded.input_manifest);
  if (await studioExportManifestDigest(frozen) !== job.manifest_sha256) throw new Error("Audiovisual input manifest changed.");
  const assets = new Map<string, Record<string, unknown>>();
  for (const value of decoded.assets) {
    const asset = record(value, ["role", "file", "bytes", "sha256"]);
    if (typeof asset.role !== "string" || !Object.hasOwn(files, asset.role) || assets.has(asset.role)) throw new Error("Audiovisual asset role changed.");
    const filename = files[asset.role as keyof typeof files], entry = listing.entries.get(filename)!;
    if (asset.file !== filename || asset.bytes !== entry.length || typeof asset.sha256 !== "string" || !/^[0-9a-f]{64}$/.test(asset.sha256)) throw new Error("Audiovisual asset declaration changed.");
    assets.set(asset.role, asset);
  }
  /** Materialise only the two bounded preview roles; no original master is duplicated in memory. */
  const selected = async (role: "poster" | "preview", mediaType: string): Promise<Blob> => {
    const range = ranges.get(files[role])!, asset = blob.slice(range.start, range.end, mediaType);
    const data = await asset.arrayBuffer(); signal.throwIfAborted();
    const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", data)); signal.throwIfAborted();
    if (Array.from(digest, byte => byte.toString(16).padStart(2, "0")).join("") !== assets.get(role)!.sha256) throw new Error("Audiovisual preview digest changed.");
    return asset;
  };
  const poster = await selected("poster", "image/png"), video = await selected("preview", "video/mp4");
  signal.throwIfAborted();
  return { poster, video };
}
