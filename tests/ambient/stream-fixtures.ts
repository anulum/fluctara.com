// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Native continuous interval fixture decoding
import { readFileSync } from "node:fs";
import type { AmbientHeader, AmbientRequest } from "../../src/lib/ambient/contracts";
import { parseAmbientPacket } from "../../src/lib/ambient/packet";
import { nativePackets } from "./fixtures";

/** Load genuine eight-second source coverage in four bounded wire intervals. */
export async function nativeStreamChunks() {
  const bytes = readFileSync("tests/ambient/native-stream.bin");
  const chunks = [];
  for (let offset = 0; offset < bytes.length;) {
    const size = bytes.readUInt32LE(offset);
    const packet = Uint8Array.from(bytes.subarray(offset + 4, offset + 4 + size)).buffer;
    const headerSize = new DataView(packet).getUint32(0, true);
    const header: AmbientHeader = JSON.parse(new TextDecoder().decode(new Uint8Array(packet, 4, headerSize)));
    const request: AmbientRequest = { ...nativePackets[0].request,
      start_frame: header.start_frame, frame_count: header.frame_count, request_id: header.request_id };
    chunks.push(await parseAmbientPacket(packet, request, nativePackets[0].source));
    offset += 4 + size;
  }
  return chunks;
}
