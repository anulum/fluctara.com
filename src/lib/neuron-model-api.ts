// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Runtime-checked single-neuron API client

import { authenticatedJson } from "./api";
import {
  MODEL_VERSION, WORKSPACE_VERSION, decimalSeed, finiteNumber, encodeSimulation,
  encodePreferences, validatePreferences, validateSimulation,
  type SimulationControls, type ModelPreferences, type SyntheticContext,
  type SimulationResponse, type SweepResponse, type BandsResponse,
  type FrequencyPoint, type ModelQuality, type ComparisonModel, type PlvStatus,
} from "./neuron-model-contracts";

function record(value: unknown): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) throw new Error("Invalid model response");
  return value as Record<string, unknown>;
}

function context(value: Record<string, unknown>): SyntheticContext {
  if (value.basis !== "synthetic_single_neuron_model" || value.model_version !== MODEL_VERSION ||
      value.implementation !== "python-standard-library" || value.physiological_measurement !== false) {
    throw new Error("Unsupported model response");
  }
  return { basis: value.basis, model_version: value.model_version, implementation: value.implementation, physiological_measurement: false };
}

function timestamp(value: unknown): string {
  if (typeof value !== "string" || !Number.isFinite(Date.parse(value))) throw new Error("Invalid model timestamp");
  return value;
}

function quality(value: unknown): ModelQuality {
  if (value !== "weak" && value !== "moderate" && value !== "strong") throw new Error("Invalid model quality");
  return value;
}

function integer(value: unknown, minimum: number, maximum: number): number {
  const result = finiteNumber(value, minimum, maximum);
  if (!Number.isInteger(result)) throw new Error("Invalid model count");
  return result;
}

function plvStatus(value: unknown, plv: number): PlvStatus {
  if (value !== "available" && value !== "insufficient_spikes" && value !== "insufficient_cycles") throw new Error("Invalid model PLV status");
  if (value !== "available" && plv !== 0) throw new Error("Unavailable PLV must be zero");
  return value;
}

function point(value: unknown): FrequencyPoint {
  const row = record(value);
  const phase_locking_value = finiteNumber(row.phase_locking_value, 0, 1);
  return {
    frequency_hz: finiteNumber(row.frequency_hz, 0.1, 100),
    phase_locking_value,
    firing_rate_hz: finiteNumber(row.firing_rate_hz, 0, 100_000),
    entrainment_quality: quality(row.entrainment_quality),
    plv_status: plvStatus(row.plv_status, phase_locking_value),
  };
}

function comparisonModel(value: unknown, duration: number): ComparisonModel {
  const row = record(value);
  if (row.tau_mem_ms !== 20 || row.stimulus_amplitude !== 0.5 || row.duration_s !== duration || row.dt_ms !== 0.1 || row.seed_decimal !== "0") {
    throw new Error("Unsupported comparison model");
  }
  return { tau_mem_ms: 20, stimulus_amplitude: 0.5, duration_s: duration, dt_ms: 0.1, seed: "0" };
}

function simulationResponse(value: unknown, controls: SimulationControls): SimulationResponse {
  const root = record(value), row = record(root.simulation), model = record(root.model_config);
  const declaration = context(root);
  const seed = decimalSeed(row.seed_decimal);
  if (seed !== controls.seed || model.seed_decimal !== seed || row.model_version !== MODEL_VERSION ||
      row.implementation !== declaration.implementation || row.entrainment_freq_hz !== controls.entrainment_freq_hz ||
      row.duration_s !== controls.duration_s || row.dt_ms !== controls.dt_ms || model.tau_mem_ms !== controls.tau_mem ||
      model.noise_std !== controls.noise_std || model.dt_ms !== controls.dt_ms) throw new Error("Model controls do not match");
  const spike_count = integer(row.spike_count, 0, 100_000);
  const plv = finiteNumber(row.phase_locking_value, 0, 1);
  const plv_status = plvStatus(row.plv_status, plv);
  // An available PLV needs two spikes; an unavailable one may still follow many (outside whole cycles).
  if (plv_status === "available" && spike_count < 2) throw new Error("Inconsistent model PLV status");
  return {
    ...declaration, timestamp: timestamp(root.timestamp),
    simulation: {
      firing_rate_hz: finiteNumber(row.firing_rate_hz, 0, 100_000), spike_count,
      phase_locking_value: plv, entrainment_quality: quality(row.entrainment_quality),
      mean_membrane_potential: finiteNumber(row.mean_membrane_potential, -Number.MAX_VALUE, Number.MAX_VALUE),
      entrainment_freq_hz: controls.entrainment_freq_hz, model_version: MODEL_VERSION,
      implementation: "python-standard-library", seed, duration_s: controls.duration_s,
      dt_ms: controls.dt_ms, steps: integer(row.steps, 1, 100_000), plv_status,
    },
  };
}

function sweepResponse(value: unknown, preferences: ModelPreferences): SweepResponse {
  const root = record(value), range = record(root.frequency_range_hz);
  const declaration = context(root);
  if (!Array.isArray(root.frequency_response) || root.frequency_response.length !== preferences.steps ||
      range.min !== preferences.min_freq || range.max !== preferences.max_freq) throw new Error("Invalid model grid response");
  const points = root.frequency_response.map(point);
  if (points[0].frequency_hz !== preferences.min_freq || points.at(-1)!.frequency_hz !== preferences.max_freq ||
      points.some((p, index) => index > 0 && p.frequency_hz < points[index - 1].frequency_hz)) throw new Error("Invalid model grid order");
  const peak = points.reduce((best, p) => p.phase_locking_value > best.phase_locking_value ? p : best);
  if (root.peak_plv !== peak.phase_locking_value || root.optimal_frequency_hz !== peak.frequency_hz) throw new Error("Invalid model grid maximum");
  return { ...declaration, frequency_response: points, peak_plv: peak.phase_locking_value,
    optimal_frequency_hz: peak.frequency_hz, model_info: comparisonModel(root.model_info, 1), timestamp: timestamp(root.timestamp) };
}

