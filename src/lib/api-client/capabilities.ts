// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Backend client: device capabilities, display calibration and audio output

/**
 * Types and client methods for `/api/v1/capabilities`: the caller's discovered device
 * capabilities, the visual calibration profiles of qualified displays, the server-derived
 * render limits for the current consumer-audio route, and voluntary compatibility reports
 * with their retained corrections and value-free deletion.
 *
 * @module
 */
import { request } from "./transport";

/** Runtime availability states emitted by capability discovery. */
export type CapabilityState =
  | "present"
  | "degraded"
  | "permission_lost"
  | "firmware_drift"
  | "disconnected"
  | "unavailable";

/** Runtime identity of a discovered device, kept apart from marketing metadata. */
export interface CapabilityIdentity {
  /** Identifier of the device at runtime. */
  runtime_device_id: string;
  /** Manufacturer name, or `null` when not reported. */
  manufacturer: string | null;
  /** Model name, or `null` when not reported. */
  model_name: string | null;
  /** Firmware version, or `null` when not reported. */
  firmware_version: string | null;
  /** Catalogue adapter type the discovery layer matched, if any. */
  catalogue_type?: string | null;
  /** Whether the device matched no catalogue entry. */
  unknown_device: boolean;
}

/** One runtime permission a device's channels need. */
export interface CapabilityPermission {
  /** Permission identifier. */
  permission_id: string;
  /** Observed state of the permission. */
  state: "granted" | "denied" | "prompt_required" | "unavailable";
  /** What the permission covers. */
  scope: string;
  /** When the state was observed, in nanoseconds since the Unix epoch. */
  observed_at_ns: number;
}

/** Calibration state of one channel. */
export interface CapabilityCalibration {
  /** Whether the channel's calibration is current, expired, missing, not needed or unknown. */
  state: "current" | "expired" | "missing" | "not_applicable" | "unknown";
  /** Identifier of the calibration in force, or `null`. */
  calibration_id: string | null;
  /** When that calibration expires, in nanoseconds since the Unix epoch, or `null`. */
  expires_at_ns: number | null;
}

/** One delivery or health quantity a channel reports. */
export interface CapabilityTelemetry {
  /** Telemetry identifier. */
  telemetry_id: string;
  /** The quantity reported. */
  quantity: string;
  /** Whether the quantity is currently available. */
  available: boolean;
  /**
   * Who supplied it: `measured`, `device_reported`, `adapter_reported`, `replay`, `simulated`
   * or `unavailable`.
   */
  authority: string;
}

/** A discovered sensor or actuator channel. */
export interface CapabilityChannel {
  /** Channel identifier. */
  channel_id: string;
  /** Whether the channel senses or acts. */
  role: "sensor" | "actuator";
  /** The signal modality the channel carries. */
  modality_id: string;
  /** Body or placement sites the channel covers. */
  site_ids: string[];
  /**
   * Output qualification: `passive_read_only`, `qualified_output`, `constrained_output` or
   * `unqualified_output`.
   */
  qualification_state: string;
  /** The channel's calibration state. */
  calibration: CapabilityCalibration;
  /** Quantities the channel reports. */
  telemetry: CapabilityTelemetry[];
  /** Degraded modes that currently limit the channel. */
  degraded_mode_ids: string[];
}

/** A bounded capability reduction active under a named condition. */
export interface CapabilityDegradedMode {
  /** Mode identifier. */
  mode_id: string;
  /** Why the mode is active. */
  reason: string;
  /** Channels the mode disables. */
  disabled_channel_ids: string[];
}

/** Runtime device facts used by the cockpit preflight. */
export interface CapabilityDescriptor {
  /** Descriptor identifier. */
  descriptor_id: string;
  /** Revision of the descriptor, from 1. */
  revision: number;
  /** When the capabilities were observed, in nanoseconds since the Unix epoch. */
  observed_at_ns: number;
  /** The device's runtime identity. */
  identity: CapabilityIdentity;
  /** Current availability of the device. */
  state: CapabilityState;
  /** Who supplied the observation, with the same values as telemetry authority. */
  authority: string;
  /** Runtime permissions the channels need. */
  permissions: CapabilityPermission[];
  /** The discovered channels. */
  channels: CapabilityChannel[];
  /** Capability reductions currently active. */
  degraded_modes: CapabilityDegradedMode[];
}

/** One instrument-measured browser-drive point for an exact display setup. */
export interface VisualTransferPoint {
  /** Browser drive level, 0–1. */
  drive: number;
  /** Emitted luminance in cd/m², above 0. */
  luminance_cd_m2: number;
  /** CIE 1931 x chromaticity, between 0 and 1. */
  cie_x: number;
  /** CIE 1931 y chromaticity, between 0 and 1. */
  cie_y: number;
}

/** Measured viewing geometry and ambient light of a display setup. */
export interface VisualGeometry {
  /** Viewing distance in metres, 0.1–10. */
  viewing_distance_m: number;
  /** Horizontal visual field in degrees, up to 180. */
  horizontal_field_deg: number;
  /** Vertical visual field in degrees, up to 180. */
  vertical_field_deg: number;
  /** Ambient illuminance in lux. */
  ambient_illuminance_lx: number;
}

