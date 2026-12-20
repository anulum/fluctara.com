// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Calibration passport wire contracts and runtime validation

/** Exact passport schema identifier the server returns. */
export const PASSPORT_SCHEMA = "fluctara.calibration-passport.v1";
/** Quietest probe level in dB re full scale used by the hearing staircase. */
export const MIN_LEVEL_DBFS = -120;
/** Loudest level the passport stores in dB re full scale. */
export const MAX_LEVEL_DBFS = 0;
/** Canonical qualification kind for conservative acoustic round-trip upper bounds. */
export const LOOPBACK_ROUND_TRIP_UPPER_BOUND = "loopback_round_trip_upper_bound" as const;
/** Prespecified timing budget identifier for acoustic loopback upper-bound checks. */
export const LOOPBACK_ROUND_TRIP_UPPER_BOUND_BUDGET_ID = "loopback-round-trip-upper-bound.v1" as const;
/** Measure-qualification identifier for acoustic loopback upper-bound checks. */
export const LOOPBACK_ROUND_TRIP_UPPER_BOUND_MEASURE_ID = "audio.loopback.round-trip-upper-bound" as const;
/** Conservative round-trip latency ceiling (ms) guaranteeing one-way output latency < 40 ms. */
export const LOOPBACK_TIER1_MAX_ROUND_TRIP_MS = 40;
/** Minimum acceptable peak-to-sidelobe ratio (dB) required to trust a correlation peak. */
export const LOOPBACK_MIN_PSLR_DB = 18;
/** Maximum acceptable multi-run standard deviation (ms) across probe repeats. */
export const LOOPBACK_MAX_JITTER_MS = 5;
/** Conservative render-alignment and parabolic interpolation uncertainty in samples. */
export const LOOPBACK_ALIGNMENT_UNCERTAINTY_SAMPLES = 2;

/** Return conservative alignment and sub-sample interpolation uncertainty in milliseconds. */
export function loopbackAlignmentUncertaintyMs(sampleRateHz: number): number {
  const safeRate = Number.isFinite(sampleRateHz) && sampleRateHz > 0 ? sampleRateHz : 1;
  return (LOOPBACK_ALIGNMENT_UNCERTAINTY_SAMPLES * 1000) / safeRate;
}

/** How the individual alpha frequency was obtained; ``measured_eeg`` is written only by the server. */
export type IafProvenance = "measured_eeg" | "population_estimate" | "user_entered";
/** How the resonance breathing rate was obtained; ``measured_hrv_sweep`` is written only by the server. */
export type BreathProvenance = "measured_hrv_sweep" | "user_entered";
/** How a tinnitus pitch was obtained. */
export type TinnitusProvenance = "behavioral_match" | "user_entered";
/** One ear of a headphone pair. */
export type Ear = "left" | "right";
/** Stimulus family used for guided acoustic round-trip loopback qualification. */
export type AudioLoopbackProbeKind = "golay_pair_2048" | "mls_2047";
/** Conservative upper-bound admission verdict for an acoustic loopback measurement. */
export type AudioLoopbackRefusalReason =
  | "none"
  | "insufficient_snr"
  | "round_trip_exceeded_40ms"
  | "excessive_jitter";
/** Evidence verdict for one stage or the total timing path. */
export type LoopbackTimingState = "within_budget" | "exceeds_budget" | "insufficient_evidence";

/** Fields every passport component carries. */
export interface ComponentBase {
  /** UTC measurement instant as the server wrote it (ISO 8601). */ measured_at: string;
  /** Record the value was derived from, or ``null``. */ source_record_id: string | null;
}

/** Individual alpha frequency component. */
export interface IafComponent extends ComponentBase {
  /** Alpha peak in Hz, 6–14. */ iaf_hz: number;
  /** Optional 0–1 confidence; never invented for measured values. */ confidence: number | null;
  /** How the value was obtained. */ provenance: IafProvenance;
}

/** Resonance breathing component. */
export interface BreathComponent extends ComponentBase {
  /** Breathing rate in Hz, 0.04–0.15. */ frequency_hz: number;
  /** How the value was obtained. */ provenance: BreathProvenance;
}

