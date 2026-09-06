// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Strict ambient binary decoder

import {
  isFrame, MAX_PACKET_BYTES, MIN_BED_GAIN_DB, REQUEST_ONLY_FIELDS, validateAmbientRequest,
} from "./contracts";
import type {
  AmbientAnyHeader, AmbientAnyRequest, AmbientChunk, AmbientSource,
} from "./contracts";

/** A corrupt or mismatched packet must never be retried as a transport failure. */
export class AmbientIntegrityError extends Error {
  constructor() { super("Ambient audio failed integrity validation. Select the source again."); }
}

/**
 * Check the header against the request that asked for it, version included.
 *
 * The version is matched, not tolerated in either direction. A v1 header answering
 * a v2 request means a server that ignored the declared carrier, so the bed's
 * level was enforced by nobody; a v2 header answering a v1 request describes a bed
 * this client never asked to have decided for it. Both are refused, which is how a
 * client on the wrong side of a rolling deploy reaches "unavailable" rather than
 * decoding a shape it does not understand.
 */
function headerMatches(value: unknown, request: AmbientAnyRequest, source: AmbientSource): value is AmbientAnyHeader {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const header = value as Record<string, unknown>;
  const two = request.schema_version === "fluctara.ambient-chunk-request.v2";
  const identity = Object.fromEntries(Object.entries(request)
    .filter(([key]) => !REQUEST_ONLY_FIELDS.includes(key)));
  const expected = { ...identity, ...source,
    schema_version: two ? "fluctara.ambient-chunk.v2" : "fluctara.ambient-chunk.v1",
    channels: 1, encoding: "f32le" };
  // The admitted level is bounded by what was asked for: a server may only ever
  // grant a bed less room than the plan wanted, never more.
  if (two && !(typeof header.admitted_bed_gain_db === "number" &&
      Number.isFinite(header.admitted_bed_gain_db) &&
      header.admitted_bed_gain_db <= request.bed_gain_db &&
      header.admitted_bed_gain_db >= MIN_BED_GAIN_DB)) {
    return false;
  }
  return Object.keys(header).length === Object.keys(expected).length + (two ? 2 : 1) &&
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
  packet: ArrayBuffer, request: AmbientAnyRequest, source: AmbientSource,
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
