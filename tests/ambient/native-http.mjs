// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Native interval delivery with controlled browser-test outage
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";

/** Retain only the twelve-second native fixture; never synthesise missing intervals. */
export function nativeDelivery(source) {
  const wire = readFileSync("tests/ambient/native-stream.bin");
  const parts = [];
  for (let offset = 0; offset < wire.length;) {
    const size = wire.readUInt32LE(offset);
    const packet = wire.subarray(offset + 4, offset + 4 + size);
    parts.push(packet.subarray(4 + packet.readUInt32LE(0)));
    offset += size + 4;
  }
  const pcm = Buffer.concat(parts);
  const pending = new Set();
  const requests = [];
  let interrupted = true;
  function deliver(entry) {
    const { input, response } = entry;
    const end = input.start_frame + input.frame_count;
    if ((interrupted && end > 4 * 44100) || end * 4 > pcm.length) return;
    const payload = pcm.subarray(input.start_frame * 4, end * 4);
    const header = Buffer.from(JSON.stringify({ ...input, ...source,
      schema_version: "fluctara.ambient-chunk.v1", channels: 1, encoding: "f32le",
      pcm_sha256: createHash("sha256").update(payload).digest("hex") }));
    const prefix = Buffer.alloc(4);
    prefix.writeUInt32LE(header.length);
    response.writeHead(200, { "Content-Type": "application/octet-stream" });
    response.end(Buffer.concat([prefix, header, payload]));
    pending.delete(entry);
  }
  return {
    pcm, requests,
    reset() {
      for (const { response } of pending) response.destroy();
      pending.clear();
      requests.length = 0;
      interrupted = true;
    },
    release() { interrupted = false; for (const entry of pending) deliver(entry); },
    accept(input, response) {
      if (input.source_id !== source.source_id || input.source_version !== source.source_version ||
          input.sample_rate_hz !== 44100 || !Number.isSafeInteger(input.start_frame) || input.start_frame < 0 ||
          !Number.isSafeInteger(input.frame_count) || input.frame_count < 1 || input.frame_count > 88200 ||
          requests.length >= 64 || pending.size >= 4) {
        response.writeHead(422).end(); return;
      }
      requests.push({ start: input.start_frame, count: input.frame_count, id: input.request_id });
      const entry = { input, response };
      pending.add(entry);
      response.on("close", () => pending.delete(entry));
      deliver(entry);
    },
  };
}
