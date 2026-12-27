// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Actual audiovisual archive and corruption refusal
import * as fc from "fast-check";
import { beforeAll, expect, it, vi } from "vitest";
import { commands } from "vitest/browser";
import { readStudioAudiovisualPreview } from "../src/lib/studio-export-archive";
import { StudioAudioExports } from "../src/lib/studio-export-client";
import type { StudioAudioExportJob } from "../src/lib/studio-export-contract";
import { studioProjects } from "../src/lib/studio-projects";
import { HANGING_STEP_MS } from "../config/test/limits";

let original!: Blob, job!: StudioAudioExportJob, raw!: Uint8Array<ArrayBuffer>;
let central = 0;
const signal = () => new AbortController().signal;

/** Locate stored entries for independent payload checks and targeted corruption. */
function entries() {
  const view = new DataView(raw.buffer);
  const result: { name: string; central: number; local: number; data: number; size: number }[] = [];
  let cursor = central;
  for (let index = 0; index < 7; index++) {
    const nameLength = view.getUint16(cursor + 28, true), extra = view.getUint16(cursor + 30, true);
    const comment = view.getUint16(cursor + 32, true), local = view.getUint32(cursor + 42, true);
    const name = new TextDecoder().decode(raw.subarray(cursor + 46, cursor + 46 + nameLength));
    result.push({ name, central: cursor, local, data: local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true), size: view.getUint32(cursor + 24, true) });
    cursor += 46 + nameLength + extra + comment;
  }
  return result;
}

/** Preserve deliberately corrupted declaration sizes so the inner reader is actually reached. */
function altered(bytes: Uint8Array<ArrayBuffer>) {
  const changed = { ...job, receipt: { ...job.receipt!, artifact: { ...job.receipt!.artifact, byte_length: bytes.length } } };
  return readStudioAudiovisualPreview(new Blob([bytes], { type: "application/zip" }), changed, signal());
}

beforeAll(async () => {
  const owner = (await commands.selectCymaticsAccount(0)).id, api = new StudioAudioExports(owner);
  const saved = await studioProjects.save({ schema_version: "fluctara.studio-project.v1", title: "Actual archive qualification",
    settings: { generator_schema: "audio-generators.v1", generator: "binaural", parameters: { duration_s: 0.1, sample_rate: 44100 } }, source_refs: [] }, crypto.randomUUID(), null, signal());
  const capabilities = await api.audiovisualCapabilities(signal());
  expect(capabilities.available).toBe(true);
  job = await api.submit(saved, { format: "audiovisual", bit_depth: 24, cycles: 1, video: {
    width: 640, height: 360, frame_rate: { numerator: 30000, denominator: 1001 },
    scenes: [{ start_audio_frame: 0, figure: capabilities.figures[0].id, seed: 42 }],
  } }, crypto.randomUUID(), signal());
  const deadline = Date.now() + HANGING_STEP_MS;
  while ((job.state === "queued" || job.state === "running") && Date.now() < deadline) {
    await new Promise(resolve => setTimeout(resolve, 50));
    job = await api.read(job.operation_id, signal());
  }
  expect(job.state).toBe("succeeded");
  original = await api.download(job, signal());
  raw = new Uint8Array(await original.arrayBuffer());
  central = new DataView(raw.buffer).getUint32(raw.length - 6, true);
  expect((await readStudioAudiovisualPreview(original, job, signal())).poster.size).toBeGreaterThan(0);
});

it("returns only the actual verified original poster and short video roles", async () => {
  const preview = await readStudioAudiovisualPreview(original, job, signal());
  expect(preview.poster.type).toBe("image/png"); expect(preview.video.type).toBe("video/mp4");
  expect(Array.from(new Uint8Array(await preview.poster.slice(0, 8).arrayBuffer()))).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
});

