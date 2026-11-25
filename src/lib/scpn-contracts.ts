// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Runtime-validated SCPN and compiled Kuramoto-Sakaguchi-PRC contracts

/** Canonical model identifier required on compiled Kuramoto-Sakaguchi-PRC responses. */
export const COMPILED_KURAMOTO_MODEL_NAME = "fluctara.compiled-kuramoto-sakaguchi-prc";

/** Semantic model version required on compiled Kuramoto-Sakaguchi-PRC responses. */
export const COMPILED_KURAMOTO_MODEL_VERSION = "1.0.0";

const MAX_UINT64 = BigInt("18446744073709551615");
const SHA256_HEX_RE = /^[0-9a-f]{64}$/;

/** Active SCPN backend descriptor returned by `POST /api/v1/scpn/init`. */
export interface ScpnInfo {
  /** Initialisation status string. */
  status: string;
  /** True when the native Rust engine executes the solver. */
  has_rust: boolean;
  /** Descriptive backend identifier. */
  backend: string;
}

/** Objective mode supported by the data-compiled Kuramoto-Sakaguchi-PRC compiler. */
export type ScpnCompiledObjective = "phase_synchronisation" | "cluster_desynchronisation";

/** Validated snapshot of the live UPDE or compiled Kuramoto-Sakaguchi-PRC phase state. */
export interface ScpnState {
  /** Oscillator phases in radians. */
  theta: number[];
  /** Global Kuramoto order parameter R in [0, 1]. */
  r_global: number;
  /** Cumulative integration step count. */
  step_count: number;
  /** Elapsed simulation time in seconds when returned by step or compiled snapshot. */
  t?: number;
  /** Target-subnetwork order parameter R_S in [0, 1] when compiled mode is active. */
  r_target?: number;
  /** Cluster-subnetwork order parameter R_C in [0, 1] when compiled mode is active. */
  r_cluster?: number;
  /** Windowed Shanahan metastability variance over R_S when compiled mode is active. */
  metastability?: number;
  /** Mean directed coupling weight K in rad/s across compiled edges. */
  mean_coupling_k?: number;
  /** Count of currently active (quality > 0) runtime sensor observations. */
  active_observations?: number;
  /** Canonical 64-hex SHA-256 digest of the active compiled program. */
  program_sha256?: string;
  /** True only when anchored to server-verified EEG IAF and HRV resonance records. */
  calibrated?: boolean;
  /** True when the structural connectome prior is illustrative rather than empirical. */
  illustrative?: boolean;
  /** Canonical compiled model identifier. */
  model_name?: string;
  /** Semantic version of the compiled model kernel. */
  model_version?: string;
}

/**
 * Request parameters accepted by `POST /api/v1/scpn/compile`.
 *
 * Typed `iaf_hz` and `respiratory_resonance_hz` values act strictly as user-entered
 * model anchors; calibration status is derived exclusively on the server from
 * account-owned measurement records.
 */
export interface ScpnCompileParams {
  /** Entrainment synchronisation or staggered cluster desynchronisation objective. */
  objective?: ScpnCompiledObjective;
  /** Integration step size in seconds. */
  dt_s?: number;
  /** Canonical decimal uint64 seed string, avoiding IEEE-754 Number rounding above 2^53 - 1. */
  seed_decimal?: string;
  /** Multiplier applied to structural prior coupling weights. */
  structural_gain?: number;
  /** Uniform Wiener diffusion scale in rad/sqrt(s). */
  noise_sigma?: number;
  /** Initial normalised actuation envelope drive in [0, 1]. */
  stimulus_drive?: number;
  /** Optional user-entered Individual Alpha Frequency anchor in Hz. */
  iaf_hz?: number | null;
  /** Optional user-entered cardiorespiratory resonance frequency anchor in Hz. */
  respiratory_resonance_hz?: number | null;
}

/** Entrainment audio parameters derived from the current SCPN coherence state. */
export interface ScpnAudio {
  /** Coherence-derived entrainment intensity in [0, 1]. */
  entrainment_intensity: number;
  /** Recommended beat frequency in Hz. */
  beat_hz: number;
  /** Conventional EEG band label. */
  brainwave_band: string;
  /** Spatial azimuth angle in [0, 360) degrees. */
  spatial_angle_deg: number;
  /** True when global coherence R exceeds 0.95. */
  theurgic_mode: boolean;
}

