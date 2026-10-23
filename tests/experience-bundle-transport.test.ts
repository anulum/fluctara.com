// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Dedicated portable experience source qualification
import { describe, expect, it } from "vitest";
import { ExperienceRequestError, parseExperienceCapabilities, parseExperienceReferencePage, parseExperienceDownloadAccess, readExperienceDownload } from "../src/lib/experience-bundle-client";
import { MAX_EXPERIENCE_BYTES } from "../src/lib/experience-bundle-contract";

/** Use genuine platform streaming responses to exercise consumer transport boundaries. */
function response(parts: readonly Uint8Array[], length: string | null = "3", media: string | null = "application/zip"): Response {
  const stream = new ReadableStream<Uint8Array>({ start(controller) { for (const part of parts) controller.enqueue(part); controller.close(); } });
  const headers: Record<string, string> = {}; if (length !== null) headers["Content-Length"] = length; if (media !== null) headers["Content-Type"] = media;
  return new Response(stream, { headers });
}
describe("actual platform download stream reader", () => {
  it("reads every bounded byte and releases the actual stream reader", async () => {
    const stream = response([new Uint8Array([1]), new Uint8Array([2, 3])], "3", "application/zip;charset=binary");
    const blob = await readExperienceDownload(stream, new AbortController().signal);
    expect([...new Uint8Array(await blob.arrayBuffer())]).toEqual([1, 2, 3]);
    expect(blob.type).toBe("application/zip"); expect(stream.body?.locked).toBe(false);
  });
  it("refuses unknown or excessive declarations and closes every stream", async () => {
    for (const length of [null, "0", "01", "+3", "1.5", String(MAX_EXPERIENCE_BYTES + 1), String(Number.MAX_SAFE_INTEGER + 1)]) {
      const stream = response([], length); await expect(readExperienceDownload(stream, new AbortController().signal)).rejects.toThrow(/declaration/); expect(stream.body?.locked).toBe(false);
    }
    for (const media of [null, "text/plain"]) await expect(readExperienceDownload(response([], "3", media), new AbortController().signal)).rejects.toThrow(/declaration/);
    await expect(readExperienceDownload(new Response(null), new AbortController().signal)).rejects.toThrow(/incomplete/);
    await expect(readExperienceDownload(response([new Uint8Array(2)]), new AbortController().signal)).rejects.toThrow(/incomplete/);
    await expect(readExperienceDownload(response([new Uint8Array(4)]), new AbortController().signal)).rejects.toThrow(/declared byte bound/);
  });
  it("interrupts a real outstanding read and releases its stream lock", async () => {
    let cancelled = false;
    const stream = new Response(new ReadableStream({ cancel() { cancelled = true; } }), { headers: { "Content-Length": "3", "Content-Type": "application/zip" } });
    const controller = new AbortController(), work = readExperienceDownload(stream, controller.signal);
    controller.abort(); await expect(work).rejects.toThrow();
    expect(cancelled).toBe(true); expect(stream.body?.locked).toBe(false);
    await expect(readExperienceDownload(response([]), controller.signal)).rejects.toThrow();
  });
});
describe("safe SDK response readers", () => {
  it("keeps current pins and flags separate from execution permission", () => {
    const row = { schema_version: "fluctara.experience-capabilities.v1", trusted_keys: {}, export_enabled: false, import_enabled: true, maximum_bytes: MAX_EXPERIENCE_BYTES };
    expect(parseExperienceCapabilities(row)).toEqual({ trusted_keys: {}, export_enabled: false, import_enabled: true });
    for (const patch of [{ schema_version: "future" }, { export_enabled: 1 }, { import_enabled: "true" }, { maximum_bytes: 3 }]) expect(() => parseExperienceCapabilities({ ...row, ...patch })).toThrow();
    for (const next_cursor of [null, "next-page"]) expect(parseExperienceReferencePage({ references: [], next_cursor }).next_cursor).toBe(next_cursor);
    for (const patch of [{ references: {} }, { references: Array(40).fill({}) }, { next_cursor: 3 }, { next_cursor: "x".repeat(1025) }]) expect(() => parseExperienceReferencePage({ references: [], next_cursor: null, ...patch })).toThrow();
  });
  it("requires a current bounded exact-file ticket", () => {
    expect(parseExperienceDownloadAccess({ ticket: "original-ticket", expires_at: 2 }, 1000)).toBe("original-ticket");
    for (const patch of [{ ticket: 3 }, { ticket: "" }, { ticket: "x".repeat(2049) }, { expires_at: "2" }, { expires_at: 1.5 }, { expires_at: 1 }]) expect(() => parseExperienceDownloadAccess({ ticket: "ticket", expires_at: 2, ...patch }, 1000)).toThrow();
    for (const status of [401, 403, 404, 409, 410, 413, 422, 503, 504, 500]) { const error = new ExperienceRequestError(status); expect(error.status).toBe(status); expect(error.message.length).toBeGreaterThan(20); }
  });
});