/** One ear's quietest audible level of one pure tone on the measured device. */
export interface HearingThreshold {
  /** Tested ear. */ ear: Ear;
  /** Pure-tone frequency in Hz, 125–16 000. */ frequency_hz: number;
  /** Quietest audible level in dB re full scale (−120–0). */ threshold_dbfs: number;
}

/** Per-ear thresholds from the in-browser staircase on one output device. */
export interface HearingComponent extends ComponentBase {
  /** Label of the output device the thresholds belong to. */ output_device_label: string;
  /** Opaque output identifier if the recording client supplied one. Older passports omit it. */
  output_sink_id?: string | null;
  /** One threshold per ear and frequency. */ thresholds: HearingThreshold[];
  /** Always behavioural psychophysics. */ provenance: "behavioral_psychophysics";
}

/** Outcome of the left, right and phase listening checks. */
export interface HeadphoneComponent extends ComponentBase {
  /** The left-only tone was heard. */ left_channel_heard: boolean;
  /** The right-only tone was heard. */ right_channel_heard: boolean;
  /** The anti-phase tone was heard (true stereo path). */ phase_check_passed: boolean;
  /** The anti-phase tone vanished, so the output is mixed to mono. */ mono_downmix_detected: boolean;
  /** Always a behavioural check. */ provenance: "behavioral_check";
}

/** Matched tinnitus pitch and optional loudness. */
export interface TinnitusComponent extends ComponentBase {
  /** Matched pitch in Hz, 125–16 000. */ matched_frequency_hz: number;
  /** Matched loudness in dB re full scale, or ``null``. */ loudness_dbfs: number | null;
  /** How the match was obtained. */ provenance: TinnitusProvenance;
}

/** Link to an instrument-measured display profile of the same account. */
export interface DisplayComponent extends ComponentBase {
  /** Owned visual calibration profile identifier. */ visual_calibration_profile_id: string;
  /** Always instrument measured. */ provenance: "instrument_measured";
}

/** One prespecified stage threshold inside a loopback timing report budget. */
export interface LoopbackTimingThreshold {
  /** Canonical timing path stage identifier. */ stage: string;
  /** Stage latency limit in nanoseconds. */ maximum_latency_ns: number;
  /** Stage uncertainty limit in nanoseconds. */ maximum_uncertainty_ns: number;
  /** Stage absolute clock drift limit in parts per billion. */ maximum_absolute_drift_ppb: number;
  /** Stage stall limit in nanoseconds. */ maximum_stall_ns: number;
  /** Stage buffering limit in nanoseconds. */ maximum_buffering_ns: number;
  /** Stage maximum loss fraction in `[0, 1]`. */ maximum_loss_fraction: number;
  /** Minimum observations required for the stage. */ minimum_observations: number;
}

/** Prespecified budget carried by a loopback timing report. */
export interface LoopbackTimingBudget {
  /** Exact budget identifier (`loopback-round-trip-upper-bound.v1`). */ budget_id: string;
  /** Ordered thresholds for the 8 canonical timing stages. */ thresholds: LoopbackTimingThreshold[];
  /** Conservative total latency ceiling in nanoseconds. */ maximum_total_latency_ns: number;
  /** Conservative total uncertainty ceiling in nanoseconds. */ maximum_total_uncertainty_ns: number;
}

/** Derived summary for one canonical stage inside a loopback timing report. */
export interface LoopbackStageResult {
  /** Canonical timing stage identifier. */ stage: string;
  /** Stage verdict (`within_budget`, `exceeds_budget`, or `insufficient_evidence`). */ state: LoopbackTimingState;
  /** Total trace count evaluated. */ observation_count: number;
  /** Count of directly measured intervals. */ measured_count: number;
  /** Count of inferred intervals. */ inferred_count: number;
  /** Count of unavailable intervals. */ unavailable_count: number;
  /** Maximum observed latency in nanoseconds, or `null`. */ maximum_latency_ns: number | null;
  /** Nearest-rank p95 latency in nanoseconds, or `null`. */ p95_latency_ns: number | null;
  /** Maximum observed uncertainty in nanoseconds, or `null`. */ maximum_uncertainty_ns: number | null;
  /** Maximum absolute clock drift in ppb, or `null`. */ maximum_absolute_drift_ppb: number | null;
  /** Maximum observed stall duration in nanoseconds. */ maximum_stall_ns: number;
  /** Maximum observed buffering duration in nanoseconds. */ maximum_buffering_ns: number;
  /** Fraction of traces missing an interval. */ loss_fraction: number;
  /** Detected injected faults on this stage. */ detected_faults: number;
  /** Undetected injected faults on this stage. */ undetected_faults: number;
  /** Explicit limitations explaining any non-passing verdict. */ limitations: string[];
}

