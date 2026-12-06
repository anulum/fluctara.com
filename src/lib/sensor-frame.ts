// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Pure fluctara.frame.v1 SignalFrame types and builder

/** Canonical schema identifier for universal biosignal frames. */
export const SIGNAL_FRAME_SCHEMA_V1 = "fluctara.frame.v1" as const;

/** Canonical schema identifier for scientific time coordinates. */
export const SCIENTIFIC_TIME_SCHEMA_V1 = "fluctara.scientific-time.v1" as const;

/** Severity level of a per-frame or per-channel signal-quality annotation. */
export type QualitySeverity = "information" | "warning" | "invalid";

/** Routing tier assigned by the backend causal sensor projector. */
export type SensorRoutingTier =
  | "inactive"
  | "tier1_sub_cycle_phase_lock"
  | "tier2_macro_control";

/** Per-frame or per-channel signal-quality annotation carried inside a SignalFrame. */
export interface SignalQualityAnnotation {
  /** Machine-readable annotation code. */
  code: string;
  /** Severity classification affecting signal quality gating. */
  severity: QualitySeverity;
  /** Zero-based channel index, or null/undefined when frame-wide. */
  channel_index?: number | null;
  /** Optional diagnostic detail. */
  detail?: string | null;
}

/** Metadata describing one channel inside a canonical SignalFrame. */
export interface SignalChannelDescriptor {
  /** Zero-based channel index within the frame. */
  index: number;
  /** Stable stream-local channel identifier. */
  channel_id: string;
  /** Open physical or physiological modality identifier. */
  measure_id: string;
  /** UCUM unit code for channel sample values. */
  unit_ucum: string;
}

/** Source provenance metadata inside a SignalFrameV1. */
export interface SignalSourceIdentity {
  /** Stable sensor or adapter instance identifier. */
  source_id: string;
  /** Open transport/device category string. */
  source_kind: string;
  /** Optional hardware manufacturer name. */
  manufacturer?: string | null;
  /** Optional hardware model name. */
  model?: string | null;
  /** Whether samples originate from a deterministic simulator rather than physical hardware. */
  simulated: boolean;
}

/** Canonical semantic role of a scientific time coordinate matching ``fluctara.contracts.frames.TimeRole``. */
export type SignalTimeRole =
  | "source_device"
  | "host_receive"
  | "experiment_corrected"
  | "utc_wall"
  | "synthetic_simulation";

/** Canonical clock origin of a scientific time coordinate matching ``fluctara.contracts.frames.TimeOrigin``. */
export type SignalTimeOrigin =
  | "device_measured"
  | "host_observed"
  | "corrected_estimate"
  | "wall_clock_observed"
  | "synthetic";

/** Scientific time coordinate inside a SignalFrameV1. */
export interface SignalTimePoint {
  /** Schema tag for scientific time v1. */
  schema: typeof SCIENTIFIC_TIME_SCHEMA_V1;
  /** Observation role of this timestamp. */
  role: SignalTimeRole;
  /** Clock origin backing the tick counter. */
  origin: SignalTimeOrigin;
  /** Clock domain identifier. */
  domain_id: string;
  /** Monotonic epoch identifier within the domain. */
  epoch_id: string;
  /** Integer tick count since epoch start. */
  ticks: number;
  /** Monotonic per-stream frame sequence number. */
  sequence: number;
  /** One-sigma timestamp uncertainty in nanoseconds. */
  uncertainty_ns: number;
}

/** Rational sampling rate inside a SignalFrameV1. */
export interface SignalSamplingRate {
  /** Sampling rate numerator in hertz. */
  numerator_hz: number;
  /** Sampling rate integer denominator. */
  denominator: number;
}

/** Numeric sample payload inside a SignalFrameV1. */
export interface SignalSamplePayload {
  /** Numeric sample encoding tag. */
  encoding: "float64";
  /** Flattened finite sample values. */
  values: number[];
}

/** Missing sample span inside a SignalFrameV1. */
export interface SignalMissingSpan {
  /** Zero-based starting sample index of the gap. */
  offset: number;
  /** Number of consecutive missing samples. */
  length: number;
  /** Machine-readable reason for the missing span. */
  reason: string;
}