/** SEC Lyapunov functional reading returned by the Rust SCPN engine. */
export interface ScpnSec {
  /** Total SEC potential V. */
  v: number;
  /** Normalised potential V / V_max in [0, 1]. */
  v_normalised: number;
  /** Global Kuramoto order parameter R in [0, 1]. */
  r_global: number;
  /** Estimated time derivative dV/dt. */
  dv_dt: number;
  /** Coherence stability score 1 - V_norm in [0, 1]. */
  coherence_score: number;
}

/** Intrinsic frequency and EEG band entry for one UPDE layer or compiled network node. */
export interface ScpnLayer {
  /** One-based layer or node index. */
  layer: number;
  /** Layer or parcel identifier. */
  name: string;
  /** Intrinsic angular velocity in rad/s. */
  omega_rad_s: number;
  /** Intrinsic cyclic frequency in Hz. */
  frequency_hz: number;
  /** Conventional EEG band classification. */
  band: string;
}

/** Non-fatal feature unavailability payload returned when a solver omits audio or SEC readouts. */
export interface ScpnErrorPayload {
  /** Human-readable explanation of why the readout is unavailable for the active backend. */
  error: string;
}

/** Validated phase snapshot guaranteed to carry elapsed simulation time `t` in seconds. */
export interface ScpnTimedState extends ScpnState {
  /** Elapsed simulation time in seconds. */
  t: number;
}

/** Validated response payload returned by `POST /api/v1/scpn/step`. */
export interface ScpnStepResponse {
  /** Advanced phase and order-parameter snapshot. */
  snapshot: ScpnTimedState;
  /** Optional derived entrainment audio mapping parameters. */
  audio_mapping?: ScpnAudio;
}

/** Validated response payload returned by `GET /api/v1/scpn/layers/frequency-band`. */
export interface ScpnLayersResponse {
  /** Ordered UPDE layer or compiled parcel descriptors. */
  layers: ScpnLayer[];
  /** Number of entries in `layers`. */
  count: number;
}

/** Attested response returned by `POST /api/v1/scpn/compile`. */
export interface ScpnCompiledResponse {
  /** Compilation status string ("compiled"). */
  status: "compiled";
  /** Whether execution uses the native Rust CompiledKuramotoV1 kernel. */
  has_rust: boolean;
  /** Active solver backend identifier. */
  backend: string;
  /** Canonical compiled model name. */
  model_name: string;
  /** Semantic version of the compiled model. */
  model_version: string;
  /** Canonical 64-hex SHA-256 digest of the compiled program artefact. */
  program_sha256: string;
  /** Canonical decimal uint64 seed committed into the program artefact. */
  seed_decimal: string;
  /** True only when verified server-owned EEG IAF and HRV sweep records anchored compilation. */
  calibrated: boolean;
  /** Canonical 64-hex SHA-256 digest of the server CalibrationPassport when calibrated is true. */
  passport_sha256: string | null;
  /** Server-owned EEG IAF measurement record identifier when calibrated is true. */
  iaf_source_record_id: string | null;
  /** Server-owned HRV resonance sweep record identifier when calibrated is true. */
  breath_resonance_source_record_id: string | null;
  /** True when compiled from the literature-anchored illustrative connectome prior. */
  illustrative: boolean;
  /** Versioned frequency-anchor recipe identifier. */
  frequency_recipe: string;
  /** Active compiled objective. */
  objective: ScpnCompiledObjective;
  /** Ordered oscillator parcel names. */
  node_names: string[];
  /** Number of non-zero directed coupling edges. */
  edge_count: number;
  /** Initial t = 0 observable snapshot. */
  snapshot: ScpnState;
  /** Derived entrainment audio mapping parameters. */
  audio_mapping: ScpnAudio;
}

function asRecord(value: unknown, label: string): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error(`Invalid ${label}`);
  }
  return value as Record<string, unknown>;
}