/** Conservative total timing verdict inside a loopback timing report. */
export interface LoopbackTotalResult {
  /** Total path verdict (never `within_budget` for `loopback` phase). */ state: LoopbackTimingState;
  /** Conservative total maximum latency in nanoseconds, or `null`. */ maximum_latency_ns: number | null;
  /** Conservative total p95 latency in nanoseconds, or `null`. */ p95_latency_ns: number | null;
  /** Conservative total maximum uncertainty in nanoseconds, or `null`. */ maximum_uncertainty_ns: number | null;
  /** Explicit limitations on the total path. */ limitations: string[];
}

/** Canonical digest-bound `fluctara.timing-qualification.v1` report (`phase = "loopback"`). */
export interface LoopbackTimingReport {
  /** Exact timing qualification schema identifier. */ schema: "fluctara.timing-qualification.v1";
  /** Deterministic timing report identifier. */ report_id: string;
  /** Measure qualification identifier (`audio.loopback.round-trip-upper-bound`). */ measure_qualification_id: string;
  /** Base measure qualification revision. */ base_revision: number;
  /** SHA-256 of the base revision. */ base_revision_sha256: string;
  /** Canonical setup reference binding device, sample rate, and probe kind. */ exact_setup_ref: string;
  /** Always `"loopback"` for guided acoustic loopback checks. */ phase: "loopback";
  /** Prespecified timing error budget. */ budget: LoopbackTimingBudget;
  /** Ordered results for the 8 canonical timing stages. */ stages: LoopbackStageResult[];
  /** Conservative total timing verdict. */ total: LoopbackTotalResult;
  /** Number of correlated probe repeats. */ trace_count: number;
  /** SHA-256 identifying the analysis implementation. */ analysis_code_sha256: string;
  /** SHA-256 identifying the runtime environment. */ environment_sha256: string;
  /** UTC observation instant (ISO 8601). */ observed_at: string;
  /** UTC expiry instant (ISO 8601). */ expires_at: string;
  /** Canonical SHA-256 over the report content. */ report_sha256: string;
}

/** User-attested acoustic round-trip loopback check stored as a conservative upper bound. */
export interface AudioLoopbackComponent extends ComponentBase {
  /** Output device label the measurement is bound to. */ output_device_label: string;
  /** Resolved browser audiooutput deviceId bound via setSinkId, or null when unavailable. */ output_sink_id?: string | null;
  /** Sample rate in hertz (`16_000..=192_000`). */ sample_rate_hz: number;
  /** Probe sequence family (`golay_pair_2048` or `mls_2047`). */ probe_kind: AudioLoopbackProbeKind;
  /** Conservative qualification kind (`loopback_round_trip_upper_bound`). */ qualification_kind: typeof LOOPBACK_ROUND_TRIP_UPPER_BOUND;
  /** Median measured round-trip (output + input) latency in milliseconds. */ round_trip_latency_ms: number;
  /** Conservative maximum round-trip latency across repeats in milliseconds. */ max_round_trip_latency_ms: number;
  /** Multi-run standard deviation in milliseconds. */ jitter_ms: number;
  /** Conservative minimum peak-to-sidelobe ratio in decibels. */ peak_to_sidelobe_db: number;
  /** Independent repeat bursts correlated (`1..=5`). */ repeats: number;
  /** True iff SNR >= 18 dB, median and max round-trip < 40 ms, and jitter <= 5 ms. */ upper_bound_admitted: boolean;
  /** Machine-readable refusal reason (`"none"` when admitted). */ refusal_reason: AudioLoopbackRefusalReason;
  /** Canonical digest-verified `EvidencePhase.LOOPBACK` timing report. */ timing_report: LoopbackTimingReport;
  /** Always user-attested client loopback (never hardware cryptographic attestation). */ provenance: "user_attested_loopback";
}

