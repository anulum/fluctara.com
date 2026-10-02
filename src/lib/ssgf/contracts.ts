// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Compiled geometry transport contracts

/** Exact supported format for complete account-owned controls. */
export const WORKSPACE_VERSION = "fluctara.ssgf.workspace.v1";

/** Complete controls; every seed digit remains text until native wire encoding. */
export interface Preferences {
  /** Version of the persisted control document. */
  schema_version: typeof WORKSPACE_VERSION;
  /** Canonical geometry size, exactly sixteen layers. */
  n: 16;
  /** Finite dimensionless learning scale in [0, 1]. */
  lr_z: number;
  /** Native micro iterations per outer cycle, 1 through 100. */
  n_micro: number;
  /** Finite dimensionless diffusion scale in [0, 1]. */
  noise_amp: number;
  /** Enable the native phase-geometry bridge operator. */
  pgbo_enabled: boolean;
  /** Canonical unsigned64-bit decimal digits, without leading zeros. */
  seed_decimal: string;
  /** Requested outer cycles, 1 through 100, within the geometry lifetime cap. */
  n_outer: number;
}

/** Atomic native coherence and completed-cycle snapshot. */
export interface GeometryState {
  /** Dimensionless coherence from the actual compiled geometry. */
  r_global: number;
  /** Completed outer cycles, bounded at 200 for one geometry lifetime. */
  step_count: number;
}

/** The twelve fields projected by the existing native bridge. */
export interface StepLog {
  /** Zero-based outer-cycle index. */
  step: number;
  /** Dimensionless native coherence. */
  r_global: number;
  /** Dimensionless Fiedler eigenvalue. */
  fiedler_value: number;
  /** Dimensionless spectral gap. */
  spectral_gap: number;
  /** Native total model cost, in dimensionless model units. */
  u_total: number;
  /** Native micro-cycle model cost, in dimensionless model units. */
  c_micro: number;
  /** Prototype model gate decision. */
  gate_open: boolean;
  /** Prototype model refusal decision. */
  refusal: boolean;
  /** Dimensionless observer statistic. */
  tcbo_p_h1: number;
  /** Prototype observer gate decision. */
  tcbo_gate_open: boolean;
  /** Dimensionless bridge operator norm. */
  pgbo_u_norm: number;
  /** Dimensionless bridge matrix Frobenius norm. */
  pgbo_h_frob: number;
}

/** Native audio intent; these values are neither emitted sound nor measured physiology. */
export interface AudioMapping {
  /** Dimensionless simulated coherence. */
  r_global: number;
  /** Dimensionless intended entrainment intensity. */
  entrainment_intensity: number;
  /** Intended beat frequency in Hz. */
  beat_hz: number;
  /** Intended pulse frequency in Hz. */
  pulse_hz: number;
  /** Intended spatial angle in degrees. */
  spatial_angle_deg: number;
  /** Native model band label. */
  brainwave_band: string;
  /** Dimensionless native spectral stability. */
  fiedler_stability: number;
  /** Dimensionless native spectral gap. */
  spectral_gap: number;
  /** Dimensionless native geometry density. */
  geometry_density: number;
  /** Prototype layer16 gate decision. */
  l16_gate_open: boolean;
  /** Prototype layer16 refusal decision. */
  l16_refusal: boolean;
  /** Dimensionless observer statistic. */
  tcbo_p_h1: number;
  /** Prototype observer gate decision. */
  tcbo_gate_open: boolean;
  /** Dimensionless bridge operator norm. */
  pgbo_u_norm: number;
  /** Dimensionless bridge matrix Frobenius norm. */
  pgbo_h_frob: number;
  /** Native simulated high-coherence mode. */
  high_coherence_mode: boolean;
  /** Dimensionless intended coherence multiplier. */
  coherence_boost_factor: number;
}

