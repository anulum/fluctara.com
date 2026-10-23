// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Bounded stored portable ZIP reader without extraction
import { MAX_EXPERIENCE_BYTES, MAX_EXPERIENCE_METADATA_BYTES, EXPERIENCE_METADATA, ExperienceFileRefusal, type ExperienceFile, type ExperienceFilename, type ExperienceManifest, type SignedExperienceManifest } from "./experience-bundle-contract";
import { canonicalExperienceReceipt, experienceExplanation, parseExperienceReceipt, verifyExperienceContent, type ExperienceReceipt } from "./experience-bundle-content";
import { verifyExperienceManifest, type ExperienceKeys } from "./experience-bundle-identity";
import { canonicalExperienceRights, parseExperienceRights, requireUnexpiredExperienceRights, type ExperienceRights } from "./experience-bundle-rights";
import { parseExperienceProject } from "./experience-bundle-project";
import { studioCanonicalObject } from "./studio-export-digest";
import { experienceSha256 } from "./experience-bundle-wire";
import type { PortableStudioProject, StudioDocument } from "./studio-projects";
/** Verified exact file and local workspace data, independent of any account or new save. */
export interface ExperienceArchive {
  /** Original immutable user-selected file, retained for explicit authenticated import. */
  readonly source: Blob;
  /** Separately verified exact issuer envelope. */
  readonly envelope: SignedExperienceManifest;
  /** Exact canonical outer-envelope identity for stable account-scoped save retries. */
  readonly envelope_sha256: string;
  /** Complete signed file identities. */
  readonly manifest: ExperienceManifest;
  /** Original exact project envelope. */
  readonly portable: PortableStudioProject;
  /** Actual supported project for readable workspace inspection. */
  readonly content: StudioDocument;
  /** Original portable render observation, not a local decoder/PCM measurement. */
  readonly receipt: ExperienceReceipt;
  /** Token-free source provenance and companions. */
  readonly rights: ExperienceRights;
  /** Readable provenance verified against the native producer. */
  readonly explanation: string;
  /** Original verified media slices; callers own any Blob URLs they create. */
  readonly media: ReadonlyMap<ExperienceFilename, Blob>;
  /** Complete original audio role, present only after all signed roles and bytes verified. */
  readonly audio: Blob;
  /** Verified audiovisual roles are present together, never a partial preview family. */
  readonly visual: {
    /** Original upload-preview bytes. */
    readonly preview: Blob;
    /** Original motionless poster bytes. */
    readonly poster: Blob;
  } | null;
}
/** Read an exact bounded immutable slice and fence late completion after account/close changes. */
async function bytes(blob: Blob, start: number, length: number, signal: AbortSignal): Promise<Uint8Array<ArrayBuffer>> {
  signal.throwIfAborted();
  if (start + length > blob.size) throw new Error("Experience archive range is invalid or truncated.");
  const result = new Uint8Array(await blob.slice(start, start + length).arrayBuffer());
  signal.throwIfAborted();
  return result;
}
/** Produce standard reflected CRC32 lookup values once, without a second archive implementation. */
const crcTable = Uint32Array.from({ length: 256 }, (_, index) => {
  let value = index;
  for (let bit = 0; bit < 8; bit++) value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
  return value >>> 0;
});
/** Verify the actual stored bytes' CRC as well as their separately signed SHA-256. */
function crc32(data: Uint8Array): number {
  let value = 0xffffffff;
  for (const byte of data) value = crcTable[(value ^ byte) & 255] ^ (value >>> 8);
  return (value ^ 0xffffffff) >>> 0;
}
/** Match one exact native stream-producer local header and descriptor profile. */
async function member(blob: Blob, offset: number, file: ExperienceFile | { file: "manifest.json"; byte_length: number; sha256: string }, signal: AbortSignal): Promise<{ data: Uint8Array<ArrayBuffer>; end: number; central: Uint8Array<ArrayBuffer>; start: number }> {
  const name = new TextEncoder().encode(file.file), header = await bytes(blob, offset, 30 + name.length, signal), view = new DataView(header.buffer);
  if (view.getUint32(0, true) !== 0x04034b50 || view.getUint16(4, true) !== 20 || view.getUint16(6, true) !== 0x0808 || view.getUint16(8, true) !== 0 || view.getUint16(10, true) !== 0 || view.getUint16(12, true) !== 33 || view.getUint32(14, true) !== 0 || view.getUint32(18, true) !== 0 || view.getUint32(22, true) !== 0 || view.getUint16(26, true) !== name.length || view.getUint16(28, true) !== 0 || !name.every((byte, index) => header[30 + index] === byte)) throw new Error("Experience ZIP local identity differs.");
  const start = offset + header.length, data = await bytes(blob, start, file.byte_length, signal), hash = await experienceSha256(data.buffer);
  signal.throwIfAborted();
  if (hash !== file.sha256) throw new Error("Experience member digest differs.");
  const crc = crc32(data), descriptor = new DataView((await bytes(blob, start + data.length, 16, signal)).buffer);
  if (descriptor.getUint32(0, true) !== 0x08074b50 || descriptor.getUint32(4, true) !== crc || descriptor.getUint32(8, true) !== data.length || descriptor.getUint32(12, true) !== data.length) throw new Error("Experience ZIP data descriptor differs.");
  const central = new Uint8Array(46 + name.length), directory = new DataView(central.buffer);
  directory.setUint32(0, 0x02014b50, true); directory.setUint16(4, 20, true); directory.setUint16(6, 20, true); directory.setUint16(8, 0x0808, true); directory.setUint16(14, 33, true); directory.setUint32(16, crc, true); directory.setUint32(20, data.length, true); directory.setUint32(24, data.length, true); directory.setUint16(28, name.length, true); directory.setUint32(38, 0o100644 * 2 ** 16, true); directory.setUint32(42, offset, true); central.set(name, 46);
  return { data, start, end: start + data.length + 16, central };
}
/** MIME for a verified original fixed role; unsupported container masters remain downloads only. */
function mediaType(name: ExperienceFilename): string {
  return name === "audio.wav" ? "audio/wav" : name === "audio.flac" ? "audio/flac" : name === "audio.mp3" ? "audio/mpeg" : name === "poster.png" ? "image/png" : name === "master.nut" ? "video/x-nut" : "video/mp4";
}
/**
 * Verify a complete bounded native archive before exposing any local media or project.
 * @param blob Exact user-selected or authenticated downloaded ZIP file.
 * @param keys Independent server-configured public pins, never embedded file keys.
 * @param signal Caller-owned file/account lifecycle fence.
 * @param now Current local epoch milliseconds used only for snapshot expiry; no offline revocation claim.
 * @returns Verified original project, readable provenance, receipt and immutable media slices.
 */
