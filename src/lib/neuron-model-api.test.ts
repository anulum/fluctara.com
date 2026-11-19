// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Actual HTTP client, model metadata and exact-seed export

import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { actualJson, startRuntime, stopRuntime, selectAccount, runtimeFetch } from "../../tests/neuron-model-runtime";
import { neuronModelApi } from "./neuron-model-api";
import { defaultPreferences, encodeSimulation, modelExport } from "./neuron-model-contracts";
import { authenticatedJson } from "./api";

const signal = () => new AbortController().signal;
beforeAll(() => startRuntime(), 120_000); afterAll(stopRuntime, 120_000);
afterEach(() => { vi.restoreAllMocks(); globalThis.fetch = runtimeFetch; selectAccount(0); });

describe("actual model API client", () => {
  it("keeps absolute Request inputs, bodies and aborts inside its owned real runtime", async () => {
    const preferences = defaultPreferences(); preferences.simulation.duration_s = 0.1;
    const csrf = document.cookie.match(/(?:^|; )fl_csrf=([^;]+)/)![1];
    const request = new Request("https://example.invalid/api/v1/lif/simulate-entrainment?fixture=owned", {
      method: "POST", body: encodeSimulation(preferences.simulation),
      headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf },
    });
    const response = await runtimeFetch(request);
    expect(response.status).toBe(200);
    expect((await response.json()).simulation.duration_s).toBe(0.1);
    const controller = new AbortController(); controller.abort();
    await expect(runtimeFetch(new Request("https://example.invalid/api/v1/lif/workspace", { signal: controller.signal }))).rejects.toThrow();
    await expect(runtimeFetch("https://example.invalid/health")).rejects.toThrow("only accepts API requests");
  });

  it("runs all operations with exact seed, owner persistence, replay and private export", async () => {
    expect(await neuronModelApi.remove(signal())).toBe(false);
    expect(await neuronModelApi.load(signal())).toBeNull();
    const controls = defaultPreferences(); controls.simulation.seed = "18446744073709551615";
    controls.simulation.duration_s = 0.1; controls.simulation.noise_std = 0.3;
    controls.min_freq = 2; controls.max_freq = 20; controls.steps = 5;
    const simulation = await neuronModelApi.simulate(controls.simulation, signal());
    expect(simulation.simulation.seed).toBe("18446744073709551615");
    expect(simulation.physiological_measurement).toBe(false);
    expect(await neuronModelApi.save(controls, signal())).toEqual(controls);
    expect(await neuronModelApi.load(signal())).toEqual(controls);
    selectAccount(1); expect(await neuronModelApi.load(signal())).toBeNull();
    expect(await neuronModelApi.remove(signal())).toBe(false); selectAccount(0);
    const replay = await neuronModelApi.simulate(controls.simulation, signal());
    expect(replay.simulation).toEqual(simulation.simulation);
    const sweep = await neuronModelApi.sweep(controls, signal());
    expect(sweep.frequency_response.map((p) => p.frequency_hz)).toEqual([2, 6.5, 11, 15.5, 20]);
    const bands = await neuronModelApi.bands(signal()); expect(bands.bands).toHaveLength(5);
    const artifact = JSON.parse(modelExport({ simulation: { controls: controls.simulation, response: simulation }, sweep: { controls, response: sweep }, bands }));
    expect(artifact.results.simulation.response.simulation.seed).toBe("18446744073709551615");
    expect(artifact.results.sweep.response.model_info.seed).toBe("0");
    expect(await neuronModelApi.remove(signal())).toBe(true);
    expect(await neuronModelApi.load(signal())).toBeNull();
  });

  it("preserves an unavailable PLV, a true zero drive and a repeated equal grid", async () => {
    const controls = defaultPreferences(); controls.simulation.amplitude = 0; controls.simulation.duration_s = 0.1;
    const result = await neuronModelApi.simulate(controls.simulation, signal());
    expect(result.simulation.plv_status).toBe("insufficient_spikes");
    expect(result.simulation.phase_locking_value).toBe(0);
    controls.min_freq = 1; controls.max_freq = 1; controls.steps = 5;
    expect((await neuronModelApi.sweep(controls, signal())).optimal_frequency_hz).toBe(1);
  });

  it("reports a PLV over less than one whole input cycle as unavailable, run and grid alike", async () => {
    const controls = defaultPreferences(); controls.simulation.entrainment_freq_hz = 0.5;
    const result = await neuronModelApi.simulate(controls.simulation, signal());
    expect(result.simulation.spike_count).toBeGreaterThan(1);
    expect([result.simulation.plv_status, result.simulation.phase_locking_value]).toEqual(["insufficient_cycles", 0]);
    controls.min_freq = 0.1; controls.max_freq = 10; controls.steps = 5;
    const sweep = await neuronModelApi.sweep(controls, signal());
    expect(sweep.frequency_response[0]).toMatchObject({ plv_status: "insufficient_cycles", phase_locking_value: 0 });
    expect(sweep.frequency_response.at(-1)!.plv_status).toBe("available");
    expect((await neuronModelApi.bands(signal())).bands.every((band) => band.plv_status === "available")).toBe(true);
  });

  it("refuses anonymous real requests and propagates an actual abort", async () => {
    selectAccount(null); await expect(neuronModelApi.load(signal())).rejects.toThrow();
    selectAccount(0);
    const controller = new AbortController(); controller.abort();
    await expect(neuronModelApi.bands(controller.signal)).rejects.toThrow();
  });

  it("rejects malformed success metadata from fault injection after a real positive request", async () => {
    const controls = defaultPreferences().simulation; controls.duration_s = 0.1;
    const original = await actualJson("/api/v1/lif/simulate-entrainment", encodeSimulation(controls));
    for (const fault of [null, [], { ...original as object, physiological_measurement: true }, { ...original as object, model_version: "obsolete" }]) {
      vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(new Response(JSON.stringify(fault), { status: 200 }));
      await expect(neuronModelApi.simulate(controls, signal())).rejects.toThrow();
      vi.restoreAllMocks(); globalThis.fetch = runtimeFetch;
    }
  });

  it("rejects inconsistent numerical and persistence contracts derived from actual success responses", async () => {
    const preferences = defaultPreferences(); preferences.simulation.duration_s = 0.1;
    const simulation = await actualJson("/api/v1/lif/simulate-entrainment", encodeSimulation(preferences.simulation));
    const sweep = await actualJson("/api/v1/lif/frequency-response?min_freq=1&max_freq=50&steps=10");
    const bands = await actualJson("/api/v1/lif/brainwave-entrainment");
    await neuronModelApi.save(preferences, signal());
    const saved = await actualJson("/api/v1/lif/workspace");
    const removed = await authenticatedJson<unknown>("/api/v1/lif/workspace", { method: "DELETE", signal: signal() });
    const absent = await actualJson("/api/v1/lif/workspace");

    async function refuse(wire: unknown, path: (string | number)[], value: unknown, action: () => Promise<unknown>) {
      const fault = structuredClone(wire) as Record<string, unknown>;
      let target = fault;
      for (const key of path.slice(0, -1)) target = target[key] as Record<string, unknown>;
      target[path.at(-1)!] = value;
      vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(new Response(JSON.stringify(fault), { status: 200 }));
      await expect(action(), path.join(".")).rejects.toThrow();
      vi.restoreAllMocks(); globalThis.fetch = runtimeFetch;
    }

    const simulate = () => neuronModelApi.simulate(preferences.simulation, signal());
    for (const [path, value] of [
      [["basis"], "measured"], [["implementation"], "unknown"],
      [["simulation"], null], [["simulation"], []], [["model_config"], null],
      [["simulation", "seed_decimal"], "1"], [["model_config", "seed_decimal"], "1"],
      [["simulation", "model_version"], "obsolete"], [["simulation", "implementation"], "other"],
      [["simulation", "entrainment_freq_hz"], 11], [["simulation", "duration_s"], 1], [["simulation", "dt_ms"], 1],
      [["model_config", "tau_mem_ms"], 21], [["model_config", "noise_std"], 0.1], [["model_config", "dt_ms"], 1],
      [["simulation", "plv_status"], "unknown"], [["simulation", "plv_status"], "insufficient_cycles"],
      [["simulation", "spike_count"], 2.5],
      [["simulation", "spike_count"], 0], [["simulation", "entrainment_quality"], "excellent"],
      [["simulation", "steps"], 0.5], [["timestamp"], 123], [["timestamp"], "invalid date"],
    ] as [string[], unknown][]) await refuse(simulation, path, value, simulate);
    const zero = { ...preferences.simulation, amplitude: 0 };
    const silent = await actualJson("/api/v1/lif/simulate-entrainment", encodeSimulation(zero));
    await refuse(silent, ["simulation", "phase_locking_value"], 0.2, () => neuronModelApi.simulate(zero, signal()));

    const grid = () => neuronModelApi.sweep(preferences, signal());
    for (const [path, value] of [
      [["frequency_response"], {}], [["frequency_response"], []], [["frequency_range_hz", "min"], 2], [["frequency_range_hz", "max"], 49],
      [["frequency_response", 0, "frequency_hz"], 2], [["frequency_response", 9, "frequency_hz"], 49],
      [["frequency_response", 5, "frequency_hz"], 1], [["peak_plv"], -1], [["optimal_frequency_hz"], 100],
      [["frequency_response", 0, "plv_status"], "unknown"], [["frequency_response", 9, "plv_status"], "insufficient_cycles"],
      [["model_info", "tau_mem_ms"], 21], [["model_info", "stimulus_amplitude"], 0.6],
      [["model_info", "duration_s"], 2], [["model_info", "dt_ms"], 1], [["model_info", "seed_decimal"], "1"],
    ] as [(string | number)[], unknown][]) await refuse(sweep, path, value, grid);

    const compare = () => neuronModelApi.bands(signal());
    const bandRows = (bands as Record<string, unknown>).brainwave_entrainment_analysis as Record<string, unknown>;
    for (const [path, value] of [
      [["brainwave_entrainment_analysis"], { ...bandRows, extra: {} }], [["ranking_basis"], "therapeutic"],
      [["brainwave_entrainment_analysis", "theta", "frequency_hz"], 7],
      [["effectiveness_ranking"], {}], [["effectiveness_ranking"], []],
      [["effectiveness_ranking", 0, "band"], "unknown"], [["effectiveness_ranking", 0, "plv"], -1],
    ] as [(string | number)[], unknown][]) await refuse(bands, path, value, compare);

    const load = () => neuronModelApi.load(signal());
    await refuse(absent, ["seed_decimal"], "0", load);
    await refuse(saved, ["preferences", "schema_version"], "obsolete", load);
    await refuse(saved, ["preferences", "simulation"], [], load);
    await refuse(saved, ["preferences", "steps"], 5.5, load);
    await refuse(saved, ["seed_decimal"], "18446744073709551616", load);
    await refuse(saved, ["preferences", "simulation", "dt_ms"], 100, load);
    await refuse(absent, ["seed_decimal"], null, () => neuronModelApi.save(preferences, signal()));
    await refuse(saved, ["preferences", "simulation", "amplitude"], 0.6, () => neuronModelApi.save(preferences, signal()));
    await refuse(removed, ["deleted"], "true", () => neuronModelApi.remove(signal()));
  });
});