/** Logs and audio intent from one completely admitted native advancement. */
export interface GeometryRun {
  /** Complete ordered native log batch. */
  logs: StepLog[];
  /** Audio intent at the end of the same advancement. */
  audio_mapping: AudioMapping;
}

/** Distinct lifetime owners; a socket never observes the account REST engine. */
export type GeometryScope = "account-rest" | "connection-stream";

/** A workbench's observed receipts, with unknown prior controls preserved as null. */
export interface Observation {
  /** Owner scope of these observations. */
  scope: GeometryScope;
  /** Controls used for explicit initialisation here; prior controls remain unknown. */
  initialisation: Preferences | null;
  /** Only completed observed native log batches. */
  logs: StepLog[];
  /** Last actual snapshot, or null when none has been observed. */
  state: GeometryState | null;
  /** Last actual native intent, or null when none has been observed. */
  audio: AudioMapping | null;
}

/** Require a JSON object without treating arrays or null as a response. */
export function responseRecord(value: unknown): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) throw new Error("Invalid SSGF response.");
  return value as Record<string, unknown>;
}

function finite(value: unknown, minimum = -Number.MAX_VALUE, maximum = Number.MAX_VALUE): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value < minimum || value > maximum) throw new Error("Invalid SSGF number.");
  return value;
}

function integer(value: unknown, minimum: number, maximum: number): number {
  const count = finite(value, minimum, maximum);
  if (!Number.isInteger(count)) throw new Error("Invalid SSGF count.");
  return count;
}

function boolean(value: unknown): boolean {
  if (typeof value !== "boolean") throw new Error("Invalid SSGF flag.");
  return value;
}

/** Admit exact unsigned64-bit digits without converting them through Number. */
export function decimalSeed(value: unknown): string {
  if (typeof value !== "string" || !/^(0|[1-9][0-9]{0,19})$/.test(value) || BigInt(value) > BigInt("18446744073709551615")) throw new Error("Invalid SSGF seed.");
  return value;
}

/** The native owner's default controls, with an explicit one-cycle batch. */
export function defaultPreferences(): Preferences {
  return { schema_version: WORKSPACE_VERSION, n: 16, lr_z: 0.01, n_micro: 10, noise_amp: 0.02, pgbo_enabled: true, seed_decimal: "42", n_outer: 1 };
}

/** Admit outer-cycle work without changing the active geometry's initialisation. */
export function outerCycles(value: unknown): number {
  return integer(value, 1, 100);
}

/** Admit all complete controls; unknown fields and silent defaults are refused. */
export function validatePreferences(value: unknown): Preferences {
  const row = responseRecord(value);
  if (row.schema_version !== WORKSPACE_VERSION || Object.keys(row).length !== 8 || row.n !== 16) throw new Error("Unsupported SSGF controls.");
  return { schema_version: WORKSPACE_VERSION, n: 16, lr_z: finite(row.lr_z, 0, 1), n_micro: integer(row.n_micro, 1, 100),
    noise_amp: finite(row.noise_amp, 0, 1), pgbo_enabled: boolean(row.pgbo_enabled), seed_decimal: decimalSeed(row.seed_decimal), n_outer: outerCycles(row.n_outer) };
}

/** Encode complete saved controls with the seed kept as JSON text. */
export function encodePreferences(value: Preferences): string {
  return JSON.stringify(validatePreferences(value));
}

/** Build the existing REST initialisation query with every seed digit intact. */
export function initQuery(value: Preferences): string {
  const p = validatePreferences(value);
  return new URLSearchParams({ n: String(p.n), lr_z: String(p.lr_z), n_micro: String(p.n_micro), noise_amp: String(p.noise_amp),
    pgbo_enabled: String(p.pgbo_enabled), seed: p.seed_decimal }).toString();
}

/** Encode the existing socket integer seed directly from admitted decimal digits. */
export function initCommand(value: Preferences): string {
  const p = validatePreferences(value);
  const body = JSON.stringify({ action: "init", n: p.n, lr_z: p.lr_z, n_micro: p.n_micro, noise_amp: p.noise_amp, pgbo_enabled: p.pgbo_enabled });
  return `${body.slice(0, -1)},"seed":${p.seed_decimal}}`;
}