/** Every component of one passport revision; absent components are ``null``. */
export interface PassportComponents {
  /** Individual alpha frequency. */ iaf: IafComponent | null;
  /** Resonance breathing rate. */ breath_resonance: BreathComponent | null;
  /** Per-ear hearing thresholds. */ hearing: HearingComponent | null;
  /** Headphone channel check. */ headphones: HeadphoneComponent | null;
  /** Tinnitus match. */ tinnitus: TinnitusComponent | null;
  /** Display profile link. */ display: DisplayComponent | null;
  /** User-attested acoustic round-trip loopback check. */ audio_loopback: AudioLoopbackComponent | null;
}

/** One stored passport revision as returned by the server. */
export interface CalibrationPassport {
  /** Exact schema identifier. */ schema: typeof PASSPORT_SCHEMA;
  /** Revision number, from 1. */ revision: number;
  /** SHA-256 over the revision and its components. */ passport_sha256: string;
  /** UTC recording instant. */ recorded_at: string;
  /** Components of this revision. */ components: PassportComponents;
  /** True only when both server-measured anchors are present. */ calibrated_anchors: boolean;
}

/** An empty component set for a first revision. */
export function emptyComponents(): PassportComponents {
  return {
    iaf: null,
    breath_resonance: null,
    hearing: null,
    headphones: null,
    tinnitus: null,
    display: null,
    audio_loopback: null,
  };
}

function record(value: unknown, what: string): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) throw new Error(`Invalid ${what}`);
  return value as Record<string, unknown>;
}

function exactKeys(row: Record<string, unknown>, keys: readonly string[], what: string): void {
  const actual = Object.keys(row).sort();
  const expected = [...keys].sort();
  if (actual.length !== expected.length || actual.some((key, index) => key !== expected[index])) {
    throw new Error(`Unexpected ${what} fields`);
  }
}

function finite(value: unknown, min: number, max: number, what: string): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value < min || value > max) throw new Error(`Invalid ${what}`);
  return value;
}

function instant(value: unknown, what: string): string {
  if (typeof value !== "string" || !/(Z|[+-]\d\d:\d\d)$/.test(value) || !Number.isFinite(Date.parse(value))) {
    throw new Error(`Invalid ${what} time`);
  }
  return value;
}

function bool(value: unknown, what: string): boolean {
  if (typeof value !== "boolean") throw new Error(`Invalid ${what}`);
  return value;
}

function oneOf<T extends string>(value: unknown, allowed: readonly T[], what: string): T {
  if (typeof value !== "string" || !(allowed as readonly string[]).includes(value)) throw new Error(`Invalid ${what}`);
  return value as T;
}

const BASE_KEYS = ["measured_at", "source_record_id"] as const;

function base(row: Record<string, unknown>, what: string): ComponentBase {
  const source = row.source_record_id;
  if (source !== null && (typeof source !== "string" || !/^[a-z0-9][a-z0-9._:/+-]{0,95}$/.test(source))) {
    throw new Error(`Invalid ${what} source`);
  }
  return { measured_at: instant(row.measured_at, what), source_record_id: source };
}

function iaf(value: unknown): IafComponent | null {
  if (value === null) return null;
  const row = record(value, "IAF");
  exactKeys(row, [...BASE_KEYS, "iaf_hz", "confidence", "provenance"], "IAF");
  return {
    ...base(row, "IAF"),
    iaf_hz: finite(row.iaf_hz, 6, 14, "IAF"),
    confidence: row.confidence === null ? null : finite(row.confidence, 0, 1, "IAF confidence"),
    provenance: oneOf(row.provenance, ["measured_eeg", "population_estimate", "user_entered"] as const, "IAF provenance"),
  };
}

function breath(value: unknown): BreathComponent | null {
  if (value === null) return null;
  const row = record(value, "breathing rate");
  exactKeys(row, [...BASE_KEYS, "frequency_hz", "provenance"], "breathing rate");
  return {
    ...base(row, "breathing rate"),
    frequency_hz: finite(row.frequency_hz, 0.04, 0.15, "breathing rate"),
    provenance: oneOf(row.provenance, ["measured_hrv_sweep", "user_entered"] as const, "breathing provenance"),
  };
}

