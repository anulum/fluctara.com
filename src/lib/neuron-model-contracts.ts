// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Lossless single-neuron controls and exports

/** Declared numerical model, independent of the account preference format. */
export const MODEL_VERSION = "fluctara.lif.v1";
/** Version of the complete saved control document. */
export const WORKSPACE_VERSION = "fluctara.lif.workspace.v1";

/** Configurable single-run controls; the uint64 seed never becomes a JS Number. */
export interface SimulationControls {
  entrainment_freq_hz: number;
  duration_s: number;
  amplitude: number;
  tau_mem: number;
  noise_std: number;
  dt_ms: number;
  seed: string;
}

/** Entire account-owned single-run and grid preference document. */
export interface ModelPreferences {
  schema_version: typeof WORKSPACE_VERSION;
  simulation: SimulationControls;
  min_freq: number;
  max_freq: number;
  steps: number;
}

/** Shared declaration checked on every successful model response. */
export interface SyntheticContext {
  basis: "synthetic_single_neuron_model";
  model_version: typeof MODEL_VERSION;
  implementation: "python-standard-library";
  physiological_measurement: false;
}

/** Heuristic categories of synthetic phase alignment, without efficacy meaning. */
export type ModelQuality = "weak" | "moderate" | "strong";

/** Complete numerical summary with a canonical decimal seed. */
export interface SimulationResult {
  firing_rate_hz: number;
  spike_count: number;
  phase_locking_value: number;
  entrainment_quality: ModelQuality;
  mean_membrane_potential: number;
  entrainment_freq_hz: number;
  model_version: typeof MODEL_VERSION;
  implementation: "python-standard-library";
  seed: string;
  duration_s: number;
  dt_ms: number;
  steps: number;
  plv_status: "available" | "insufficient_spikes";
}

/** One actual point in a frequency grid or fixed band comparison. */
export interface FrequencyPoint {
  frequency_hz: number;
  phase_locking_value: number;
  firing_rate_hz: number;
  entrainment_quality: ModelQuality;
}

/** Fixed controls used by comparison operations, separate from the editable run. */
export interface ComparisonModel {
  tau_mem_ms: number;
  stimulus_amplitude: number;
  duration_s: number;
  dt_ms: number;
  seed: string;
}

/** Validated simulation response; retains only declared fields with lossless seed. */
export interface SimulationResponse extends SyntheticContext {
  simulation: SimulationResult;
  timestamp: string;
}

/** Entire verified grid, with the first maximal point and its fixed model controls. */
export interface SweepResponse extends SyntheticContext {
  frequency_response: FrequencyPoint[];
  optimal_frequency_hz: number;
  peak_plv: number;
  model_info: ComparisonModel;
  timestamp: string;
}

/** All five illustrative fixed inputs; their ranking has no therapeutic meaning. */
export interface BandsResponse extends SyntheticContext {
  bands: (FrequencyPoint & { band: string })[];
  ranking: { band: string; plv: number }[];
  model_info: ComparisonModel;
  timestamp: string;
}

/** Result snapshots retain the controls that actually produced each outcome. */
export interface ModelResults {
  simulation?: { controls: SimulationControls; response: SimulationResponse };
  sweep?: { controls: Pick<ModelPreferences, "min_freq" | "max_freq" | "steps">; response: SweepResponse };
  bands?: BandsResponse;
}

/** Fresh controls, without sharing mutable state between mounted accounts. */
export function defaultPreferences(): ModelPreferences {
  return {
    schema_version: WORKSPACE_VERSION,
    simulation: { entrainment_freq_hz: 10, duration_s: 1, amplitude: 0.5, tau_mem: 20, noise_std: 0, dt_ms: 0.1, seed: "0" },
    min_freq: 1, max_freq: 50, steps: 10,
  };
}

/** Admit a full decimal uint64 seed and return its canonical digit representation. */
export function decimalSeed(value: unknown): string {
  if (typeof value !== "string" || !/^[0-9]{1,20}$/.test(value)) throw new Error("Invalid model seed");
  const seed = BigInt(value);
  if (seed > BigInt("18446744073709551615")) throw new Error("Invalid model seed");
  return seed.toString();
}

/** Require a finite numeric JSON value within an explicit model range. */
export function finiteNumber(value: unknown, minimum: number, maximum: number): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value < minimum || value > maximum) {
    throw new Error("Invalid model number");
  }
  return value;
}

/** Admit all single-run controls before encoding a request or saving preferences. */
export function validateSimulation(controls: SimulationControls): SimulationControls {
  const admitted: SimulationControls = {
    entrainment_freq_hz: finiteNumber(controls.entrainment_freq_hz, 0.1, 100),
    duration_s: finiteNumber(controls.duration_s, 0.1, 10),
    amplitude: finiteNumber(controls.amplitude, 0, 1),
    tau_mem: finiteNumber(controls.tau_mem, 5, 100),
    noise_std: finiteNumber(controls.noise_std, 0, 0.5),
    dt_ms: finiteNumber(controls.dt_ms, Number.MIN_VALUE, 100),
    seed: decimalSeed(controls.seed),
  };
  if (admitted.dt_ms > admitted.tau_mem || admitted.duration_s * 1000 > 100_000 * admitted.dt_ms) {
    throw new Error("Invalid model clock or step budget");
  }
  return admitted;
}

/** Admit the version, ascending sample grid and full single-run settings. */
export function validatePreferences(preferences: ModelPreferences): ModelPreferences {
  if (preferences.schema_version !== WORKSPACE_VERSION) throw new Error("Unsupported model preferences");
  const min_freq = finiteNumber(preferences.min_freq, 0.1, 50);
  const max_freq = finiteNumber(preferences.max_freq, 1, 100);
  const steps = finiteNumber(preferences.steps, 5, 50);
  if (min_freq > max_freq || !Number.isInteger(steps)) throw new Error("Invalid model grid");
  return { schema_version: WORKSPACE_VERSION, simulation: validateSimulation(preferences.simulation), min_freq, max_freq, steps };
}

/** Encode an admitted seed as exact JSON integer digits, preserving the backend contract. */
export function encodeSimulation(controls: SimulationControls): string {
  const { seed, ...numeric } = validateSimulation(controls);
  return `${JSON.stringify(numeric).slice(0, -1)},"seed":${seed}}`;
}

/** Encode nested preferences without ever rounding their uint64 seed. */
export function encodePreferences(preferences: ModelPreferences): string {
  const { simulation, ...grid } = validatePreferences(preferences);
  return `${JSON.stringify(grid).slice(0, -1)},"simulation":${encodeSimulation(simulation)}}`;
}

/** Produce a private JSON artifact from actual result snapshots, with decimal string seeds. */
export function modelExport(results: ModelResults): string {
  if (!results.simulation && !results.sweep && !results.bands) throw new Error("No model result to export");
  return JSON.stringify({
    schema_version: "fluctara.lif.export.v1",
    model_version: MODEL_VERSION,
    basis: "synthetic_single_neuron_model",
    physiological_measurement: false,
    units: { potential: "arbitrary_model_units", drive: "model_units_per_millisecond", clock: "milliseconds", frequency: "hertz" },
    exported_at: new Date().toISOString(),
    results,
  }, null, 2) + "\n";
}
