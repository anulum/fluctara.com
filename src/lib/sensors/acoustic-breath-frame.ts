// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Acoustic breath telemetry contract, worklet message validation and canonical SignalFrame building

import {
  SCIENTIFIC_TIME_SCHEMA_V1,
  SIGNAL_FRAME_SCHEMA_V1,
  type QualitySeverity,
  type SignalMissingSpan,
  type SignalSamplePayload,
  type SignalSamplingRate,
} from "@/lib/sensor-frame";

/** Nominal 1-sigma timing uncertainty (25 ms) keeping acoustic breath strictly macro-tier. */
export const ACOUSTIC_BREATH_UNCERTAINTY_NS = 25_000_000;

/** Telemetry emission rate of the acoustic breath worklet in hertz. */
export const ACOUSTIC_BREATH_RATE_HZ = 20;

/** Minimum periodicity SNR (dB) required for Tier-2 macro breath pacing lock. */
export const ACOUSTIC_BREATH_MIN_SNR_DB = 6.0;

/** Minimum allowed macro pacer cycle scale factor when Tier-2 adaptation is opted in. */
export const ACOUSTIC_BREATH_MIN_CYCLE_SCALE = 0.85;

/** Maximum allowed macro pacer cycle scale factor when Tier-2 adaptation is opted in. */
export const ACOUSTIC_BREATH_MAX_CYCLE_SCALE = 1.15;

/** Allowed trust classes for acoustic microphone breathing (never Tier-1 sub-cycle EEG lock). */
export type AcousticBreathTrustClass = "tier2_macro_control" | "tier3_observational";

/** Machine-readable status reasons emitted by the acoustic breath worklet. */
export type AcousticBreathReason =
  | "warming_up"
  | "locked"
  | "low_signal_floor"
  | "low_periodicity_snr"
  | "no_periodic_breath"
  | "input_clipped";

/** Human-facing breath cycle quadrant derived from phase radians [0, 2*pi). */
export type AcousticBreathStage = "inhale" | "peak" | "exhale" | "trough";

/** Structured authorization reference matching schemas/fluctara.frame.v1.schema.json. */
export interface AcousticBreathAuthorizationRef {
  /** Consent or processing-authority identifier. */
  authority_id: string;
  /** Explicit declared purpose identifier. */
  purpose_id: string;
  /** Legal or consent basis identifier. */
  basis: string;
  /** Policy version under which authority was granted. */
  policy_version: string;
}

/** Canonical body/environment site descriptor matching schemas/fluctara.frame.v1.schema.json. */
export interface AcousticBreathBodySite {
  /** Open site identifier. */
  site_id: string;
  /** Laterality label or null when non-lateral. */
  laterality: string | null;
  /** Free-text sensor placement note or null. */
  placement: string | null;
}

/** Canonical axis descriptor matching schemas/fluctara.frame.v1.schema.json. */
export interface AcousticBreathAxisDescriptor {
  /** Zero-based axis index. */
  index: number;
  /** Axis identifier string. */
  axis_id: string;
  /** UCUM unit code or null. */
  unit_ucum: string | null;
}

/** Canonical channel descriptor matching schemas/fluctara.frame.v1.schema.json. */
export interface AcousticBreathChannelDescriptor {
  /** Zero-based unique channel index. */
  index: number;
  /** Stream-local channel identifier. */
  channel_id: string;
  /** Open physiological measure identifier. */
  measure_id: string;
  /** UCUM unit code. */
  unit_ucum: string;
  /** Ordered vector axes (empty for scalar channels). */
  axes: AcousticBreathAxisDescriptor[];
  /** Explicit body/environment site metadata or null. */
  body_site: AcousticBreathBodySite | null;
}

/** Canonical quality annotation matching schemas/fluctara.frame.v1.schema.json. */
export interface AcousticBreathQualityAnnotation {
  /** Machine-readable annotation code. */
  code: string;
  /** Severity classification. */
  severity: QualitySeverity;
  /** Zero-based channel index or null for frame-wide annotations. */
  channel_index: number | null;
  /** Optional diagnostic detail or null. */
  detail: string | null;
}