function hearing(value: unknown): HearingComponent | null {
  if (value === null) return null;
  const row = record(value, "hearing");
  const fields = [...BASE_KEYS, "output_device_label", "thresholds", "provenance"];
  const hasSink = Object.prototype.hasOwnProperty.call(row, "output_sink_id");
  exactKeys(row, hasSink ? [...fields, "output_sink_id"] : fields, "hearing");
  const sink = hasSink ? row.output_sink_id : null;
  if (sink !== null && (typeof sink !== "string" || sink.length === 0 || Array.from(sink).length > 128)) {
    throw new Error("Invalid hearing output_sink_id");
  }
  const label = row.output_device_label;
  if (typeof label !== "string" || label.length < 1 || label.length > 64) throw new Error("Invalid hearing device");
  if (!Array.isArray(row.thresholds) || row.thresholds.length < 1 || row.thresholds.length > 32) throw new Error("Invalid hearing thresholds");
  const thresholds = row.thresholds.map((item): HearingThreshold => {
    const tone = record(item, "hearing threshold");
    exactKeys(tone, ["ear", "frequency_hz", "threshold_dbfs"], "hearing threshold");
    return {
      ear: oneOf(tone.ear, ["left", "right"] as const, "ear"),
      frequency_hz: finite(tone.frequency_hz, 125, 16_000, "tone frequency"),
      threshold_dbfs: finite(tone.threshold_dbfs, MIN_LEVEL_DBFS, MAX_LEVEL_DBFS, "threshold"),
    };
  });
  const keys = new Set(thresholds.map((tone) => `${tone.ear}:${tone.frequency_hz}`));
  if (keys.size !== thresholds.length) throw new Error("Repeated hearing threshold");
  return {
    ...base(row, "hearing"),
    ...(hasSink ? { output_sink_id: sink } : {}),
    output_device_label: label,
    thresholds,
    provenance: oneOf(row.provenance, ["behavioral_psychophysics"] as const, "hearing provenance"),
  };
}

function headphones(value: unknown): HeadphoneComponent | null {
  if (value === null) return null;
  const row = record(value, "headphone check");
  exactKeys(row, [...BASE_KEYS, "left_channel_heard", "right_channel_heard", "phase_check_passed", "mono_downmix_detected", "provenance"], "headphone check");
  return {
    ...base(row, "headphone check"),
    left_channel_heard: bool(row.left_channel_heard, "left channel"),
    right_channel_heard: bool(row.right_channel_heard, "right channel"),
    phase_check_passed: bool(row.phase_check_passed, "phase check"),
    mono_downmix_detected: bool(row.mono_downmix_detected, "mono downmix"),
    provenance: oneOf(row.provenance, ["behavioral_check"] as const, "headphone provenance"),
  };
}

function tinnitus(value: unknown): TinnitusComponent | null {
  if (value === null) return null;
  const row = record(value, "tinnitus match");
  exactKeys(row, [...BASE_KEYS, "matched_frequency_hz", "loudness_dbfs", "provenance"], "tinnitus match");
  return {
    ...base(row, "tinnitus match"),
    matched_frequency_hz: finite(row.matched_frequency_hz, 125, 16_000, "tinnitus pitch"),
    loudness_dbfs: row.loudness_dbfs === null ? null : finite(row.loudness_dbfs, MIN_LEVEL_DBFS, MAX_LEVEL_DBFS, "tinnitus loudness"),
    provenance: oneOf(row.provenance, ["behavioral_match", "user_entered"] as const, "tinnitus provenance"),
  };
}

function display(value: unknown): DisplayComponent | null {
  if (value === null) return null;
  const row = record(value, "display link");
  exactKeys(row, [...BASE_KEYS, "visual_calibration_profile_id", "provenance"], "display link");
  const id = row.visual_calibration_profile_id;
  if (typeof id !== "string" || !/^[a-z0-9][a-z0-9._:/+-]{0,95}$/.test(id)) throw new Error("Invalid display profile");
  return {
    ...base(row, "display link"),
    visual_calibration_profile_id: id,
    provenance: oneOf(row.provenance, ["instrument_measured"] as const, "display provenance"),
  };
}