/** Canonical fluctara.frame.v1 SignalFrame wire payload produced by browser sensors. */
export interface SignalFrameV1 {
  /** Canonical frame schema identifier. */
  schema: typeof SIGNAL_FRAME_SCHEMA_V1;
  /** Frame discriminator tag. */
  frame_type: "signal";
  /** Unique frame identifier. */
  frame_id: string;
  /** Logical sensor stream identifier. */
  stream_id: string;
  /** Hardware or simulator source provenance. */
  source: SignalSourceIdentity;
  /** Scientific timestamp and uncertainty metadata. */
  time: SignalTimePoint;
  /** Privacy classification for biosignal frames. */
  privacy_class: "health";
  /** Consent or authorization references. */
  authorization_refs: string[];
  /** Per-frame or per-channel quality annotations. */
  quality: SignalQualityAnnotation[];
  /** Applied calibration references. */
  calibration_refs: string[];
  /** Upstream transformation references. */
  transformation_refs: string[];
  /** Rational stream sampling rate. */
  sampling_rate: SignalSamplingRate;
  /** Samples per channel in this frame. */
  sample_count: number;
  /** Memory ordering of flattened samples. */
  layout: "channel_major" | "sample_major";
  /** Ordered channel descriptors. */
  channels: SignalChannelDescriptor[];
  /** Numeric sample payload. */
  samples: SignalSamplePayload;
  /** Declared missing sample spans. */
  missing: SignalMissingSpan[];
}

/** Per-channel causal phase, amplitude, quality, and tier projection returned by the server. */
export interface ProjectedChannelSummary {
  /** Stream identifier owning this channel. */
  stream_id: string;
  /** Zero-based channel index. */
  channel_index: number;
  /** Channel identifier string. */
  channel_id: string;
  /** Open modality/measure identifier. */
  measure_id: string;
  /** UCUM unit code. */
  unit_ucum: string;
  /** Resolved causal phase-estimator mode. */
  resolved_mode: "auto" | "causal_quadrature_pll" | "interval_beat_to_phase";
  /** Instantaneous wrapped phase in [0, 2π) radians. */
  phase_rad: number;
  /** Instantaneous envelope amplitude or IBI in milliseconds. */
  amplitude: number;
  /** Instantaneous angular frequency in rad/s. */
  omega_rad_s: number;
  /** Normalized signal quality in [0, 1]. */
  quality: number;
  /** Combined timing uncertainty standard deviation in seconds. */
  sigma_tau_s: number;
  /** Phase uncertainty ω·στ in radians. */
  delta_phi_rad: number;
  /** Configured transport latency in seconds. */
  latency_s: number;
  /** Control-trust routing tier assigned to this channel. */
  tier: SensorRoutingTier;
}

/** Server projection summary for one admitted SignalFrame. */
export interface FrameProjectionSummary {
  /** Schema identifier of the projection result. */
  schema: string;
  /** Source frame identifier. */
  frame_id: string;
  /** Logical sensor stream identifier. */
  stream_id: string;
  /** Effective sampling rate in hertz. */
  sample_rate_hz: number;
  /** Per-channel projection states. */
  channels: ProjectedChannelSummary[];
}

/** Parameters accepted by buildSignalFrame to construct a validated fluctara.frame.v1 payload. */
export interface BuildSignalFrameInput {
  /** Logical stream identifier (1..128 characters). */
  streamId: string;
  /** Hardware or simulator source identifier. */
  sourceId: string;
  /** Open source category string. */
  sourceKind: string;
  /** Optional hardware manufacturer name. */
  manufacturer?: string | null;
  /** Optional hardware model name. */
  model?: string | null;
  /** Monotonic clock epoch identifier. */
  epochId: string;
  /** Non-negative monotonic frame sequence integer. */
  sequence: number;
  /** Sampling-rate numerator in hertz. */
  numeratorHz: number;
  /** Optional sampling-rate denominator (defaults to 1). */
  denominator?: number;
  /** Optional clock uncertainty in nanoseconds. */
  uncertaintyNs?: number;
  /** Whether the frame is synthetic simulation data. */
  simulated?: boolean;
  /** Channel metadata descriptors. */
  channels: SignalChannelDescriptor[];
  /** Per-channel arrays of finite sample values. */
  channelValues: number[][];
  /** Optional signal quality annotations. */
  quality?: SignalQualityAnnotation[];
  /** Optional declared missing sample spans. */
  missing?: SignalMissingSpan[];
  /** Optional explicit timestamp ticks in nanoseconds. */
  ticksNs?: number;
  /** Optional explicit canonical time role (defaults to ``host_receive`` for live or ``synthetic_simulation`` for simulated frames). */
  timeRole?: SignalTimeRole;
  /** Optional explicit canonical time origin (defaults to ``host_observed`` for live or ``synthetic`` for simulated frames). */
  timeOrigin?: SignalTimeOrigin;
}