/** Canonical source identity matching schemas/fluctara.frame.v1.schema.json. */
export interface AcousticBreathSourceIdentity {
  /** Pseudonymous source instance identifier. */
  source_id: string;
  /** Open source category identifier. */
  source_kind: string;
  /** Manufacturer label or null. */
  manufacturer: string | null;
  /** Model label or null. */
  model: string | null;
  /** Firmware label or null. */
  firmware: string | null;
  /** Pseudonymous hardware digest or null. */
  hardware_id_hash: string | null;
  /** False for physical browser microphone streams. */
  simulated: boolean;
}

/** Canonical scientific time point matching schemas/fluctara.frame.v1.schema.json. */
export interface AcousticBreathTimePoint {
  /** Scientific time schema tag. */
  schema: typeof SCIENTIFIC_TIME_SCHEMA_V1;
  /** Host-observed receipt timestamp role. */
  role: "host_receive";
  /** Host monotonic observation origin. */
  origin: "host_observed";
  /** Clock domain identifier. */
  domain_id: string;
  /** Monotonic session epoch identifier. */
  epoch_id: string;
  /** Non-negative integer tick count in nanoseconds since audio-clock epoch. */
  ticks: number;
  /** Monotonic non-negative frame sequence number or null. */
  sequence: number | null;
  /** One-sigma timing uncertainty in nanoseconds. */
  uncertainty_ns: number;
}

/** Canonical fluctara.frame.v1 SignalFrame validated against JSON Schema & Python SignalFrame. */
export interface AcousticBreathSignalFrameV1 {
  /** Canonical measurement frame schema identifier. */
  schema: typeof SIGNAL_FRAME_SCHEMA_V1;
  /** Discriminator tag. */
  frame_type: "signal";
  /** Unique frame identifier within the session. */
  frame_id: string;
  /** Logical stream identifier. */
  stream_id: string;
  /** Source provenance metadata. */
  source: AcousticBreathSourceIdentity;
  /** Scientific time coordinate with explicit macro uncertainty. */
  time: AcousticBreathTimePoint;
  /** Sensitivity classification for physiological data. */
  privacy_class: "health";
  /** Structured processing-authority references required for any remote transport. */
  authorization_refs: AcousticBreathAuthorizationRef[];
  /** Machine-readable quality annotations. */
  quality: AcousticBreathQualityAnnotation[];
  /** Applied calibration references. */
  calibration_refs: string[];
  /** Upstream DSP transformation references. */
  transformation_refs: string[];
  /** Exact rational sampling rate in hertz. */
  sampling_rate: SignalSamplingRate;
  /** Samples per channel in this frame. */
  sample_count: number;
  /** Flattened sample memory layout. */
  layout: "channel_major" | "sample_major";
  /** Ordered canonical channel descriptors. */
  channels: AcousticBreathChannelDescriptor[];
  /** Typed finite numeric sample payload. */
  samples: SignalSamplePayload;
  /** Explicit missing-sample spans. */
  missing: SignalMissingSpan[];
}

/** Validated telemetry message emitted by the local acoustic breath AudioWorklet. */
export interface AcousticBreathTelemetry {
  /** Audio frame index since worklet start. */
  frame: number;
  /** Elapsed audio-clock timestamp in seconds. */
  timestampSec: number;
  /** Airflow-band (200-2400 Hz) RMS amplitude for the current hop. */
  envelopeRms: number;
  /** Estimated respiratory rate in breaths per minute (0 when unlocked). */
  breathRateBpm: number;
  /** Wrapped respiratory phase in [0, 2*pi) radians. */
  phaseRad: number;
  /** Estimated periodicity signal-to-noise ratio in decibels. */
  snrDb: number;
  /** Normalised periodicity confidence in [0, 1]. */
  quality: number;
  /** True only when SNR, modulation depth, and clipping checks all pass. */
  valid: boolean;
  /** Machine-readable tracking or rejection reason. */
  reason: AcousticBreathReason;
  /** Strictly bounded trust class (Tier-2 macro control or Tier-3 observational only). */
  trustClass: AcousticBreathTrustClass;
}