function timingReport(value: unknown): LoopbackTimingReport {
  const row = record(value, "loopback timing report");
  exactKeys(
    row,
    [
      "schema",
      "report_id",
      "measure_qualification_id",
      "base_revision",
      "base_revision_sha256",
      "exact_setup_ref",
      "phase",
      "budget",
      "stages",
      "total",
      "trace_count",
      "analysis_code_sha256",
      "environment_sha256",
      "observed_at",
      "expires_at",
      "report_sha256",
    ],
    "loopback timing report",
  );
  if (row.schema !== "fluctara.timing-qualification.v1") throw new Error("Invalid loopback timing schema");
  if (row.phase !== "loopback") throw new Error("Invalid loopback timing phase");
  if (row.measure_qualification_id !== LOOPBACK_ROUND_TRIP_UPPER_BOUND_MEASURE_ID) {
    throw new Error("Invalid loopback timing measure qualification");
  }
  if (typeof row.report_id !== "string" || row.report_id.length < 1) throw new Error("Invalid loopback report id");
  if (typeof row.exact_setup_ref !== "string" || row.exact_setup_ref.length < 1) throw new Error("Invalid loopback setup ref");
  if (typeof row.report_sha256 !== "string" || !/^[0-9a-f]{64}$/.test(row.report_sha256)) {
    throw new Error("Invalid loopback timing digest");
  }
  const budget = record(row.budget, "loopback timing budget");
  if (budget.budget_id !== LOOPBACK_ROUND_TRIP_UPPER_BOUND_BUDGET_ID) {
    throw new Error("Invalid loopback timing budget");
  }
  if (!Array.isArray(row.stages) || row.stages.length !== 8) throw new Error("Invalid loopback timing stages");
  const stages = row.stages.map((item): LoopbackStageResult => {
    const stageRow = record(item, "loopback timing stage");
    return {
      stage: String(stageRow.stage),
      state: oneOf(stageRow.state, ["within_budget", "exceeds_budget", "insufficient_evidence"] as const, "loopback stage state"),
      observation_count: finite(stageRow.observation_count, 0, 100_000, "loopback stage observations"),
      measured_count: finite(stageRow.measured_count, 0, 100_000, "loopback stage measured"),
      inferred_count: finite(stageRow.inferred_count, 0, 100_000, "loopback stage inferred"),
      unavailable_count: finite(stageRow.unavailable_count, 0, 100_000, "loopback stage unavailable"),
      maximum_latency_ns: stageRow.maximum_latency_ns === null ? null : finite(stageRow.maximum_latency_ns, 0, Number.MAX_SAFE_INTEGER, "loopback stage max latency"),
      p95_latency_ns: stageRow.p95_latency_ns === null ? null : finite(stageRow.p95_latency_ns, 0, Number.MAX_SAFE_INTEGER, "loopback stage p95 latency"),
      maximum_uncertainty_ns: stageRow.maximum_uncertainty_ns === null ? null : finite(stageRow.maximum_uncertainty_ns, 0, Number.MAX_SAFE_INTEGER, "loopback stage max uncertainty"),
      maximum_absolute_drift_ppb: stageRow.maximum_absolute_drift_ppb === null ? null : finite(stageRow.maximum_absolute_drift_ppb, 0, Number.MAX_SAFE_INTEGER, "loopback stage drift"),
      maximum_stall_ns: finite(stageRow.maximum_stall_ns, 0, Number.MAX_SAFE_INTEGER, "loopback stage stall"),
      maximum_buffering_ns: finite(stageRow.maximum_buffering_ns, 0, Number.MAX_SAFE_INTEGER, "loopback stage buffering"),
      loss_fraction: finite(stageRow.loss_fraction, 0, 1, "loopback stage loss"),
      detected_faults: finite(stageRow.detected_faults, 0, 100_000, "loopback stage detected faults"),
      undetected_faults: finite(stageRow.undetected_faults, 0, 100_000, "loopback stage undetected faults"),
      limitations: Array.isArray(stageRow.limitations) ? stageRow.limitations.map(String) : [],
    };
  });
  const total = record(row.total, "loopback timing total");
  const observedAt = instant(row.observed_at, "loopback observed");
  const expiresAt = instant(row.expires_at, "loopback expiry");
  if (Date.parse(expiresAt) <= Date.parse(observedAt)) throw new Error("Invalid loopback expiry window");
  return {
    schema: "fluctara.timing-qualification.v1",
    report_id: row.report_id,
    measure_qualification_id: LOOPBACK_ROUND_TRIP_UPPER_BOUND_MEASURE_ID,
    base_revision: finite(row.base_revision, 1, 2_147_483_647, "loopback base revision"),
    base_revision_sha256: String(row.base_revision_sha256),
    exact_setup_ref: row.exact_setup_ref,
    phase: "loopback",
    budget: budget as unknown as LoopbackTimingBudget,
    stages,
    total: {
      state: oneOf(total.state, ["within_budget", "exceeds_budget", "insufficient_evidence"] as const, "loopback total state"),
      maximum_latency_ns: total.maximum_latency_ns === null ? null : finite(total.maximum_latency_ns, 0, Number.MAX_SAFE_INTEGER, "loopback total latency"),
      p95_latency_ns: total.p95_latency_ns === null ? null : finite(total.p95_latency_ns, 0, Number.MAX_SAFE_INTEGER, "loopback total p95"),
      maximum_uncertainty_ns: total.maximum_uncertainty_ns === null ? null : finite(total.maximum_uncertainty_ns, 0, Number.MAX_SAFE_INTEGER, "loopback total uncertainty"),
      limitations: Array.isArray(total.limitations) ? total.limitations.map(String) : [],
    },
    trace_count: finite(row.trace_count, 1, 5, "loopback trace count"),
    analysis_code_sha256: String(row.analysis_code_sha256),
    environment_sha256: String(row.environment_sha256),
    observed_at: observedAt,
    expires_at: expiresAt,
    report_sha256: row.report_sha256,
  };
}