it.each(["footer", "disk", "count", "comment", "directory-size", "directory-offset", "central-header", "flags", "compression", "size", "name-bound", "extra-bound", "entry-comment", "entry-disk", "permissions", "offset", "unknown-role", "duplicate-role", "local-header", "local-flags", "local-method", "local-crc", "local-name", "local-size", "local-uncompressed-size", "ordinary-size-corrupt-poster", "zip64-size", "overlap", "poster-bytes"])("refuses changed actual archive %s", async fault => {
  const bytes = new Uint8Array(raw), view = new DataView(bytes.buffer);
  const entry = entries()[0], footer = bytes.length - 22;
  if (fault === "footer") view.setUint32(footer, 0, true);
  else if (fault === "disk") view.setUint16(footer + 4, 1, true);
  else if (fault === "count") view.setUint16(footer + 8, 6, true);
  else if (fault === "comment") view.setUint16(footer + 20, 1, true);
  else if (fault === "directory-size") view.setUint32(footer + 12, 65537, true);
  else if (fault === "directory-offset") view.setUint32(footer + 16, central + 1, true);
  else if (fault === "central-header") view.setUint32(central, 0, true);
  else if (fault === "flags") view.setUint16(central + 8, 1, true);
  else if (fault === "compression") view.setUint16(central + 10, 8, true);
  else if (fault === "size") view.setUint32(central + 24, entry.size + 1, true);
  else if (fault === "name-bound") view.setUint16(central + 28, 65, true);
  else if (fault === "extra-bound") view.setUint16(central + 30, 1025, true);
  else if (fault === "entry-comment") view.setUint16(central + 32, 1, true);
  else if (fault === "entry-disk") view.setUint16(central + 34, 1, true);
  else if (fault === "permissions") view.setUint32(central + 38, 0xa1800000, true);
  else if (fault === "offset") view.setUint32(central + 42, 1, true);
  else if (fault === "unknown-role") bytes[central + 46] = 120;
  else if (fault === "duplicate-role") {
    const master = entries().find(row => row.name === "master.nut")!;
    bytes.set(new TextEncoder().encode("poster.png"), master.central + 46);
  } else if (fault === "local-header") view.setUint32(entry.local, 0, true);
  else if (fault === "local-flags") view.setUint16(entry.local + 6, 1, true);
  else if (fault === "local-method") view.setUint16(entry.local + 8, 8, true);
  else if (fault === "local-crc") view.setUint32(entry.local + 14, view.getUint32(entry.local + 14, true) ^ 1, true);
  else if (fault === "local-name") bytes[entry.local + 30] ^= 1;
  else if (fault === "local-size") view.setUint32(entry.local + 18, 0, true);
  else if (fault === "local-uncompressed-size") {
    view.setUint32(entry.local + 18, entry.size, true);
    view.setUint32(entry.local + 22, entry.size + 1, true);
  } else if (fault === "ordinary-size-corrupt-poster") {
    view.setUint32(entry.local + 18, entry.size, true);
    view.setUint32(entry.local + 22, entry.size, true);
    bytes[entries().find(row => row.name === "poster.png")!.data] ^= 1;
  }
  else if (fault === "zip64-size") view.setBigUint64(entry.local + 30 + entry.name.length + 4, BigInt(entry.size + 1), true);
  else if (fault === "overlap") {
    const oversized = central + 1 - entry.data;
    view.setUint32(central + 20, oversized, true); view.setUint32(central + 24, oversized, true);
    view.setBigUint64(entry.local + 30 + entry.name.length + 4, BigInt(oversized), true);
    view.setBigUint64(entry.local + 30 + entry.name.length + 12, BigInt(oversized), true);
  } else if (fault === "poster-bytes") bytes[entries().find(row => row.name === "poster.png")!.data] ^= 1;
  await expect(altered(bytes)).rejects.toThrow();
});

it.each(["publication", "input-digest", "inner-manifest", "asset-role", "asset-field", "asset-file", "asset-digest"])("refuses changed actual delivery %s", async fault => {
  const bytes = new Uint8Array(raw), entry = entries().find(row => row.name === "delivery.json")!;
  const text = new TextDecoder().decode(bytes.subarray(entry.data, entry.data + entry.size));
  let changed = text;
  if (fault === "publication") changed = text.replace("offline_candidate_not_published", "offline_candidate_not_publishex");
  else if (fault === "input-digest") changed = text.replace(job.manifest_sha256, "0".repeat(64));
  else if (fault === "inner-manifest") changed = text.replace('"width":640', '"width":642');
  else if (fault === "asset-role") changed = text.replace('"role":"poster"', '"role":"xxxxxx"');
  else if (fault === "asset-field") changed = text.replace('"role":"poster"', '"xxxx":"poster"');
  else if (fault === "asset-file") changed = text.replace('"file":"poster.png"', '"file":"pester.png"');
  else {
    const poster = entries().find(row => row.name === "poster.png")!;
    const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes.slice(poster.data, poster.data + poster.size)));
    const originalHash = Array.from(digest, byte => byte.toString(16).padStart(2, "0")).join("");
    changed = text.replace(originalHash, "0".repeat(64));
  }
  expect(changed).not.toBe(text); expect(new TextEncoder().encode(changed).length).toBe(entry.size);
  bytes.set(new TextEncoder().encode(changed), entry.data);
  await expect(altered(bytes)).rejects.toThrow();
});