/** Instrument-observed refresh bounds of a display. */
export interface VisualRefresh {
  /** Lowest refresh rate in hertz. */
  minimum_hz: number;
  /** Highest refresh rate in hertz. */
  maximum_hz: number;
  /** Whether the display varies its refresh rate. */
  variable_refresh: boolean;
}

/** Expanded measurement uncertainty retained with the evidence. */
export interface VisualUncertainty {
  /** Luminance uncertainty in percent. */
  luminance_percent: number;
  /** Chromaticity uncertainty in CIE xy units. */
  chromaticity_xy: number;
  /** Timing uncertainty in milliseconds. */
  timing_ms: number;
  /** Coverage factor k of the expanded uncertainty, 1–10. */
  coverage_factor: number;
}

/** The instrument output submitted for one exact qualified display. */
export interface VisualCalibrationInput {
  /** Key that makes a retried submission replay the same revision. */
  idempotency_key: string;
  /** Profile identifier. */
  profile_id: string;
  /** Revision the submission replaces; 0 for the first. */
  expected_revision: number;
  /** Display identifier. */
  display_id: string;
  /** Digest identifying the exact display setup. */
  display_fingerprint: string;
  /** Capability descriptor revision the calibration was made against. */
  capability_revision: number;
  /** Qualification record the display holds. */
  qualification_id: string;
  /** Version of that qualification record. */
  qualification_version: number;
  /** Calibration identifier. */
  calibration_id: string;
  /** Measuring instrument identifier. */
  instrument_id: string;
  /** Reference to the instrument's own calibration certificate. */
  instrument_calibration_ref: string;
  /** When the measurement was made, as an ISO 8601 UTC timestamp. */
  measured_at: string;
  /** When the calibration expires; always after the measurement. */
  expires_at: string;
  /**
   * Drive-to-light transfer: 3 to 256 points from drive 0 to drive 1, with drive and luminance
   * both strictly increasing.
   */
  transfer: VisualTransferPoint[];
  /** Viewing geometry and ambient light. */
  geometry: VisualGeometry;
  /** Refresh bounds. */
  refresh: VisualRefresh;
  /** Measurement uncertainty. */
  uncertainty: VisualUncertainty;
}

/** Immutable optical-metrology revision accepted only for a qualified display. */
export interface VisualCalibrationProfile {
  /** Version of the calibration profile contract. */
  schema: "fluctara.visual-calibration-profile.v1";
  /** Revision of the profile, from 1. */
  revision: number;
  /** Digest of the profile. */
  profile_sha256: string;
  /** The accepted instrument output. */
  input: VisualCalibrationInput;
}

/** Privacy-minimised runtime facts for one current consumer-audio route. */
export interface ConsumerOutputObservation {
  /** Observation identifier. */
  observation_id: string;
  /** Digest identifying the output route without naming the device. */
  route_fingerprint: string;
  /** The app build that observed the route. */
  build_id: string;
  /** When the route was observed, in milliseconds since the Unix epoch. */
  observed_at_ms: number;
  /** Whether the route is active, disconnected or unknown. */
  route_state: "active" | "disconnected" | "unknown";
  /** The browser's output-enumeration permission. */
  permission: "granted" | "denied" | "prompt_required" | "unavailable";
  /** Broad class of the route; compatibility never depends on a model list. */
  route_kind: "headphones" | "speakers" | "bluetooth" | "dac" | "browser" | "other" | "unknown";
  /** Who reported the route class. */
  route_kind_authority: "measured" | "platform_reported" | "user_reported" | "unavailable";
  /** Output sample rate in hertz, or `null` when unknown. */
  sample_rate_hz: number | null;
  /** Largest channel count the route offers, or `null` when unknown. */
  max_channel_count: number | null;
  /** Output latency in seconds, or `null` when unknown. */
  output_latency_s: number | null;
  /** Operating-system family, or `null`. */
  platform_family: string | null;
  /** Browser family, or `null`. */
  browser_family: string | null;
}

/** Server-validated render limits for one exact consumer-output observation. */
export interface ConsumerOutputProfile {
  /** Version of the output profile contract. */
  schema_version: "fluctara.consumer-output-profile.v1";
  /** Profile identifier, derived from the route fingerprint. */
  profile_id: string;
  /** Revision of the profile, from 1. */
  revision: number;
  /** The observation the profile was derived from. */
  observation: ConsumerOutputObservation;
  /**
   * `adapted` when every fact is supported, `conservative` when one is unknown, unconfirmed
   * or contradictory, `blocked` when the route is disconnected.
   */
  adaptation_state: "adapted" | "conservative" | "blocked";
  /** Whether playback may start on this route. */
  playback_allowed: boolean;
  /** Whether binaural content may play: only when adapted with at least two channels. */
  binaural_eligible: boolean;
  /** Sample rate to render at in hertz: the route's rate when supported, otherwise 44,100; `null` when blocked. */
  render_sample_rate_hz: number | null;
  /**
   * Bit depth to render at: 16 at 44.1 kHz or an unsupported rate, 24 at 48 or 96 kHz, 32 at
   * 192 kHz; `null` when blocked.
   */
  render_bit_depth: 16 | 24 | 32 | null;
  /** Channels to render, or `null` when blocked. */
  render_channel_count: 1 | 2 | null;
  /** Coded reasons for the decision, at least one. */
  reason_codes: string[];
  /** When to observe the route again, five minutes after the observation, in Unix milliseconds. */
  retest_after_ms: number;
  /** Always `true`: the physical output is not verified. */
  physical_output_unverified: true;
  /** Always `true`: the user's own amplification is not controlled. */
  user_amplification_uncontrolled: true;
}

