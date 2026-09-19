// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Explicit synthetic acquisition observation contract

/** One channel of a fixed non-human EDF replay; not a connected sensor. */
export interface ReplayChannel {
  /** Stable identifier in the replay fixture. */
  channel_id: string;
  /** Declared unit of this channel's sample values. */
  unit_ucum: string;
}
/** Raw EDF samples with separately observed continuity and clock provenance. */
export interface ReplayFrame {
  /** Frame order in the replay stream. */
  sequence: number;
  /** Source-relative clock tick at the first sample, in nanoseconds. */
  source_ticks_ns: number;
  /** Identifier of the source clock epoch. */
  source_epoch_id: string;
  /** Host arrival clock tick, in nanoseconds. */
  arrival_ticks_ns: number;
  /** Identifier of the host arrival clock epoch. */
  arrival_epoch_id: string;
  /** Continuity state assigned by acquisition monitoring. */
  state: string;
  /** Acquisition quality annotations for this frame. */
  quality_codes: string[];
  /** Missing sample spans as offset and length pairs. */
  missing_spans: [number, number][];
  /** Channel-major raw samples in each channel's declared unit. */
  values: number[][];
}
/** Ephemeral 8 Hz simulation; its samples must never be called a live EEG measurement. */
export interface ObservationReplay {
  /** Versioned synthetic replay response. */
  schema: "fluctara.observation-replay.v1";
  /** Fixed non-human EDF fixture, not a connected sensor. */
  source_kind: "synthetic_edf";
  /** Digest identifying the exact source fixture. */
  source_digest: string;
  /** Licence declaration accompanying the fixture. */
  source_licence: string;
  /** Sample rate of the replayed fixture, in hertz. */
  sample_rate_hz: 8;
  /** No acquisition wall-clock time is asserted. */
  acquisition_time_status: "unavailable";
  /** Replay samples are not retained by this endpoint. */
  retention: "none";
  /** A new ephemeral replay is made for each request. */
  freshness: "replayed_on_request";
  /** Declared uncertainty of the source clock, in nanoseconds. */
  source_uncertainty_ns: number;
  /** Host-arrival uncertainty has not been measured. */
  arrival_uncertainty: "unmeasured";
  /** Channel descriptions in the order used by each frame. */
  channels: ReplayChannel[];
  /** Bounded raw frames with independent source and arrival clocks. */
  frames: ReplayFrame[];
}
/** One raw data point in source-relative milliseconds and declared source units. */
export interface TracePoint {
  /** Source-relative sample time, in milliseconds. */
  source_ms: number;
  /** Raw sample value in the channel's declared unit. */
  value: number;
}

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function safeText(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= 128 &&
    !/[\x00-\x1f\x7f-\x9f]/.test(value);
}

function nonnegativeInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