/** Construct a canonical channel-major fluctara.frame.v1 SignalFrame from per-channel arrays. */
export function buildSignalFrame(input: BuildSignalFrameInput): SignalFrameV1 {
  if (!input.streamId || input.streamId.length > 128) {
    throw new Error("streamId must contain 1 to 128 characters");
  }
  if (!Number.isInteger(input.sequence) || input.sequence < 0) {
    throw new Error("sequence must be a non-negative integer");
  }
  const denominator = input.denominator ?? 1;
  if (
    !Number.isInteger(input.numeratorHz) ||
    input.numeratorHz < 1 ||
    !Number.isInteger(denominator) ||
    denominator < 1
  ) {
    throw new Error("sampling rate numerator and denominator must be positive integers");
  }
  const rateHz = input.numeratorHz / denominator;
  if (rateHz < 1 || rateHz > 4000) {
    throw new Error("sampling rate must lie within [1, 4000] Hz");
  }
  if (input.channels.length === 0 || input.channelValues.length !== input.channels.length) {
    throw new Error("channels and channelValues must be non-empty and match in length");
  }
  const sampleCount = input.channelValues[0].length;
  if (sampleCount === 0) {
    throw new Error("each channel must carry at least one sample");
  }
  const values: number[] = [];
  for (const ch of input.channelValues) {
    if (ch.length !== sampleCount) {
      throw new Error("all channels in a SignalFrame must have identical sample counts");
    }
    for (const v of ch) {
      if (!Number.isFinite(v)) {
        throw new Error("all SignalFrame sample values must be finite numbers");
      }
      values.push(v);
    }
  }
  const simulated = input.simulated ?? false;
  const role: SignalTimeRole = simulated
    ? "synthetic_simulation"
    : (input.timeRole ?? "host_receive");
  const origin: SignalTimeOrigin = simulated
    ? "synthetic"
    : (input.timeOrigin ?? "host_observed");
  const validPair =
    (role === "source_device" && origin === "device_measured") ||
    (role === "host_receive" && origin === "host_observed") ||
    (role === "experiment_corrected" && origin === "corrected_estimate") ||
    (role === "utc_wall" && (origin === "wall_clock_observed" || origin === "corrected_estimate")) ||
    (role === "synthetic_simulation" && origin === "synthetic");
  if (!validPair) {
    throw new Error(`Incompatible SignalFrame time role (${role}) and origin (${origin})`);
  }
  const ticks =
    input.ticksNs ??
    Math.max(0, Math.round((typeof performance !== "undefined" ? performance.now() : 0) * 1e6));
  const uncertaintyNs = input.uncertaintyNs ?? 5_000_000;
  return {
    schema: SIGNAL_FRAME_SCHEMA_V1,
    frame_type: "signal",
    frame_id: `${input.streamId}:${input.sequence}`,
    stream_id: input.streamId,
    source: {
      source_id: input.sourceId,
      source_kind: input.sourceKind,
      ...(input.manufacturer !== undefined ? { manufacturer: input.manufacturer } : {}),
      ...(input.model !== undefined ? { model: input.model } : {}),
      simulated,
    },
    time: {
      schema: SCIENTIFIC_TIME_SCHEMA_V1,
      role,
      origin,
      domain_id: simulated ? `simulation:${input.sourceId}` : `browser:${input.sourceId}`,
      epoch_id: input.epochId,
      ticks,
      sequence: input.sequence,
      uncertainty_ns: uncertaintyNs,
    },
    privacy_class: "health",
    authorization_refs: [],
    quality: input.quality ?? [],
    calibration_refs: [],
    transformation_refs: [],
    sampling_rate: {
      numerator_hz: input.numeratorHz,
      denominator,
    },
    sample_count: sampleCount,
    layout: "channel_major",
    channels: input.channels,
    samples: {
      encoding: "float64",
      values,
    },
    missing: input.missing ?? [],
  };
}