function bandsResponse(value: unknown): BandsResponse {
  const root = record(value), rows = record(root.brainwave_entrainment_analysis);
  const declaration = context(root);
  const frequencies = { delta: 2, theta: 6, alpha: 10, beta: 20, gamma: 40 };
  if (Object.keys(rows).length !== 5 || root.ranking_basis !== "synthetic_model_phase_locking") throw new Error("Invalid model comparison");
  const bands = Object.entries(frequencies).map(([band, frequency]) => {
    const p = point(rows[band]);
    if (p.frequency_hz !== frequency) throw new Error("Invalid model band input");
    return { ...p, band };
  });
  const expected = [...bands].sort((a, b) => b.phase_locking_value - a.phase_locking_value);
  if (!Array.isArray(root.effectiveness_ranking) || root.effectiveness_ranking.length !== 5) throw new Error("Invalid model ranking");
  const ranking = root.effectiveness_ranking.map((value, index) => {
    const p = record(value);
    if (p.band !== expected[index].band || p.plv !== expected[index].phase_locking_value) throw new Error("Inconsistent model ranking");
    return { band: expected[index].band, plv: expected[index].phase_locking_value };
  });
  return { ...declaration, bands, ranking, model_info: comparisonModel(root.model_info, 2), timestamp: timestamp(root.timestamp) };
}

function preferencesResponse(value: unknown): ModelPreferences | null {
  const root = record(value);
  context(root);
  if (root.preferences === null) {
    if (root.seed_decimal !== null) throw new Error("Invalid absent model preferences");
    return null;
  }
  const row = record(root.preferences), simulation = record(row.simulation);
  if (row.schema_version !== WORKSPACE_VERSION) throw new Error("Unsupported saved model settings");
  return validatePreferences({
    schema_version: WORKSPACE_VERSION, min_freq: finiteNumber(row.min_freq, 0.1, 50),
    max_freq: finiteNumber(row.max_freq, 1, 100), steps: integer(row.steps, 5, 50),
    simulation: {
      entrainment_freq_hz: finiteNumber(simulation.entrainment_freq_hz, 0.1, 100),
      duration_s: finiteNumber(simulation.duration_s, 0.1, 10), amplitude: finiteNumber(simulation.amplitude, 0, 1),
      tau_mem: finiteNumber(simulation.tau_mem, 5, 100), noise_std: finiteNumber(simulation.noise_std, 0, 0.5),
      dt_ms: finiteNumber(simulation.dt_ms, Number.MIN_VALUE, 100), seed: decimalSeed(root.seed_decimal),
    },
  });
}

/** Actual authenticated operations, with cancellation and runtime validation at every boundary. */
export const neuronModelApi = {
  /** Run an admitted neuron simulation and validate its exact controls and model provenance. */
  async simulate(controls: SimulationControls, signal: AbortSignal): Promise<SimulationResponse> {
    const admitted = validateSimulation(controls);
    return simulationResponse(await authenticatedJson<unknown>("/api/v1/lif/simulate-entrainment", {
      method: "POST", body: encodeSimulation(admitted), signal,
    }), admitted);
  },
  /** Compare an admitted frequency grid and validate every returned model point. */
  async sweep(preferences: ModelPreferences, signal: AbortSignal): Promise<SweepResponse> {
    const admitted = validatePreferences(preferences);
    return sweepResponse(await authenticatedJson<unknown>(`/api/v1/lif/frequency-response?min_freq=${admitted.min_freq}&max_freq=${admitted.max_freq}&steps=${admitted.steps}`, { signal }), admitted);
  },
  /** Load and validate the five fixed-input model comparisons and their ranking basis. */
  async bands(signal: AbortSignal): Promise<BandsResponse> {
    return bandsResponse(await authenticatedJson<unknown>("/api/v1/lif/brainwave-entrainment", { signal }));
  },
  /** Read authenticated saved settings, preserving a genuine unsaved null result. */
  async load(signal: AbortSignal): Promise<ModelPreferences | null> {
    return preferencesResponse(await authenticatedJson<unknown>("/api/v1/lif/workspace", { signal }));
  },
  /** Save complete admitted settings and refuse a contradictory committed echo. */
  async save(preferences: ModelPreferences, signal: AbortSignal): Promise<ModelPreferences> {
    const admitted = validatePreferences(preferences);
    const saved = preferencesResponse(await authenticatedJson<unknown>("/api/v1/lif/workspace", {
      method: "PUT", body: encodePreferences(admitted), signal,
    }));
    if (!saved || encodePreferences(saved) !== encodePreferences(admitted)) throw new Error("Saved model settings do not match");
    return saved;
  },
  /** Delete only the authenticated account's saved model settings. */
  async remove(signal: AbortSignal): Promise<boolean> {
    const result = record(await authenticatedJson<unknown>("/api/v1/lif/workspace", { method: "DELETE", signal }));
    if (typeof result.deleted !== "boolean") throw new Error("Invalid model deletion response");
    return result.deleted;
  },
};