/** Validate and allowlist the authenticated replay before entering UI state. */
export function parseObservationReplay(value: unknown): ObservationReplay {
  if (!record(value) || value.schema !== "fluctara.observation-replay.v1" ||
      value.source_kind !== "synthetic_edf" || value.retention !== "none" ||
      value.freshness !== "replayed_on_request" || value.sample_rate_hz !== 8 ||
      value.acquisition_time_status !== "unavailable" || value.arrival_uncertainty !== "unmeasured" ||
      typeof value.source_digest !== "string" || !/^sha256:[a-f0-9]{64}$/.test(value.source_digest) ||
      !safeText(value.source_licence) || !nonnegativeInteger(value.source_uncertainty_ns) ||
      !Array.isArray(value.channels) || value.channels.length < 1 || value.channels.length > 8 ||
      !Array.isArray(value.frames) || value.frames.length < 1 || value.frames.length > 16) {
    throw new Error("Observation replay is unavailable or has an unknown contract");
  }
  const channels: ReplayChannel[] = value.channels.map((item: unknown) => {
    if (!record(item) || !safeText(item.channel_id) || !safeText(item.unit_ucum)) {
      throw new Error("Observation replay has an invalid channel");
    }
    return { channel_id: item.channel_id, unit_ucum: item.unit_ucum };
  });
  let samples = 0;
  const frames: ReplayFrame[] = value.frames.map((item: unknown) => {
    if (!record(item) || !nonnegativeInteger(item.sequence) || !nonnegativeInteger(item.source_ticks_ns) ||
        !nonnegativeInteger(item.arrival_ticks_ns) || !safeText(item.source_epoch_id) ||
        !safeText(item.arrival_epoch_id) || !safeText(item.state) ||
        !Array.isArray(item.quality_codes) || item.quality_codes.length > 256 ||
        !item.quality_codes.every(safeText) || !Array.isArray(item.missing_spans) ||
        item.missing_spans.length > 512 || !item.missing_spans.every((span: unknown) =>
          Array.isArray(span) && span.length === 2 && nonnegativeInteger(span[0]) &&
          nonnegativeInteger(span[1]) && span[1] > 0) ||
        !Array.isArray(item.values) || item.values.length !== channels.length ||
        !item.values.every((channel: unknown) => Array.isArray(channel) && channel.length > 0 &&
          channel.length <= 512 && channel.every((sample: unknown) =>
            typeof sample === "number" && Number.isFinite(sample)))) {
      throw new Error("Observation replay has an invalid frame");
    }
    const values = item.values as number[][];
    const count = values[0].length;
    if (values.some((channel) => channel.length !== count) ||
        item.missing_spans.some(([offset, length]: [number, number]) => offset + length > count)) {
      throw new Error("Observation replay has inconsistent samples or gaps");
    }
    samples += count * values.length;
    if (samples > 512) throw new Error("Observation replay exceeds sample capacity");
    return {
      sequence: item.sequence, source_ticks_ns: item.source_ticks_ns,
      source_epoch_id: item.source_epoch_id, arrival_ticks_ns: item.arrival_ticks_ns,
      arrival_epoch_id: item.arrival_epoch_id, state: item.state,
      quality_codes: [...item.quality_codes],
      missing_spans: item.missing_spans.map((span: [number, number]) => [span[0], span[1]]),
      values: values.map((channel) => [...channel]),
    };
  });
  return {
    schema: "fluctara.observation-replay.v1", source_kind: "synthetic_edf",
    source_digest: value.source_digest, source_licence: value.source_licence,
    sample_rate_hz: 8, acquisition_time_status: "unavailable", retention: "none",
    freshness: "replayed_on_request", source_uncertainty_ns: value.source_uncertainty_ns,
    arrival_uncertainty: "unmeasured", channels, frames,
  };
}

/** Split raw channel samples at missing spans, sequence gaps and clock discontinuities. */
export function traceSegments(replay: ObservationReplay, channelIndex: number): TracePoint[][] {
  if (!Number.isInteger(channelIndex) || channelIndex < 0 || channelIndex >= replay.channels.length) {
    throw new Error("Unknown replay channel");
  }
  const segments: TracePoint[][] = [];
  let segment: TracePoint[] = [];
  let prior: ReplayFrame | null = null;
  let priorTime = -Infinity;
  for (const frame of replay.frames) {
    if (prior && (frame.state !== "contiguous" || frame.sequence !== prior.sequence + 1 ||
        frame.source_epoch_id !== prior.source_epoch_id ||
        frame.source_ticks_ns !== prior.source_ticks_ns + prior.values[channelIndex].length * 125_000_000)) {
      if (segment.length) segments.push(segment);
      segment = [];
    }
    frame.values[channelIndex].forEach((value, index) => {
      const source_ms = frame.source_ticks_ns / 1_000_000 + index * 125;
      const missing = frame.missing_spans.some(([offset, length]) => index >= offset && index < offset + length);
      if (missing || source_ms <= priorTime) {
        if (segment.length) segments.push(segment);
        segment = [];
      }
      if (!missing) segment.push({ source_ms, value });
      priorTime = source_ms;
    });
    prior = frame;
  }
  if (segment.length) segments.push(segment);
  return segments;
}
