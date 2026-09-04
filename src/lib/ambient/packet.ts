// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Strict ambient binary decoder

import { isFrame, MAX_PACKET_BYTES, validateAmbientRequest } from "./contracts";
import type { AmbientChunk, AmbientHeader, AmbientRequest, AmbientSource } from "./contracts";

/** A corrupt or mismatched packet must never be retried as a transport failure. */
export class AmbientIntegrityError extends Error {
  constructor() { super("Ambient audio failed integrity validation. Select the source again."); }
}

function headerMatches(value: unknown, request: AmbientRequest, source: AmbientSource): value is AmbientHeader {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const header = value as Record<string, unknown>;
  const identity = Object.fromEntries(Object.entries(request).filter(([key]) => key !== "schema_version"));
  const expected = { ...identity, ...source, schema_version: "fluctara.ambient-chunk.v1", channels: 1, encoding: "f32le" };
  return Object.keys(header).length === Object.keys(expected).length + 1 &&
    Object.entries(expected).every(([key, field]) => header[key] === field) &&
    typeof header.pcm_sha256 === "string" && /^[0-9a-f]{64}$/.test(header.pcm_sha256) &&
    typeof source.source_manifest_sha256 === "string" && /^[0-9a-f]{64}$/.test(source.source_manifest_sha256) &&
    typeof source.seed === "string" && /^[0-9]{1,20}$/.test(source.seed) &&
    ["rain", "forest", "stream", "ocean", "wind", "fire", "night"].includes(source.kind) &&
    typeof source.generator_version === "string" && source.generator_version.length > 0 &&
    source.generator_version.length <= 80 &&
    source.source_id === request.source_id && source.source_version === request.source_version &&
    isFrame(source.approved_use_window_seconds) && source.approved_use_window_seconds > 0 &&
    isFrame(source.approved_use_window_seconds * request.sample_rate_hz) &&
    request.start_frame + request.frame_count <= source.approved_use_window_seconds * request.sample_rate_hz;
}

/** Decode one exact interval after matching catalogue identity and raw-byte SHA-256. */
export async function parseAmbientPacket(
  packet: ArrayBuffer, request: AmbientRequest, source: AmbientSource,
): Promise<AmbientChunk> {
  validateAmbientRequest(request);
  if (packet.byteLength < 4 || packet.byteLength > MAX_PACKET_BYTES) throw new AmbientIntegrityError();
  const view = new DataView(packet);
  const size = view.getUint32(0, true);
  if (size === 0 || size > 65536 || packet.byteLength !== 4 + size + request.frame_count * 4) {
    throw new AmbientIntegrityError();
  }
  let header: unknown;
  try {
    header = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(new Uint8Array(packet, 4, size)));
  } catch { throw new AmbientIntegrityError(); }
  if (!headerMatches(header, request, source)) throw new AmbientIntegrityError();
  const payload = packet.slice(4 + size);
  const hash = await crypto.subtle.digest("SHA-256", payload);
  const hex = Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, "0")).join("");
  if (hex !== header.pcm_sha256) throw new AmbientIntegrityError();
  const pcm = new Float32Array(request.frame_count);
  const samples = new DataView(payload);
  for (let frame = 0; frame < pcm.length; frame++) {
    const value = samples.getFloat32(frame * 4, true);
    if (!Number.isFinite(value)) throw new AmbientIntegrityError();
    pcm[frame] = value;
  }
  return { header, pcm };
}