function audioLoopback(value: unknown): AudioLoopbackComponent | null {
  if (value === null || value === undefined) return null;
  const row = record(value, "audio loopback");
  const requiredKeys = [
    ...BASE_KEYS,
    "output_device_label",
    "sample_rate_hz",
    "probe_kind",
    "qualification_kind",
    "round_trip_latency_ms",
    "max_round_trip_latency_ms",
    "jitter_ms",
    "peak_to_sidelobe_db",
    "repeats",
    "upper_bound_admitted",
    "refusal_reason",
    "timing_report",
    "provenance",
  ];
  const expectedKeys = Object.prototype.hasOwnProperty.call(row, "output_sink_id")
    ? [...requiredKeys, "output_sink_id"]
    : requiredKeys;
  exactKeys(row, expectedKeys, "audio loopback");
  const label = row.output_device_label;
  if (typeof label !== "string" || label.trim().length < 1 || label.length > 64) {
    throw new Error("Invalid audio loopback device");
  }
  let outputSinkId: string | null = null;
  if (row.output_sink_id !== undefined && row.output_sink_id !== null) {
    if (
      typeof row.output_sink_id !== "string" ||
      row.output_sink_id.trim().length < 1 ||
      row.output_sink_id.trim().length > 128
    ) {
      throw new Error("Invalid audio loopback output_sink_id");
    }
    outputSinkId = row.output_sink_id.trim();
  }
  const sampleRate = finite(row.sample_rate_hz, 16_000, 192_000, "audio loopback sample rate");
  if (!Number.isInteger(sampleRate)) throw new Error("Invalid audio loopback sample rate");
  const repeats = finite(row.repeats, 1, 5, "audio loopback repeats");
  if (!Number.isInteger(repeats)) throw new Error("Invalid audio loopback repeats");
  const probeKind = oneOf(row.probe_kind, ["golay_pair_2048", "mls_2047"] as const, "audio loopback probe");
  const qualificationKind = oneOf(
    row.qualification_kind,
    [LOOPBACK_ROUND_TRIP_UPPER_BOUND] as const,
    "audio loopback qualification kind",
  );
  const roundTripMs = finite(row.round_trip_latency_ms, 0, 500, "audio loopback latency");
  const maxRoundTripMs = finite(row.max_round_trip_latency_ms, 0, 500, "audio loopback max latency");
  if (maxRoundTripMs + 1e-9 < roundTripMs) throw new Error("Invalid audio loopback max latency");
  const jitterMs = finite(row.jitter_ms, 0, 200, "audio loopback jitter");
  const pslrDb = finite(row.peak_to_sidelobe_db, 0, 140, "audio loopback SNR");
  const admitted = bool(row.upper_bound_admitted, "audio loopback admission");
  const refusal = oneOf(
    row.refusal_reason,
    ["none", "insufficient_snr", "round_trip_exceeded_40ms", "excessive_jitter"] as const,
    "audio loopback refusal",
  );
  const report = timingReport(row.timing_report);
  const uncertaintyMs = loopbackAlignmentUncertaintyMs(sampleRate);
  const expectedReason: AudioLoopbackRefusalReason =
    pslrDb < LOOPBACK_MIN_PSLR_DB
      ? "insufficient_snr"
      : roundTripMs + uncertaintyMs >= LOOPBACK_TIER1_MAX_ROUND_TRIP_MS ||
          maxRoundTripMs + uncertaintyMs >= LOOPBACK_TIER1_MAX_ROUND_TRIP_MS
        ? "round_trip_exceeded_40ms"
        : jitterMs > LOOPBACK_MAX_JITTER_MS
          ? "excessive_jitter"
          : "none";
  const expectedAdmitted = expectedReason === "none";
  if (admitted !== expectedAdmitted || refusal !== expectedReason) {
    throw new Error("Audio loopback verdict contradicts conservative upper-bound rules");
  }
  return {
    ...base(row, "audio loopback"),
    output_device_label: label,
    output_sink_id: outputSinkId,
    sample_rate_hz: sampleRate,
    probe_kind: probeKind,
    qualification_kind: qualificationKind,
    round_trip_latency_ms: roundTripMs,
    max_round_trip_latency_ms: maxRoundTripMs,
    jitter_ms: jitterMs,
    peak_to_sidelobe_db: pslrDb,
    repeats,
    upper_bound_admitted: admitted,
    refusal_reason: refusal,
    timing_report: report,
    provenance: oneOf(row.provenance, ["user_attested_loopback"] as const, "audio loopback provenance"),
  };
}