/** Voluntary tester report linked to an exact build and output-profile revision. */
export interface ConsumerOutputFeedbackInput {
  /** Version of the feedback contract. */
  schema_version: "fluctara.consumer-output-feedback.v1";
  /** Key that makes a retried submission replay the stored report. */
  idempotency_key: string;
  /** The output profile the report is about. */
  profile_id: string;
  /** Revision of that profile. */
  profile_revision: number;
  /** The app build that was tested. */
  build_id: string;
  /** When the test happened, in milliseconds since the Unix epoch. */
  tested_at_ms: number;
  /** What the tester observed, including adverse outcomes. */
  outcome: "compatible" | "degraded" | "incompatible" | "adverse" | "unknown";
  /** Stage at which the outcome was observed. */
  stage: "discovery" | "render" | "playback" | "route_change";
  /** Always `true`: the report is given voluntarily. */
  voluntary_consent: true;
  /** Free-text summary of up to 1,000 characters, or `null`. */
  summary: string | null;
}

/** One retained revision of a feedback report. */
export interface ConsumerOutputFeedbackRevision {
  /** Revision number, from 1. */
  revision: number;
  /** When the revision was made, in milliseconds since the Unix epoch. */
  corrected_at_ms: number;
  /** The report as it stood in this revision. */
  feedback: ConsumerOutputFeedbackInput;
}

/** Owner-visible report with retained user corrections. */
export interface ConsumerOutputFeedback {
  /** Feedback identifier. */
  feedback_id: string;
  /** The latest revision number. */
  current_revision: number;
  /** Every revision, the corrected ones included. */
  revisions: ConsumerOutputFeedbackRevision[];
}

/** Value-free evidence that a report was erased; its content is not kept. */
export interface ConsumerOutputFeedbackDeletion {
  /** The erased report. */
  feedback_id: string;
  /** Always `true`. */
  deleted: true;
  /** The revision that was current when it was erased. */
  deleted_revision: number;
  /** When it was erased, in milliseconds since the Unix epoch. */
  deleted_at_ms: number;
}

/** Client methods for the capability routes, merged into the shared `api` object. */
export const capabilitiesApi = {
  /** The caller's discovered devices with their runtime capabilities. */
  capabilities: () =>
    request<CapabilityDescriptor[]>("/api/v1/capabilities/devices", {}, true),

  /** The caller's visual calibration profile revisions. */
  visualCalibrations: () =>
    request<VisualCalibrationProfile[]>(
      "/api/v1/capabilities/visual-calibrations",
      {},
      true,
    ),

  /** Validate and version one current browser audio-output observation. */
  recordConsumerOutput: (body: ConsumerOutputObservation) =>
    request<ConsumerOutputProfile>(
      "/api/v1/capabilities/consumer-output/profiles",
      { method: "POST", body: JSON.stringify(body) },
      true,
    ),

  /** Store one explicitly voluntary compatibility or adverse report. */
  createConsumerOutputFeedback: (body: ConsumerOutputFeedbackInput) =>
    request<ConsumerOutputFeedback>(
      "/api/v1/capabilities/consumer-output/feedback",
      { method: "POST", body: JSON.stringify(body) },
      true,
    ),

  /** Correct a report under optimistic revision control without hiding history. */
  correctConsumerOutputFeedback: (
    feedbackId: string,
    expectedRevision: number,
    idempotencyKey: string,
    replacement: ConsumerOutputFeedbackInput,
  ) =>
    request<ConsumerOutputFeedback>(
      `/api/v1/capabilities/consumer-output/feedback/${encodeURIComponent(feedbackId)}/corrections`,
      {
        method: "POST",
        body: JSON.stringify({
          idempotency_key: idempotencyKey,
          expected_revision: expectedRevision,
          replacement,
        }),
      },
      true,
    ),

  /** Erase owner feedback content, leaving only a value-free server tombstone. */
  deleteConsumerOutputFeedback: (
    feedbackId: string,
    expectedRevision: number,
    idempotencyKey: string,
  ) =>
    request<ConsumerOutputFeedbackDeletion>(
      `/api/v1/capabilities/consumer-output/feedback/${encodeURIComponent(feedbackId)}`,
      {
        method: "DELETE",
        body: JSON.stringify({
          idempotency_key: idempotencyKey,
          expected_revision: expectedRevision,
        }),
      },
      true,
    ),
};
