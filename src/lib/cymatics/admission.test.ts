// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Cymatics finite replay admission tests
import { describe, expect, it } from "vitest";
import { controls, preferences, sameControls, study } from "./admission";
import { defaultControls, defaultStudy, KINDS, WORKSPACE_VERSION, type Study } from "./contracts";
import { importImage } from "./client";

describe("cymatics replay admission", () => {
  it("admits every complete study and returns independent, key-order-invariant replay controls", () => {
    for (const kind of KINDS) {
      const input = { ...defaultControls(), study: defaultStudy(kind) };
      const accepted = controls(input);
      expect(accepted).toEqual(input); expect(accepted).not.toBe(input); expect(accepted.study).not.toBe(input.study);
      expect(sameControls(input, controls({ colour_scheme: input.colour_scheme, height: input.height, width: input.width, study: input.study, schema_version: input.schema_version }))).toBe(true);
      expect(importImage(JSON.stringify({ schema_version: WORKSPACE_VERSION, image: input }))).toEqual(input);
    }
  });
  it("refuses unsupported versions, missing/extra fields, invalid discriminators and non-finite controls", () => {
    const input = defaultControls();
    for (const bad of [null, [], {}, { ...input, schema_version: "obsolete" }, { ...input, account_id: "other" }, { ...input, colour_scheme: "unknown" }, { ...input, width: 7 }, { ...input, height: 1025 }, { ...input, width: 8.5 }, { ...input, study: { ...input.study, frequency: Infinity } }, { ...input, study: { kind: "physical_liquid" } }]) expect(() => controls(bad)).toThrow();
    for (const bad of [{ schema_version: "obsolete", image: input }, { schema_version: WORKSPACE_VERSION, image: input, consent: true }]) expect(() => preferences(bad)).toThrow();
  });
  it("preserves exact sampling admission rather than silently aliasing or repairing an ambiguous source", () => {
    const oscillator = defaultStudy("oscilloscope");
    for (const bad of [
      { ...oscillator, frequencies: [] }, { ...oscillator, frequencies: [22050] },
      { ...oscillator, frequencies: [1], amplitudes: [1, 0] }, { ...oscillator, amplitudes: [1.01] },
      { ...oscillator, duration_ms: 0 }, { ...oscillator, sample_rate: 2, duration_ms: 50 },
      { ...oscillator, sample_rate: "44100" },
    ]) expect(() => study(bad)).toThrow();
    const spectrum = defaultStudy("spectrum");
    for (const bad of [
      { ...spectrum, signal: null, frequencies: null }, { ...spectrum, signal: [0, 0] },
      { ...spectrum, signal: [0], frequencies: null }, { ...spectrum, signal: [0, 33], frequencies: null },
      { ...spectrum, signal: Array(192001).fill(0), frequencies: null },
      { ...spectrum, frequencies: Array(33).fill(440) },
    ]) expect(() => study(bad)).toThrow();
    const admittedSilence: Extract<Study, { kind: "spectrum" }> = study({ kind: "spectrum", signal: [0, 0], frequencies: null, sample_rate: 2 });
    expect(admittedSilence).toEqual({ kind: "spectrum", signal: [0, 0], frequencies: null, sample_rate: 2 });
    expect(() => study({ ...defaultStudy("lissajous"), freq_x: 0 })).toThrow();
    expect(() => study({ ...defaultStudy("scpn"), layer: 17 })).toThrow();
  });
});
