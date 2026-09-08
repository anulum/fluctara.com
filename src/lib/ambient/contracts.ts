// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Browser ambient interval contracts

import type { WireCarrier } from "./carrier";

/**
 * Quietest bed level the wire contract accepts, in decibels.
 *
 * A bound of the contract rather than of the adapter that happens to enforce it:
 * the backend's `MIN_BED_GAIN_DB` bounds the same field, and a bed quieter than
 * this is not quiet but off, which a configuration says by omission.
 */
export const MIN_BED_GAIN_DB = -60;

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
/**
 * A request that also declares the carrier the bed will play under.
 *
 * v1 carries only the interval, so a server receiving it has nothing to decide a
 * bed's level against. This version carries the schedule and the level the plan
 * asks for; the level actually granted comes back in the header, and it is that
 * number the bed plays at.
 */
export interface AmbientRequestV2 extends Omit<AmbientRequest, "schema_version"> {
  /** Discriminator for carrier-aware admission requests. */
  schema_version: "fluctara.ambient-chunk-request.v2";
  /** Declared carrier schedule against which the server bounds the bed. */
  carrier: WireCarrier;
  /** Requested bed level in decibels, subject to server reduction. */
  bed_gain_db: number;
}

/** Either request version, distinguished only by the version it declares. */
export type AmbientAnyRequest = AmbientRequest | AmbientRequestV2;

/**
 * Request fields that describe the ask rather than the audio, so no header echoes them.
 *
 * Anything comparing a header against the request that asked for it must skip
 * these, or every v2 chunk is rejected as mismatched and the bed never plays. It
 * is one list because it was very nearly three: the decoder, the queue and the
 * backend's own header construction each have to make the same exclusion.
 */
export const REQUEST_ONLY_FIELDS = ["schema_version", "carrier", "bed_gain_db"];

/** Header authenticates identity against the requested catalogue entry. */
export interface AmbientHeader extends AmbientSource, Omit<AmbientRequest, "schema_version"> {
  schema_version: "fluctara.ambient-chunk.v1";
  channels: 1;
  encoding: "f32le";
  pcm_sha256: string;
}
/**
 * Header for a v2 request, carrying the level the server admitted the bed at.
 *
 * The bed plays at `admitted_bed_gain_db`, never at what the request asked for.
 * The two differ whenever the carrier left less room than the plan wanted, and a
 * client that applied its own number instead would be playing a mix no server
 * ever agreed to.
 */
export interface AmbientHeaderV2 extends Omit<AmbientHeader, "schema_version"> {
  /** Discriminator for a chunk carrying a server-admitted gain. */
  schema_version: "fluctara.ambient-chunk.v2";
  /** Maximum bed gain in decibels authorised for this carrier. */
  admitted_bed_gain_db: number;
}

/** Either header version, matched to the version of the request that asked. */
export type AmbientAnyHeader = AmbientHeader | AmbientHeaderV2;

/** Validated mono PCM owned by the browser until transferred to the worklet. */
export interface AmbientChunk {
  header: AmbientAnyHeader;
  pcm: Float32Array<ArrayBuffer>;
}
/** Maximum encoded packet size, including the bounded JSON envelope. */
export const MAX_PACKET_BYTES = 4 + 65536 + 96000 * 4;

/** Reject non-integer and out-of-range frames before allocating PCM. */
export function isFrame(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

/** Curves the player can schedule; the wire carries these and nothing else. */
const CURVES = ["linear", "logarithmic", "raised-cosine", "hold"];

/**
 * Check a declared carrier the way the server will.
 *
 * The server decides the bed's level from this, so a malformed carrier must fail
 * here rather than travel and be refused as an opaque 422 — and a carrier the
 * client would not have declared must never be sent at all.
 */
function validCarrier(carrier: WireCarrier): boolean {
  if (typeof carrier !== "object" || carrier === null || typeof carrier.loop !== "boolean") return false;
  if (!Array.isArray(carrier.scenes) || carrier.scenes.length < 1 || carrier.scenes.length > 64) return false;
  return carrier.scenes.every((scene) =>
    Object.keys(scene).length === 4 &&
    Number.isSafeInteger(scene.duration_ms) && scene.duration_ms >= 1 &&
    Number.isSafeInteger(scene.transition_in_ms) && scene.transition_in_ms >= 0 &&
    scene.transition_in_ms <= scene.duration_ms &&
    CURVES.includes(scene.transition_curve) &&
    typeof scene.body === "object" && scene.body !== null &&
    typeof scene.body.amplitude === "number" && scene.body.amplitude > 0 &&
    scene.body.amplitude <= 1);
}

/** Check the wire request at runtime, including unknown fields. */
export function validateAmbientRequest(request: AmbientAnyRequest): void {
  const keys = ["schema_version", "source_id", "source_version", "sample_rate_hz",
    "start_frame", "frame_count", "request_id", "playback_epoch", "selection_revision"];
  const versioned = request.schema_version === "fluctara.ambient-chunk-request.v2"
    ? [...keys, "carrier", "bed_gain_db"] : keys;
  if (Object.keys(request).length !== versioned.length || versioned.some((key) => !(key in request)) ||
      (request.schema_version !== "fluctara.ambient-chunk-request.v1" &&
       request.schema_version !== "fluctara.ambient-chunk-request.v2") ||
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
  if (request.schema_version === "fluctara.ambient-chunk-request.v2" &&
      (!validCarrier(request.carrier) || typeof request.bed_gain_db !== "number" ||
       !Number.isFinite(request.bed_gain_db) || request.bed_gain_db > 0 ||
       request.bed_gain_db < MIN_BED_GAIN_DB)) {
    throw new Error("Invalid ambient request");
  }
}