const KNOWN_REASONS = new Set<AcousticBreathReason>([
  "warming_up",
  "locked",
  "low_signal_floor",
  "low_periodicity_snr",
  "no_periodic_breath",
  "input_clipped",
]);

const TWO_PI = 2 * Math.PI;

/**
 * Normalise a breath phase angle in radians to [0, 2*pi).
 *
 * @param phaseRad Raw angle in radians.
 * @returns Wrapped finite phase in [0, 2*pi).
 */
export function wrapBreathPhase(phaseRad: number): number {
  if (!Number.isFinite(phaseRad)) return 0;
  const wrapped = phaseRad % TWO_PI;
  return wrapped < 0 ? wrapped + TWO_PI : wrapped;
}

/**
 * Clamp acoustic breath trust tier strictly to Tier-2 macro control or Tier-3 observational.
 *
 * Acoustic microphone breath extraction is never permitted to escalate to Tier-1
 * sub-cycle cortical phase locking regardless of upstream input.
 *
 * @param _candidate Untrusted trust-class string from a worklet message.
 * @param valid Whether SNR, modulation-depth and clipping checks passed.
 * @returns Strictly bounded AcousticBreathTrustClass.
 */
export function clampAcousticBreathTrustClass(
  _candidate: unknown,
  valid: boolean,
): AcousticBreathTrustClass {
  return valid ? "tier2_macro_control" : "tier3_observational";
}

/**
 * Validate and sanitise an untrusted message posted by breath-mic-worklet.js.
 *
 * @param raw Untrusted MessageEvent data from the AudioWorklet port.
 * @returns Validated AcousticBreathTelemetry, or null for non-telemetry / malformed messages.
 */
export function parseBreathWorkletMessage(raw: unknown): AcousticBreathTelemetry | null {
  if (!raw || typeof raw !== "object") return null;
  const record = raw as Record<string, unknown>;
  if (record.type !== "breath_frame") return null;
  const frame = Number(record.frame);
  const timestampSec = Number(record.timestampSec);
  const envelopeRms = Number(record.envelopeRms);
  const breathRateBpm = Number(record.breathRateBpm);
  const phaseRad = Number(record.phaseRad);
  const snrDb = Number(record.snrDb);
  const quality = Number(record.quality);
  if (
    !Number.isFinite(frame) ||
    !Number.isFinite(timestampSec) ||
    !Number.isFinite(envelopeRms) ||
    !Number.isFinite(breathRateBpm) ||
    !Number.isFinite(phaseRad) ||
    !Number.isFinite(snrDb) ||
    !Number.isFinite(quality)
  ) {
    return null;
  }
  const rawReason = typeof record.reason === "string" ? record.reason : "warming_up";
  const reason: AcousticBreathReason = KNOWN_REASONS.has(rawReason as AcousticBreathReason)
    ? (rawReason as AcousticBreathReason)
    : "warming_up";
  const valid =
    record.valid === true && reason === "locked" && breathRateBpm >= 3 && breathRateBpm <= 30;
  return {
    frame: Math.max(0, Math.trunc(frame)),
    timestampSec: Math.max(0, timestampSec),
    envelopeRms: Math.max(0, envelopeRms),
    breathRateBpm: valid ? breathRateBpm : 0,
    phaseRad: valid ? wrapBreathPhase(phaseRad) : 0,
    snrDb,
    quality: valid ? Math.min(1, Math.max(0, quality)) : 0,
    valid,
    reason: valid ? "locked" : reason === "locked" ? "low_periodicity_snr" : reason,
    trustClass: clampAcousticBreathTrustClass(record.trustClass, valid),
  };
}