it("refuses metadata and local-header reads exceeding their actual Blob bounds", async () => {
  const entry = entries().find(row => row.name === "delivery.json")!;
  const extension = 2 ** 20 + 1 - entry.size, end = entry.data + entry.size;
  const large = new Uint8Array(raw.length + extension);
  large.set(raw.subarray(0, end)); large.fill(32, end, end + extension);
  large.set(raw.subarray(end), end + extension);
  const view = new DataView(large.buffer);
  for (const row of entries()) {
    view.setUint32(row.central + extension + 42, row.local >= end ? row.local + extension : row.local, true);
  }
  view.setUint32(entry.central + extension + 20, entry.size + extension, true);
  view.setUint32(entry.central + extension + 24, entry.size + extension, true);
  view.setBigUint64(entry.local + 30 + entry.name.length + 4, BigInt(entry.size + extension), true);
  view.setBigUint64(entry.local + 30 + entry.name.length + 12, BigInt(entry.size + extension), true);
  view.setUint32(large.length - 6, central + extension, true);
  await expect(altered(large)).rejects.toThrow("metadata exceeds its bound");
  const tiny = new Uint8Array(30 + raw.length - central);
  tiny.set(raw.subarray(0, 30)); tiny.set(raw.subarray(central), 30);
  const short = new DataView(tiny.buffer);
  for (const row of entries()) short.setUint32(row.central - central + 30 + 42, 0, true);
  short.setUint32(tiny.length - 6, 30, true);
  short.setUint16(26, 64, true); short.setUint16(28, 1024, true);
  await expect(altered(tiny)).rejects.toThrow("range is invalid");
});

it("refuses incomplete roles and bytes outside the bound entries", async () => {
  const last = entries()[6], missing = new Uint8Array(last.central + 22);
  missing.set(raw.subarray(0, last.central)); missing.set(raw.subarray(raw.length - 22), last.central);
  new DataView(missing.buffer).setUint32(missing.length - 10, last.central - central, true);
  await expect(altered(missing)).rejects.toThrow("roles are incomplete");
  const gap = new Uint8Array(raw.length + 1);
  gap.set(raw.subarray(0, central)); gap.set(raw.subarray(central), central + 1);
  new DataView(gap.buffer).setUint32(gap.length - 6, central + 1, true);
  await expect(altered(gap)).rejects.toThrow("unbound bytes");
});

it("refuses foreign job declarations and a cancelled or incomplete Blob read", async () => {
  await expect(readStudioAudiovisualPreview(original, { ...job, state: "queued", receipt: null }, signal())).rejects.toThrow("no completed");
  await expect(altered(new Uint8Array(2))).rejects.toThrow("size is unsupported");
  const controller = new AbortController(); controller.abort();
  await expect(readStudioAudiovisualPreview(original, job, controller.signal)).rejects.toThrow();
  const fault = vi.spyOn(Blob.prototype, "slice").mockImplementation(() => new Blob([]));
  try { await expect(readStudioAudiovisualPreview(original, job, signal())).rejects.toThrow("incomplete"); }
  finally { fault.mockRestore(); }
});

/** Locate both preview payloads independently of the browser reader. */
function previewPayloads() {
  const listing = entries();
  /** Read original asset bytes directly from the stored entry. */
  const originalBytes = (name: string) => {
    const { data, size } = listing.find(entry => entry.name === name)!;
    return raw.subarray(data, data + size);
  };
  const poster = originalBytes("poster.png");
  const video = originalBytes("preview.mp4");
  return { poster, video };
}

/** Compare decoded assets against the original stored bytes after a transfer. */
async function checkPreview(restored: Blob, poster: Uint8Array, video: Uint8Array) {
  const preview = await readStudioAudiovisualPreview(restored, job, signal());
  expect(new Uint8Array(await preview.poster.arrayBuffer())).toEqual(poster);
  expect(new Uint8Array(await preview.video.arrayBuffer())).toEqual(video);
}

it("preserves both preview assets across blob boundaries and rejects incomplete downloads", async () => {
  const { poster, video } = previewPayloads();
  const cuts = [1, poster.byteOffset + 1, video.byteOffset + 1, central, original.size - 1];
  for (const cut of cuts) {
    const prefix = original.slice(0, cut);
    const restored = new Blob([prefix, original.slice(cut)], { type: original.type });
    await checkPreview(restored, poster, video);
    await expect(readStudioAudiovisualPreview(prefix, job, signal())).rejects.toThrow(/completed audiovisual package/);
  }
});

it("reassembles multipart downloads and refuses any missing part", async () => {
  const { poster, video } = previewPayloads();
  const boundaries = fc.uniqueArray(fc.integer({ min: 1, max: original.size - 1 }), { minLength: 2, maxLength: 8 });
  await fc.assert(fc.asyncProperty(boundaries, async cuts => {
    const offsets = [0, ...cuts.toSorted((a, b) => a - b), original.size];
    const parts = offsets.slice(1).map((end, i) => original.slice(offsets[i], end));
    const restored = new Blob(parts, { type: original.type });
    await checkPreview(restored, poster, video);
    for (const missing of parts.keys()) {
      const incomplete = new Blob(parts.filter((_, i) => i !== missing), { type: original.type });
      await expect(readStudioAudiovisualPreview(incomplete, job, signal())).rejects.toThrow(/completed audiovisual package/);
    }
  }), { numRuns: 8 });
});
