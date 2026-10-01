// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Model control admission and lossless JSON behaviour

import { describe, expect, it } from "vitest";
import {
  decimalSeed, finiteNumber, defaultPreferences, validateSimulation,
  validatePreferences, encodeSimulation, encodePreferences, modelExport,
  type ModelPreferences, type SimulationControls,
} from "./neuron-model-contracts";

describe("exact model controls", () => {
  it("preserves the full unsigned 64-bit range and canonicalises digit text", () => {
    expect(decimalSeed("00042")).toBe("42");
    expect(decimalSeed("0")).toBe("0");
    expect(decimalSeed("18446744073709551615")).toBe("18446744073709551615");
    const preferences = defaultPreferences(); preferences.simulation.seed = "18446744073709551615";
    expect(encodeSimulation(preferences.simulation)).toContain('"seed":18446744073709551615');
    expect(encodePreferences(preferences)).toContain('"seed":18446744073709551615');
    expect(encodePreferences(preferences)).not.toContain("18446744073709552000");
    expect(JSON.parse(encodePreferences(defaultPreferences())).simulation.seed).toBe(0);
  });

  it.each([null, undefined, 42, "", "-1", "1.0", "1e3", " 1", "1}", "18446744073709551616", "000000000000000000000"])("refuses inadmissible exact seed %s", (seed) => {
    expect(() => decimalSeed(seed)).toThrow();
  });

  it.each([null, undefined, true, "1", NaN, Infinity, -Infinity, -1, 3])("refuses non-real or out-of-range controls %s", (value) => {
    expect(() => finiteNumber(value, 0, 2)).toThrow();
  });

  it("admits boundary values without coercion or sharing mutable defaults", () => {
    expect(finiteNumber(0, 0, 2)).toBe(0); expect(finiteNumber(2, 0, 2)).toBe(2);
    const first = defaultPreferences(); first.simulation.amplitude = 0;
    expect(defaultPreferences().simulation.amplitude).toBe(0.5);
    expect(validateSimulation(first.simulation).amplitude).toBe(0);
    first.simulation.duration_s = 10;
    expect(validateSimulation(first.simulation).duration_s).toBe(10);
    first.simulation.seed = "00042";
    expect(validatePreferences(first).simulation.seed).toBe("42");
  });

  it.each([
    { duration_s: 0.09 }, { amplitude: 1.01 }, { noise_std: 0.51 },
    { tau_mem: 4.9 }, { entrainment_freq_hz: 100.1 }, { dt_ms: 0 },
    { tau_mem: 5, dt_ms: 6 }, { duration_s: 10, dt_ms: 0.01 },
  ])("refuses unsimulatable controls before encoding %j", (changes) => {
    const controls: SimulationControls = { ...defaultPreferences().simulation, ...changes };
    expect(() => validateSimulation(controls)).toThrow();
    expect(() => encodeSimulation(controls)).toThrow();
  });

  it.each([{ min_freq: 50, max_freq: 1 }, { steps: 5.5 }, { steps: 4 }, { steps: 51 }])("refuses a malformed grid %j", (changes) => {
    expect(() => validatePreferences({ ...defaultPreferences(), ...changes })).toThrow();
  });

  it("admits equal endpoints, the full sample bound and explicit versions only", () => {
    const preferences = { ...defaultPreferences(), min_freq: 1, max_freq: 1, steps: 50 };
    expect(validatePreferences(preferences).steps).toBe(50);
    expect(() => validatePreferences({ ...preferences, schema_version: "obsolete" } as unknown as ModelPreferences)).toThrow();
    expect(() => modelExport({})).toThrow("No model result");
  });
});