function finiteInRange(
  value: unknown,
  minimum: number,
  maximum: number,
  label: string,
): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value < minimum || value > maximum) {
    throw new Error(`Invalid ${label}`);
  }
  return value;
}

function nonNegativeInteger(value: unknown, maximum: number, label: string): number {
  const num = finiteInRange(value, 0, maximum, label);
  if (!Number.isInteger(num)) {
    throw new Error(`Invalid ${label}`);
  }
  return num;
}

function nonEmptyString(value: unknown, label: string): string {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new Error(`Invalid ${label}`);
  }
  return value;
}

function sha256Hex(value: unknown, label: string): string {
  if (typeof value !== "string" || !SHA256_HEX_RE.test(value)) {
    throw new Error(`Invalid ${label}`);
  }
  return value;
}

function objectiveValue(value: unknown): ScpnCompiledObjective {
  if (value !== "phase_synchronisation" && value !== "cluster_desynchronisation") {
    throw new Error("Invalid SCPN compiled objective");
  }
  return value;
}

/**
 * Validate a decimal unsigned 64-bit seed string and return its canonical digits.
 * @param value Raw candidate decimal string.
 */
export function decimalScpnSeed(value: unknown): string {
  if (typeof value !== "string" || !/^[0-9]{1,20}$/.test(value)) {
    throw new Error("Invalid SCPN uint64 seed");
  }
  const parsed = BigInt(value);
  if (parsed > MAX_UINT64) {
    throw new Error("Invalid SCPN uint64 seed");
  }
  return parsed.toString();
}

/**
 * Validate and serialise `ScpnCompileParams` without precision loss on 64-bit seeds.
 * @param params Optional compile request fields.
 */
export function encodeScpnCompileRequest(params: ScpnCompileParams = {}): string {
  const payload: Record<string, unknown> = {};
  if (params.objective !== undefined) {
    payload.objective = objectiveValue(params.objective);
  }
  if (params.dt_s !== undefined) {
    payload.dt_s = finiteInRange(params.dt_s, 1.0e-5, 0.05, "SCPN dt_s");
  }
  if (params.seed_decimal !== undefined) {
    payload.seed_decimal = decimalScpnSeed(params.seed_decimal);
  }
  if (params.structural_gain !== undefined) {
    payload.structural_gain = finiteInRange(
      params.structural_gain,
      0,
      50,
      "SCPN structural_gain",
    );
  }
  if (params.noise_sigma !== undefined) {
    payload.noise_sigma = finiteInRange(params.noise_sigma, 0, 20, "SCPN noise_sigma");
  }
  if (params.stimulus_drive !== undefined) {
    payload.stimulus_drive = finiteInRange(params.stimulus_drive, 0, 1, "SCPN stimulus_drive");
  }
  if (params.iaf_hz !== undefined) {
    payload.iaf_hz =
      params.iaf_hz === null ? null : finiteInRange(params.iaf_hz, 6, 14, "SCPN iaf_hz");
  }
  if (params.respiratory_resonance_hz !== undefined) {
    payload.respiratory_resonance_hz =
      params.respiratory_resonance_hz === null
        ? null
        : finiteInRange(
            params.respiratory_resonance_hz,
            0.04,
            0.26,
            "SCPN respiratory_resonance_hz",
          );
  }
  return JSON.stringify(payload);
}

/**
 * Validate an `ScpnInfo` response from `POST /api/v1/scpn/init`.
 * @param value Decoded JSON value.
 */
export function validateScpnInfo(value: unknown): ScpnInfo {
  const row = asRecord(value, "SCPN info response");
  if (typeof row.has_rust !== "boolean") {
    throw new Error("Invalid SCPN has_rust flag");
  }
  return {
    status: nonEmptyString(row.status, "SCPN status"),
    has_rust: row.has_rust,
    backend: nonEmptyString(row.backend, "SCPN backend"),
  };
}

/**
 * Validate an `ScpnAudio` mapping object.
 * @param value Decoded JSON value.
 */