/**
 * Build a canonical fluctara.frame.v1 SignalFrame from validated acoustic breath telemetry.
 *
 * Conforms strictly to schemas/fluctara.frame.v1.schema.json and Python
 * fluctara.contracts.frames.SignalFrame, carrying host_receive/host_observed scientific
 * time with 25 ms macro timing uncertainty and structured authorization references.
 *
 * @param telemetry Validated acoustic breath telemetry tick.
 * @param options Stream metadata, monotonic sequence counter, and optional authorization refs.
 * @returns Canonical AcousticBreathSignalFrameV1 ready for local SensorBus consumers.
 */
export function buildAcousticBreathSignalFrame(
  telemetry: AcousticBreathTelemetry,
  options: {
    sequence: number;
    epochId: string;
    streamId?: string;
    sourceId?: string;
    authorizationRefs?: AcousticBreathAuthorizationRef[];
  },
): AcousticBreathSignalFrameV1 {
  const streamId = options.streamId ?? "browser:acoustic-breath";
  const sourceId = options.sourceId ?? "browser-microphone-acoustic-breath";
  const sequence = Math.max(0, Math.trunc(options.sequence));
  const ticks = Math.max(0, Math.round(telemetry.timestampSec * 1_000_000_000));
  const quality: AcousticBreathQualityAnnotation[] = telemetry.valid
    ? [
        {
          code: "acoustic_breath_tier2_macro",
          severity: "information",
          channel_index: null,
          detail: `snr_db=${telemetry.snrDb.toFixed(1)}`,
        },
      ]
    : [
        {
          code: `acoustic_breath_${telemetry.reason}`,
          severity: telemetry.reason === "input_clipped" ? "invalid" : "warning",
          channel_index: null,
          detail: `trust=${telemetry.trustClass}`,
        },
      ];
  const airflowSite: AcousticBreathBodySite = {
    site_id: "airway.ambient_airflow",
    laterality: null,
    placement: "browser_microphone",
  };
  return {
    schema: SIGNAL_FRAME_SCHEMA_V1,
    frame_type: "signal",
    frame_id: `${streamId}:${sequence}`,
    stream_id: streamId,
    source: {
      source_id: sourceId,
      source_kind: "browser_acoustic_microphone",
      manufacturer: "Browser",
      model: "Acoustic Breath Worklet",
      firmware: null,
      hardware_id_hash: null,
      simulated: false,
    },
    time: {
      schema: SCIENTIFIC_TIME_SCHEMA_V1,
      role: "host_receive",
      origin: "host_observed",
      domain_id: "browser-audiocontext",
      epoch_id: options.epochId,
      ticks,
      sequence,
      uncertainty_ns: ACOUSTIC_BREATH_UNCERTAINTY_NS,
    },
    privacy_class: "health",
    authorization_refs: (options.authorizationRefs ?? []).map((ref) => ({
      authority_id: ref.authority_id,
      purpose_id: ref.purpose_id,
      basis: ref.basis,
      policy_version: ref.policy_version,
    })),
    quality,
    calibration_refs: [],
    transformation_refs: ["airflow_bandpass_200_2400hz", "autocorrelation_quadrature_phase"],
    sampling_rate: {
      numerator_hz: ACOUSTIC_BREATH_RATE_HZ,
      denominator: 1,
    },
    sample_count: 1,
    layout: "channel_major",
    channels: [
      {
        index: 0,
        channel_id: "breath_phase",
        measure_id: "respiration.phase",
        unit_ucum: "rad",
        axes: [],
        body_site: airflowSite,
      },
      {
        index: 1,
        channel_id: "breath_rate",
        measure_id: "respiration.rate",
        unit_ucum: "/min",
        axes: [],
        body_site: airflowSite,
      },
    ],
    samples: {
      encoding: "float64",
      values: [telemetry.phaseRad, telemetry.breathRateBpm],
    },
    missing: telemetry.valid ? [] : [{ offset: 0, length: 1, reason: telemetry.reason }],
  };
}