export async function readExperienceArchive(blob: Blob, keys: ExperienceKeys, signal: AbortSignal, now = Date.now()): Promise<ExperienceArchive> {
  if (blob.size < 22 || blob.size > MAX_EXPERIENCE_BYTES) throw new Error("Experience archive exceeds its whole-file bound.");
  const end = new DataView((await bytes(blob, blob.size - 22, 22, signal)).buffer), count = end.getUint16(8, true), directorySize = end.getUint32(12, true), directoryOffset = end.getUint32(16, true);
  if (end.getUint32(0, true) !== 0x06054b50 || end.getUint16(4, true) !== 0 || end.getUint16(6, true) !== 0 || count < 6 || count > 10 || end.getUint16(10, true) !== count || end.getUint16(20, true) !== 0 || directoryOffset + directorySize !== blob.size - 22) throw new Error("Experience ZIP directory is unsupported.");
  const first = new DataView((await bytes(blob, directoryOffset, 46, signal)).buffer), manifestSize = first.getUint32(24, true);
  if (first.getUint32(0, true) !== 0x02014b50 || first.getUint16(28, true) !== 13 || manifestSize < 1 || manifestSize > MAX_EXPERIENCE_METADATA_BYTES || new TextDecoder("utf-8", { fatal: true }).decode(await bytes(blob, directoryOffset + 46, 13, signal)) !== "manifest.json") throw new Error("Experience manifest directory entry is unavailable.");
  const rawManifest = await bytes(blob, 43, manifestSize, signal), decoded: unknown = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(rawManifest));
  const { envelope, manifest } = await verifyExperienceManifest(decoded, keys, signal);
  const canonicalEnvelope = studioCanonicalObject({ schema_version: JSON.stringify(envelope.schema_version), projection: JSON.stringify(envelope.projection), content_json: JSON.stringify(envelope.content_json), sha256: JSON.stringify(envelope.sha256), signature: studioCanonicalObject(Object.fromEntries(Object.entries(envelope.signature).map(([key, value]) => [key, JSON.stringify(value)]))) });
  if (canonicalEnvelope !== new TextDecoder("utf-8", { fatal: true }).decode(rawManifest)) throw new Error("Experience signed envelope is not canonical.");
  if (count !== manifest.files.length + 1) throw new ExperienceFileRefusal("assets");
  const envelope_sha256 = await experienceSha256(rawManifest.buffer);
  const initial = await member(blob, 0, { file: "manifest.json", byte_length: manifestSize, sha256: envelope_sha256 }, signal), directory = [initial.central];
  let offset = initial.end;
  const metadata = new Map<ExperienceFilename, Uint8Array<ArrayBuffer>>(), media = new Map<ExperienceFilename, Blob>();
  for (const file of manifest.files) {
    const item = await member(blob, offset, file, signal); offset = item.end; directory.push(item.central);
    if (EXPERIENCE_METADATA.includes(file.file)) metadata.set(file.file, item.data);
    else media.set(file.file, blob.slice(item.start, item.start + file.byte_length, mediaType(file.file)));
  }
  const actualLength = directory.reduce((sum, item) => sum + item.length, 0);
  if (offset !== directoryOffset || actualLength !== directorySize) throw new Error("Experience ZIP contains unbound bytes.");
  const actual = await bytes(blob, directoryOffset, directorySize, signal);
  let cursor = 0;
  for (const expected of directory) for (const byte of expected) if (actual[cursor++] !== byte) throw new Error("Experience ZIP central identity differs.");
  /** Decode only fixed previously verified metadata; media remains in original Blob custody. */
  const text = (name: ExperienceFilename) => new TextDecoder("utf-8", { fatal: true }).decode(metadata.get(name)!);
  const { portable, content } = await parseExperienceProject(JSON.parse(text("project.json"))), receipt = parseExperienceReceipt(JSON.parse(text("receipt.json"))), rights = parseExperienceRights(JSON.parse(text("rights.json")));
  if (studioCanonicalObject(Object.fromEntries(Object.entries(portable).map(([key, value]) => [key, JSON.stringify(value)]))) !== text("project.json") || canonicalExperienceReceipt(receipt) !== text("receipt.json") || canonicalExperienceRights(rights) !== text("rights.json")) throw new Error("Experience receipt or rights metadata is not canonical.");
  if (portable.sha256 !== manifest.project_sha256 || rights.projection !== manifest.projection) throw new Error("Experience signed project or projection differs.");
  const explanation = text("README.txt");
  if (explanation !== experienceExplanation(rights)) throw new Error("Experience readable provenance differs.");
  verifyExperienceContent(portable, content, receipt, rights, manifest.files); requireUnexpiredExperienceRights(rights, now); signal.throwIfAborted();
  const audio = media.get(receipt.settings.format === "audiovisual" ? "audio.wav" : `audio.${receipt.settings.format}`)!;
  const visual = receipt.settings.format === "audiovisual" ? { preview: media.get("preview.mp4")!, poster: media.get("poster.png")! } : null;
  return { source: blob, envelope, envelope_sha256, manifest, portable, content, receipt, rights, explanation, media, audio, visual };
}