export function validateScpnAudio(value: unknown): ScpnAudio {
  const row = asRecord(value, "SCPN audio mapping");
  if (typeof row.theurgic_mode !== "boolean") {
    throw new Error("Invalid SCPN theurgic_mode flag");
  }
  return {
    entrainment_intensity: finiteInRange(
      row.entrainment_intensity,
      0,
      1,
      "SCPN entrainment_intensity",
    ),
    beat_hz: finiteInRange(row.beat_hz, 0.1, 200, "SCPN beat_hz"),
    brainwave_band: nonEmptyString(row.brainwave_band, "SCPN brainwave_band"),
    spatial_angle_deg: finiteInRange(row.spatial_angle_deg, 0, 360, "SCPN spatial_angle_deg"),
    theurgic_mode: row.theurgic_mode,
  };
}

/**
 * Validate `/api/v1/scpn/audio` which returns either `ScpnAudio` or `ScpnErrorPayload`.
 * @param value Decoded JSON value.
 */
export function validateScpnAudioOrError(value: unknown): ScpnAudio | ScpnErrorPayload {
  const row = asRecord(value, "SCPN audio response");
  if (typeof row.error === "string" && row.beat_hz === undefined) {
    return { error: row.error };
  }
  return validateScpnAudio(row);
}

/**
 * Validate an `ScpnSec` Lyapunov functional reading.
 * @param value Decoded JSON value.
 */
export function validateScpnSec(value: unknown): ScpnSec {
  const row = asRecord(value, "SCPN SEC response");
  return {
    v: finiteInRange(row.v, -Number.MAX_VALUE, Number.MAX_VALUE, "SCPN SEC v"),
    v_normalised: finiteInRange(row.v_normalised, 0, 1, "SCPN SEC v_normalised"),
    r_global: finiteInRange(row.r_global, 0, 1, "SCPN SEC r_global"),
    dv_dt: finiteInRange(row.dv_dt, -Number.MAX_VALUE, Number.MAX_VALUE, "SCPN SEC dv_dt"),
    coherence_score: finiteInRange(row.coherence_score, 0, 1, "SCPN SEC coherence_score"),
  };
}

/**
 * Validate `/api/v1/scpn/sec` which returns either `ScpnSec` or `ScpnErrorPayload`.
 * @param value Decoded JSON value.
 */
export function validateScpnSecOrError(value: unknown): ScpnSec | ScpnErrorPayload {
  const row = asRecord(value, "SCPN SEC response");
  if (typeof row.error === "string" && row.coherence_score === undefined) {
    return { error: row.error };
  }
  return validateScpnSec(row);
}

/**
 * Narrow an `ScpnAudio | ScpnErrorPayload` union to a valid `ScpnAudio` reading.
 * @param x Union response returned by `scpnAudio`.
 */
export function isScpnAudio(x: ScpnAudio | ScpnErrorPayload): x is ScpnAudio {
  return typeof (x as ScpnAudio).beat_hz === "number";
}

/**
 * Narrow an `ScpnSec | ScpnErrorPayload` union to a valid `ScpnSec` reading.
 * @param x Union response returned by `scpnSec`.
 */
export function isScpnSec(x: ScpnSec | ScpnErrorPayload): x is ScpnSec {
  return typeof (x as ScpnSec).coherence_score === "number";
}

/**
 * Validate an `ScpnState` snapshot returned by `/state`, `/step`, or `/compile`.
 * @param value Decoded JSON value.
 */