/** Validate an atomic compiled state snapshot. */
export function parseState(value: unknown): GeometryState {
  const row = responseRecord(value);
  return { r_global: finite(row.r_global), step_count: integer(row.step_count, 0, 200) };
}

/** Validate every field of one unchanged native log projection. */
export function parseLog(value: unknown): StepLog {
  const r = responseRecord(value);
  return { step: integer(r.step, 0, 199), r_global: finite(r.r_global), fiedler_value: finite(r.fiedler_value), spectral_gap: finite(r.spectral_gap),
    u_total: finite(r.u_total), c_micro: finite(r.c_micro), gate_open: boolean(r.gate_open), refusal: boolean(r.refusal),
    tcbo_p_h1: finite(r.tcbo_p_h1), tcbo_gate_open: boolean(r.tcbo_gate_open), pgbo_u_norm: finite(r.pgbo_u_norm), pgbo_h_frob: finite(r.pgbo_h_frob) };
}

/** Validate the complete native seventeen-field audio intent. */
export function parseAudio(value: unknown): AudioMapping {
  const r = responseRecord(value);
  if (typeof r.brainwave_band !== "string" || r.brainwave_band.length === 0) throw new Error("Invalid SSGF band.");
  return { r_global: finite(r.r_global), entrainment_intensity: finite(r.entrainment_intensity), beat_hz: finite(r.beat_hz), pulse_hz: finite(r.pulse_hz),
    spatial_angle_deg: finite(r.spatial_angle_deg), brainwave_band: r.brainwave_band, fiedler_stability: finite(r.fiedler_stability), spectral_gap: finite(r.spectral_gap),
    geometry_density: finite(r.geometry_density), l16_gate_open: boolean(r.l16_gate_open), l16_refusal: boolean(r.l16_refusal), tcbo_p_h1: finite(r.tcbo_p_h1),
    tcbo_gate_open: boolean(r.tcbo_gate_open), pgbo_u_norm: finite(r.pgbo_u_norm), pgbo_h_frob: finite(r.pgbo_h_frob), high_coherence_mode: boolean(r.high_coherence_mode),
    coherence_boost_factor: finite(r.coherence_boost_factor) };
}

/** Refuse an incomplete or disordered advancement before displaying any of its logs. */
export function parseRun(value: unknown, requested: number): GeometryRun {
  const row = responseRecord(value);
  outerCycles(requested);
  if (!Array.isArray(row.logs) || row.logs.length !== requested) throw new Error("Incomplete SSGF batch.");
  const logs = row.logs.map(parseLog);
  if (logs.some((log, index) => log.step !== logs[0].step + index)) throw new Error("Disordered SSGF batch.");
  return { logs, audio_mapping: parseAudio(row.audio_mapping) };
}

/** Export only observed receipts, preserving scope, seed digits and simulation limits. */
export function geometryExport(observation: Observation): string {
  if (observation.scope !== "account-rest" && observation.scope !== "connection-stream") throw new Error("Invalid SSGF scope.");
  if (!observation.state && !observation.audio && observation.logs.length === 0) throw new Error("No SSGF observations to export.");
  if (observation.logs.length > 200) throw new Error("SSGF observation history exceeds its lifetime cap.");
  return JSON.stringify({ schema_version: "fluctara.ssgf.observation.v1", basis: "synthetic_geometry_model", implementation: "compiled-rust",
    physiological_measurement: false, emitted_audio: false, geometry_persisted: false, scope: observation.scope,
    initialisation: observation.initialisation === null ? null : validatePreferences(observation.initialisation),
    logs: observation.logs.map(parseLog), state: observation.state === null ? null : parseState(observation.state),
    audio: observation.audio === null ? null : parseAudio(observation.audio) }, null, 2);
}