const CORE_COMPONENT_KEYS = ["iaf", "breath_resonance", "hearing", "headphones", "tinnitus", "display"] as const;

/** Validate one passport revision exactly as the server's contract states it. */
export function parsePassport(value: unknown): CalibrationPassport {
  const root = record(value, "passport");
  exactKeys(root, ["schema", "revision", "passport_sha256", "recorded_at", "components", "calibrated_anchors"], "passport");
  if (root.schema !== PASSPORT_SCHEMA) throw new Error("Unsupported passport schema");
  const revision = root.revision;
  if (typeof revision !== "number" || !Number.isInteger(revision) || revision < 1) throw new Error("Invalid passport revision");
  if (typeof root.passport_sha256 !== "string" || !/^[0-9a-f]{64}$/.test(root.passport_sha256)) throw new Error("Invalid passport digest");
  const parts = record(root.components, "passport components");
  const expectedKeys = Object.prototype.hasOwnProperty.call(parts, "audio_loopback")
    ? [...CORE_COMPONENT_KEYS, "audio_loopback"]
    : [...CORE_COMPONENT_KEYS];
  exactKeys(parts, expectedKeys, "passport components");
  const components: PassportComponents = {
    iaf: iaf(parts.iaf),
    breath_resonance: breath(parts.breath_resonance),
    hearing: hearing(parts.hearing),
    headphones: headphones(parts.headphones),
    tinnitus: tinnitus(parts.tinnitus),
    display: display(parts.display),
    audio_loopback: audioLoopback(parts.audio_loopback),
  };
  const anchors = bool(root.calibrated_anchors, "calibration flag");
  const measured = components.iaf?.provenance === "measured_eeg" && components.breath_resonance?.provenance === "measured_hrv_sweep";
  if (anchors !== measured) throw new Error("Calibration flag contradicts the measured anchors");
  return {
    schema: PASSPORT_SCHEMA,
    revision,
    passport_sha256: root.passport_sha256,
    recorded_at: instant(root.recorded_at, "recording"),
    components,
    calibrated_anchors: anchors,
  };
}

/** Validate the ``GET /api/v1/calibration/passport`` view (``passport`` may be ``null``). */
export function parsePassportView(value: unknown): CalibrationPassport | null {
  const root = record(value, "passport view");
  exactKeys(root, ["passport"], "passport view");
  return root.passport === null ? null : parsePassport(root.passport);
}