export function validateScpnState(value: unknown): ScpnState {
  const row = asRecord(value, "SCPN state");
  if (!Array.isArray(row.theta) || row.theta.length > 64) {
    throw new Error("Invalid SCPN theta array");
  }
  const theta = row.theta.map((phase) =>
    finiteInRange(phase, -Number.MAX_VALUE, Number.MAX_VALUE, "SCPN phase"),
  );
  const state: ScpnState = {
    theta,
    r_global: finiteInRange(row.r_global, 0, 1, "SCPN r_global"),
    step_count: nonNegativeInteger(row.step_count, Number.MAX_SAFE_INTEGER, "SCPN step_count"),
  };
  const elapsed = row.t ?? row.t_s;
  if (elapsed !== undefined) {
    state.t = finiteInRange(elapsed, 0, Number.MAX_VALUE, "SCPN elapsed time");
  }
  if (row.r_target !== undefined) {
    state.r_target = finiteInRange(row.r_target, 0, 1, "SCPN r_target");
  }
  if (row.r_cluster !== undefined) {
    state.r_cluster = finiteInRange(row.r_cluster, 0, 1, "SCPN r_cluster");
  }
  if (row.metastability !== undefined) {
    state.metastability = finiteInRange(
      row.metastability,
      0,
      Number.MAX_VALUE,
      "SCPN metastability",
    );
  }
  if (row.mean_coupling_k !== undefined) {
    state.mean_coupling_k = finiteInRange(
      row.mean_coupling_k,
      0,
      50,
      "SCPN mean_coupling_k",
    );
  }
  if (row.active_observations !== undefined) {
    state.active_observations = nonNegativeInteger(
      row.active_observations,
      64,
      "SCPN active_observations",
    );
  }
  if (row.program_sha256 !== undefined) {
    state.program_sha256 = sha256Hex(row.program_sha256, "SCPN program_sha256");
  }
  if (row.calibrated !== undefined) {
    if (typeof row.calibrated !== "boolean") {
      throw new Error("Invalid SCPN calibrated flag");
    }
    state.calibrated = row.calibrated;
  }
  if (row.illustrative !== undefined) {
    if (typeof row.illustrative !== "boolean") {
      throw new Error("Invalid SCPN illustrative flag");
    }
    state.illustrative = row.illustrative;
  }
  if (row.model_name !== undefined) {
    state.model_name = nonEmptyString(row.model_name, "SCPN model_name");
  }
  if (row.model_version !== undefined) {
    state.model_version = nonEmptyString(row.model_version, "SCPN model_version");
  }
  return state;
}

/**
 * Validate the response from `POST /api/v1/scpn/step`.
 * @param value Decoded JSON value.
 */
export function validateScpnStepResponse(value: unknown): ScpnStepResponse {
  const row = asRecord(value, "SCPN step response");
  const snapshot = validateScpnState(row.snapshot);
  if (snapshot.t === undefined) {
    throw new Error("SCPN step snapshot requires elapsed time t");
  }
  const result: ScpnStepResponse = {
    snapshot: snapshot as ScpnTimedState,
  };
  if (row.audio_mapping !== undefined) {
    result.audio_mapping = validateScpnAudio(row.audio_mapping);
  }
  return result;
}

/**
 * Validate the response from `GET /api/v1/scpn/layers/frequency-band`.
 * @param value Decoded JSON value.
 */
export function validateScpnLayersResponse(value: unknown): ScpnLayersResponse {
  const row = asRecord(value, "SCPN layers response");
  if (!Array.isArray(row.layers) || row.layers.length === 0 || row.layers.length > 64) {
    throw new Error("Invalid SCPN layers list");
  }
  const layers: ScpnLayer[] = row.layers.map((entry) => {
    const item = asRecord(entry, "SCPN layer entry");
    return {
      layer: nonNegativeInteger(item.layer, 64, "SCPN layer index"),
      name: nonEmptyString(item.name, "SCPN layer name"),
      omega_rad_s: finiteInRange(
        item.omega_rad_s,
        -2_000,
        2_000,
        "SCPN layer omega_rad_s",
      ),
      frequency_hz: finiteInRange(
        item.frequency_hz,
        -400,
        400,
        "SCPN layer frequency_hz",
      ),
      band: nonEmptyString(item.band, "SCPN layer band"),
    };
  });
  const count = nonNegativeInteger(row.count, 64, "SCPN layers count");
  if (count !== layers.length) {
    throw new Error("SCPN layers count does not match layers array length");
  }
  return { layers, count };
}

/** One finite Vietoris-Rips persistence bar returned by `/api/v1/scpn/topology`. */
export interface ScpnPersistenceBar {
  /** Filtration distance where the feature appears. */
  birth: number;
  /** Filtration distance where the feature disappears. */
  death: number;
  /** Finite bar lifetime (`death - birth`). */
  lifetime: number;
}

