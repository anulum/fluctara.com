// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Wire format for locally observed delivery checkpoints.
import type { DeliveryEventInput } from "./api";
import type { VisualDoseEvidence } from "./visual-dose";

/** Checkpoints a browser executor may append to a server delivery receipt. */
export type DeliveryCheckpoint = "compiled" | "delivered" | "stopped";

/** Metadata values a checkpoint may carry; the receipt API accepts no nesting. */
export type DeliveryMetadata = Record<string, boolean | number | string>;

/** Uncertainty claimed for a browser wall clock, in nanoseconds. */
const WALL_CLOCK_UNCERTAINTY_NS = 1_000_000;

/** Longest event identity the receipt API accepts. */
const EVENT_ID_MAX_CHARS = 128;

/**
 * Describe an observation instant on the browser wall clock.
 *
 * The clock is reported as observed rather than aligned: a browser cannot claim
 * a disciplined time source, so the uncertainty is stated instead of hidden.
 *
 * @param ticks Milliseconds since the Unix epoch; defaults to now.
 * @returns The scientific-time envelope the delivery API expects.
 */
export function deliveryTime(ticks = Date.now()) {
  return {
    schema: "fluctara.scientific-time.v1" as const,
    role: "utc_wall" as const,
    origin: "wall_clock_observed" as const,
    domain_id: "browser.wall-clock.ms" as const,
    epoch_id: "unix" as const,
    ticks,
    sequence: null,
    uncertainty_ns: WALL_CLOCK_UNCERTAINTY_NS,
  };
}

/**
 * Build an event identity that is unique per append and safe to replay.
 *
 * The identity doubles as the idempotency key, so a retried append after a lost
 * response cannot create a second checkpoint.
 *
 * @param prefix Caller-meaningful prefix; truncated so the result stays in range.
 * @returns An identity of at most {@link EVENT_ID_MAX_CHARS} characters.
 */
export function eventIdentity(prefix: string): string {
  const suffix = globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random()}`;
  return `${prefix.slice(0, 80)}-${suffix}`.slice(0, EVENT_ID_MAX_CHARS);
}

/**
 * Build one delivery checkpoint for a single channel.
 *
 * A `compiled` checkpoint is what the compiler declared; `delivered` and
 * `stopped` are what the browser executor observed. The two are never conflated:
 * only the declared checkpoint reports the compiler as its observation layer,
 * and only an observed one carries the browser-executor marker.
 *
 * @param checkpoint Which checkpoint this event records.
 * @param channelId Channel the checkpoint applies to.
 * @param deviceId Capability identity the compilation resolved to.
 * @param eventId Identity and idempotency key; see {@link eventIdentity}.
 * @param ticks Observation instant in Unix milliseconds; defaults to now.
 * @param metadata Extra flat key/value evidence to carry with the checkpoint.
 * @param reasonCode Stop reason; ignored unless the checkpoint is `stopped`.
 * @returns The event payload accepted by the delivery-receipt API.
 */
export function deliveryEvent(
  checkpoint: DeliveryCheckpoint,
  channelId: string,
  deviceId: string,
  eventId: string,
  ticks = Date.now(),
  metadata: DeliveryMetadata = {},
  reasonCode: string | null = null,
): DeliveryEventInput {
  const declared = checkpoint === "compiled";
  return {
    event_id: eventId,
    idempotency_key: eventId,
    channel_id: channelId,
    device_ref: deviceId,
    checkpoint,
    availability: declared ? "declared" : "observed",
    observation_layer: declared ? "compiler" : "executor",
    observed_at: deliveryTime(ticks),
    clock_alignment: {
      state: "unaligned",
      correction_ref: null,
      residual_uncertainty_ns: WALL_CLOCK_UNCERTAINTY_NS,
    },
    reason_code: checkpoint === "stopped" ? (reasonCode ?? "user_local_stop") : null,
    delivery_fraction: checkpoint === "delivered" ? 1 : null,
    metadata: { browser_local_executor: !declared, ...metadata },
  };
}

/**
 * Flatten visual-dose evidence into checkpoint metadata.
 *
 * Absent evidence is reported as an explicit unavailability marker rather than
 * as zeroed measurements, so a receipt never reads as if timing had been
 * observed when it was not. The efficacy flag records that these are host
 * timing observations and not a claim about any effect on the viewer.
 *
 * @param evidence Observations captured by the visual runtime, or null.
 * @returns Flat metadata for {@link deliveryEvent}.
 */
export function visualMetadata(evidence: VisualDoseEvidence | null): DeliveryMetadata {
  return evidence
    ? {
        visual_profile_sha256: evidence.profile_sha256,
        visual_calibration_id: evidence.calibration_id,
        visual_observed_refresh_hz: evidence.observed_refresh_hz,
        visual_frame_count: evidence.frame_count,
        visual_dropped_frames: evidence.dropped_frames,
        visual_vrr_observed: evidence.variable_refresh_observed,
        visual_max_frame_interval_ms: evidence.maximum_frame_interval_ms,
        visual_viewing_distance_m: evidence.viewing_distance_m,
        visual_horizontal_field_deg: evidence.horizontal_field_deg,
        visual_vertical_field_deg: evidence.vertical_field_deg,
        visual_ambient_illuminance_lx: evidence.ambient_illuminance_lx,
        visual_luminance_uncertainty_percent: evidence.luminance_uncertainty_percent,
        visual_timing_uncertainty_ms: evidence.timing_uncertainty_ms,
        visual_browser_timing_host_observed: true,
        visual_efficacy_unverified: true,
      }
    : { visual_browser_timing_unavailable: true };
}
