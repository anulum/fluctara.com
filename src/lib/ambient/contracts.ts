// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Browser ambient interval contracts

/** Supported native output rates; no implicit resampling. */
export type AmbientRate = 44100 | 48000;
/** Procedural source families, not field recordings. */
export type AmbientKind = "rain" | "forest" | "stream" | "ocean" | "wind" | "fire" | "night";
/** Immutable source metadata supplied by the governed source catalogue. */
export interface AmbientSource {
  source_id: string;
  source_version: string;
  kind: AmbientKind;
  seed: string;
  generator_version: string;
  approved_use_window_seconds: number;
  source_manifest_sha256: string;
}
/** Two-second maximum request with transport and selection custody. */
export interface AmbientRequest {
  schema_version: "fluctara.ambient-chunk-request.v1";
  source_id: string;
  source_version: string;
  sample_rate_hz: AmbientRate;
  start_frame: number;
  frame_count: number;
  request_id: string;
  playback_epoch: number;
  selection_revision: number;
}
/** Header authenticates identity against the requested catalogue entry. */
export interface AmbientHeader extends AmbientSource, Omit<AmbientRequest, "schema_version"> {
  schema_version: "fluctara.ambient-chunk.v1";
  channels: 1;
  encoding: "f32le";
  pcm_sha256: string;
}
/** Validated mono PCM owned by the browser until transferred to the worklet. */
export interface AmbientChunk {
  header: AmbientHeader;
  pcm: Float32Array<ArrayBuffer>;
}
/** Maximum encoded packet size, including the bounded JSON envelope. */
export const MAX_PACKET_BYTES = 4 + 65536 + 96000 * 4;

/** Reject non-integer and out-of-range frames before allocating PCM. */
export function isFrame(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

/** Check the wire request at runtime, including unknown fields. */
export function validateAmbientRequest(request: AmbientRequest): void {
  const keys = ["schema_version", "source_id", "source_version", "sample_rate_hz",
    "start_frame", "frame_count", "request_id", "playback_epoch", "selection_revision"];
  if (Object.keys(request).length !== keys.length || keys.some((key) => !(key in request)) ||
      request.schema_version !== "fluctara.ambient-chunk-request.v1" ||
      typeof request.source_id !== "string" || !/^[a-z0-9-]{1,80}$/.test(request.source_id) ||
      typeof request.source_version !== "string" || request.source_version.length > 32 ||
      !/^[0-9]+\.[0-9]+\.[0-9]+$/.test(request.source_version) ||
      typeof request.request_id !== "string" || !/^[A-Za-z0-9_-]{1,64}$/.test(request.request_id) ||
      (request.sample_rate_hz !== 44100 && request.sample_rate_hz !== 48000) ||
      !isFrame(request.start_frame) || !isFrame(request.frame_count) || request.frame_count === 0 ||
      request.frame_count > 2 * request.sample_rate_hz ||
      !isFrame(request.start_frame + request.frame_count) ||
      !isFrame(request.playback_epoch) || !isFrame(request.selection_revision)) {
    throw new Error("Invalid ambient request");
  }
}