/** Time-budgeted Vietoris-Rips H0/H1 barcode and `phi_e` summary from `/api/v1/scpn/topology`. */
export interface ScpnTopologySummary {
  /** Finite H0 component-merge bars sorted descending by lifetime. */
  h0_bars: ScpnPersistenceBar[];
  /** Finite H1 loop bars sorted descending by lifetime (empty when `truncated_by_budget`). */
  h1_bars: ScpnPersistenceBar[];
  /** Number of finite H0 bars. */
  h0_count: number;
  /** Number of finite H1 bars (`null` when truncated by budget). */
  h1_count: number | null;
  /** Longest finite H1 bar lifetime (`null` when truncated by budget). */
  h1_max_lifetime: number | null;
  /** Scale-invariant topological complexity proxy in `[0, 1]` (`null` when truncated). */
  phi_e: number | null;
  /** Point count evaluated after uniform strided subsampling. */
  point_count: number;
  /** Requested wall-clock budget in milliseconds. */
  budget_ms: number;
  /** Measured computation duration in milliseconds. */
  elapsed_ms: number;
  /** True when computation completed without truncation inside `budget_ms`. */
  within_budget: boolean;
  /** True when triangle assembly or reduction stopped early; H1 metrics are withheld. */
  truncated_by_budget: boolean;
  /** Cloud provenance: `"delay_embedding"`, `"instantaneous_phases"`, or `"empty"`. */
  cloud_source: string;
  /** Epistemic classification for the barcode maths (`"mathematics"`). */
  evidence_tier: string;
  /** Research framing status (`"contested_research"`). */
  research_status: string;
}

function parseBars(value: unknown): ScpnPersistenceBar[] {
  if (!Array.isArray(value)) throw new Error("Invalid SCPN topology barcode arrays");
  return value.map((item) => {
    const r = asRecord(item, "bar");
    const birth = finiteInRange(r.birth, 0, Number.MAX_VALUE, "bar");
    const death = finiteInRange(r.death, birth, Number.MAX_VALUE, "bar death");
    return { birth, death, lifetime: finiteInRange(r.lifetime, 0, Number.MAX_VALUE, "bar") };
  });
}

/**
 * Validate a live Vietoris-Rips H0/H1 barcode and `phi_e` summary from `/api/v1/scpn/topology`.
 * @param value Decoded JSON value.
 */
export function validateScpnTopology(value: unknown): ScpnTopologySummary {
  const r = asRecord(value, "topology");
  if (typeof r.within_budget !== "boolean" || typeof r.truncated_by_budget !== "boolean") {
    throw new Error("Invalid SCPN topology budget flags");
  }
  const n = (v: unknown) => nonNegativeInteger(v, 4096, "topology");
  const s = (v: unknown) => nonEmptyString(v, "topology");
  const h1Bars = parseBars(r.h1_bars);
  let h1Count: number | null;
  let h1MaxLifetime: number | null;
  let phiE: number | null;
  if (r.truncated_by_budget) {
    if (
      h1Bars.length !== 0 ||
      r.h1_count !== null ||
      r.h1_max_lifetime !== null ||
      r.phi_e !== null
    ) {
      throw new Error("Truncated SCPN topology must withhold H1 metrics");
    }
    h1Count = null;
    h1MaxLifetime = null;
    phiE = null;
  } else {
    h1Count = n(r.h1_count);
    h1MaxLifetime = finiteInRange(r.h1_max_lifetime, 0, Number.MAX_VALUE, "topology");
    phiE = finiteInRange(r.phi_e, 0, 1, "SCPN phi_e");
  }
  return {
    h0_bars: parseBars(r.h0_bars),
    h1_bars: h1Bars,
    h0_count: n(r.h0_count),
    h1_count: h1Count,
    h1_max_lifetime: h1MaxLifetime,
    phi_e: phiE,
    point_count: n(r.point_count),
    budget_ms: finiteInRange(r.budget_ms, 0.1, 10_000, "topology budget_ms"),
    elapsed_ms: finiteInRange(r.elapsed_ms, 0, 10_000, "topology"),
    within_budget: r.within_budget,
    truncated_by_budget: r.truncated_by_budget,
    cloud_source: s(r.cloud_source),
    evidence_tier: s(r.evidence_tier),
    research_status: s(r.research_status),
  };
}

