// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Native ambient wire integrity tests
// @vitest-environment node

import { describe, expect, it } from "vitest";
import { createHash } from "node:crypto";
import { nativePackets } from "../../../tests/ambient/fixtures";
import { parseAmbientPacket } from "./packet";

const fixture = nativePackets[0];
function editHeader(edit: (header: Record<string, unknown>) => void, pcm?: ArrayBuffer): ArrayBuffer {
  const length = new DataView(fixture.packet).getUint32(0, true);
  const header = JSON.parse(new TextDecoder().decode(new Uint8Array(fixture.packet, 4, length)));
  edit(header);
  const encoded = new TextEncoder().encode(JSON.stringify(header));
  const payload = new Uint8Array(pcm ?? fixture.packet.slice(4 + length));
  const result = new Uint8Array(4 + encoded.length + payload.length);
  new DataView(result.buffer).setUint32(0, encoded.length, true);
  result.set(encoded, 4);
  result.set(payload, 4 + encoded.length);
  return result.buffer;
}

describe("ambient binary packets", () => {
  it.each(nativePackets)("decodes actual native $source.kind at $request.sample_rate_hz Hz", async ({ packet, request, source }) => {
    const chunk = await parseAmbientPacket(packet, request, source);
    expect(chunk.pcm.length).toBe(request.frame_count);
    expect(chunk.pcm.every(Number.isFinite)).toBe(true);
    expect(chunk.pcm.some((sample) => sample !== 0)).toBe(true);
    expect(chunk.header.source_manifest_sha256).toBe(source.source_manifest_sha256);
  });
  it("rejects truncation, trailing bytes, header bounds, invalid JSON and UTF-8", async () => {
    const invalidUtf8 = fixture.packet.slice(0);
    new Uint8Array(invalidUtf8)[4] = 255;
    const invalidJson = fixture.packet.slice(0);
    new Uint8Array(invalidJson)[4] = 0;
    for (const packet of [new ArrayBuffer(0), new ArrayBuffer(500000), fixture.packet.slice(0, -1),
      new ArrayBuffer(4), invalidUtf8, invalidJson,
      editHeader((header) => { header.extra = "unknown"; })]) {
      await expect(parseAmbientPacket(packet, fixture.request, fixture.source)).rejects.toThrow(/integrity/);
    }
  });
  it("rejects altered identity and digest before returning any audio", async () => {
    for (const key of ["request_id", "playback_epoch", "selection_revision", "start_frame", "sample_rate_hz",
      "source_id", "source_version", "seed", "channels", "encoding", "pcm_sha256", "source_manifest_sha256"]) {
      await expect(parseAmbientPacket(editHeader((header) => { header[key] = "wrong"; }), fixture.request, fixture.source)).rejects.toThrow(/integrity/);
    }
    const changed = fixture.packet.slice(0);
    new Uint8Array(changed)[changed.byteLength - 1] ^= 1;
    await expect(parseAmbientPacket(changed, fixture.request, fixture.source)).rejects.toThrow(/integrity/);
  });
  it("rejects JSON scalar headers", async () => {
    const header = new TextEncoder().encode("null");
    const packet = new Uint8Array(4 + header.length + fixture.request.frame_count * 4);
    new DataView(packet.buffer).setUint32(0, header.length, true);
    packet.set(header, 4);
    await expect(parseAmbientPacket(packet.buffer, fixture.request, fixture.source)).rejects.toThrow(/integrity/);
  });
  it("rejects nonfinite samples even when payload hash agrees", async () => {
    const length = new DataView(fixture.packet).getUint32(0, true);
    for (const value of [NaN, Infinity, -Infinity]) {
      const pcm = fixture.packet.slice(length + 4);
      new DataView(pcm).setFloat32(0, value, true);
      const packet = editHeader((header) => { header.pcm_sha256 = createHash("sha256").update(new Uint8Array(pcm)).digest("hex"); }, pcm);
      await expect(parseAmbientPacket(packet, fixture.request, fixture.source)).rejects.toThrow(/integrity/);
    }
  });
});