/**
 * Validate an attested `ScpnCompiledResponse` from `POST /api/v1/scpn/compile`.
 * @param value Decoded JSON value.
 */
export function validateScpnCompiledResponse(value: unknown): ScpnCompiledResponse {
  const row = asRecord(value, "SCPN compiled response");
  if (row.status !== "compiled") {
    throw new Error("Unsupported SCPN compile status");
  }
  if (typeof row.has_rust !== "boolean") {
    throw new Error("Invalid SCPN compiled has_rust flag");
  }
  if (row.model_name !== COMPILED_KURAMOTO_MODEL_NAME) {
    throw new Error("Unsupported SCPN compiled model_name");
  }
  if (row.model_version !== COMPILED_KURAMOTO_MODEL_VERSION) {
    throw new Error("Unsupported SCPN compiled model_version");
  }
  if (typeof row.calibrated !== "boolean" || typeof row.illustrative !== "boolean") {
    throw new Error("Invalid SCPN compiled provenance flags");
  }
  const programSha = sha256Hex(row.program_sha256, "SCPN compiled program_sha256");
  const seedDec = decimalScpnSeed(row.seed_decimal);

  let passportSha: string | null = null;
  let iafRecordId: string | null = null;
  let breathRecordId: string | null = null;
  if (row.passport_sha256 !== null && row.passport_sha256 !== undefined) {
    passportSha = sha256Hex(row.passport_sha256, "SCPN passport_sha256");
  }
  if (row.iaf_source_record_id !== null && row.iaf_source_record_id !== undefined) {
    iafRecordId = nonEmptyString(row.iaf_source_record_id, "SCPN iaf_source_record_id");
  }
  if (
    row.breath_resonance_source_record_id !== null &&
    row.breath_resonance_source_record_id !== undefined
  ) {
    breathRecordId = nonEmptyString(
      row.breath_resonance_source_record_id,
      "SCPN breath_resonance_source_record_id",
    );
  }
  if (row.calibrated && (!passportSha || !iafRecordId || !breathRecordId)) {
    throw new Error("Calibrated SCPN response requires server passport attestation");
  }
  if (!row.calibrated && (passportSha || iafRecordId || breathRecordId)) {
    throw new Error("Uncalibrated SCPN response must not carry passport attestation");
  }

  if (!Array.isArray(row.node_names) || row.node_names.length < 2 || row.node_names.length > 64) {
    throw new Error("Invalid SCPN compiled node_names");
  }
  const nodeNames = row.node_names.map((name) => nonEmptyString(name, "SCPN node_name"));
  const snapshot = validateScpnState(row.snapshot);
  if (snapshot.theta.length !== nodeNames.length) {
    throw new Error("SCPN compiled snapshot phase count does not match node_names");
  }
  if (snapshot.program_sha256 !== undefined && snapshot.program_sha256 !== programSha) {
    throw new Error("SCPN compiled snapshot program_sha256 mismatch");
  }

  return {
    status: "compiled",
    has_rust: row.has_rust,
    backend: nonEmptyString(row.backend, "SCPN compiled backend"),
    model_name: COMPILED_KURAMOTO_MODEL_NAME,
    model_version: COMPILED_KURAMOTO_MODEL_VERSION,
    program_sha256: programSha,
    seed_decimal: seedDec,
    calibrated: row.calibrated,
    passport_sha256: passportSha,
    iaf_source_record_id: iafRecordId,
    breath_resonance_source_record_id: breathRecordId,
    illustrative: row.illustrative,
    frequency_recipe: nonEmptyString(row.frequency_recipe, "SCPN frequency_recipe"),
    objective: objectiveValue(row.objective),
    node_names: nodeNames,
    edge_count: nonNegativeInteger(row.edge_count, 4096, "SCPN edge_count"),
    snapshot,
    audio_mapping: validateScpnAudio(row.audio_mapping),
  };
}
