// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Finite cymatics wire admission
import { IMAGE_VERSION, PALETTES, WORKSPACE_VERSION, type ImageControls, type Preferences, type Study } from "./contracts";

/** Refuse non-record payloads before accessing unknown fields. */
export function record(value: unknown): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) throw new Error("Invalid cymatics object");
  return value as Record<string, unknown>;
}
/** Require an exact field set; unknown fields and missing defaults are not silently discarded. */
export function fields(row: Record<string, unknown>, names: string[]): void {
  if (Object.keys(row).length !== names.length || names.some((name) => !Object.hasOwn(row, name))) throw new Error("Invalid cymatics fields");
}
/** Require a finite bounded number, optionally an exact integer. */
export function number(value: unknown, min: number, max: number, integer = false): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value < min || value > max || (integer && !Number.isInteger(value))) throw new Error("Invalid cymatics number");
  return value;
}
/** Admit one finite numerical list with actual allocation limits. */
export function numbers(value: unknown, min: number, max: number, countMin: number, countMax: number): number[] {
  if (!Array.isArray(value) || value.length < countMin || value.length > countMax) throw new Error("Invalid cymatics list");
  return value.map((item: unknown) => number(item, min, max));
}
/** Require a declared tone strictly below the selected Nyquist frequency. */
export function tones(value: unknown, sampleRate: number): number[] {
  const admitted = numbers(value, 0, 20000, 1, 32);
  if (admitted.some((frequency) => frequency >= sampleRate / 2)) throw new Error("Tone reaches Nyquist frequency");
  return admitted;
}
/** Validate a declared study without changing its discriminant. */
export function study<K extends Study["kind"]>(value: Study & {
  /** Original study discriminant retained after admission of all shape-specific fields. */
  kind: K;
}): Extract<Study, {
  /** Selected source study kind, without conversion to a different shape. */
  kind: K;
}>;
/** Admit unknown wire data using all six complete shapes and the server's finite bounds. */
export function study(value: unknown): Study;
/** Validate each shape and return its original kind with independently admitted fields. */
export function study(value: unknown): Study {
  const row = record(value);
  const resolution = () => number(row.resolution, 8, 256, true);
  const frequency = () => number(row.frequency, 0, 20000);
  const phase = () => number(row.phase, -1e6, 1e6);
  switch (row.kind) {
    case "chladni":
      fields(row, ["kind", "resolution", "m", "n", "frequency"]);
      return { kind: row.kind, resolution: resolution(), m: number(row.m, 1, 20, true), n: number(row.n, 1, 20, true), frequency: frequency() };
    case "faraday":
      fields(row, ["kind", "resolution", "frequency", "amplitude", "viscosity"]);
      return { kind: row.kind, resolution: resolution(), frequency: frequency(), amplitude: number(row.amplitude, 0, 1), viscosity: number(row.viscosity, 0, 100) };
    case "lissajous":
      fields(row, ["kind", "freq_x", "freq_y", "phase", "n_points"]);
      return { kind: row.kind, freq_x: number(row.freq_x, Number.MIN_VALUE, 20000), freq_y: number(row.freq_y, Number.MIN_VALUE, 20000), phase: phase(), n_points: number(row.n_points, 2, 4096, true) };
    case "oscilloscope": {
      fields(row, ["kind", "frequencies", "amplitudes", "duration_ms", "sample_rate"]);
      const sample_rate = number(row.sample_rate, 2, 192000, true);
      const frequencies = tones(row.frequencies, sample_rate);
      const amplitudes = row.amplitudes === null ? null : numbers(row.amplitudes, -1, 1, 1, 32);
      const duration_ms = number(row.duration_ms, Number.MIN_VALUE, 1000);
      if ((amplitudes !== null && amplitudes.length !== frequencies.length) || Math.floor(sample_rate * duration_ms / 1000) < 2) throw new Error("Invalid tone sampling");
      return { kind: row.kind, frequencies, amplitudes, duration_ms, sample_rate };
    }
    case "spectrum": {
      fields(row, ["kind", "signal", "frequencies", "sample_rate"]);
      const sample_rate = number(row.sample_rate, 2, 192000, true);
      if ((row.signal === null) === (row.frequencies === null)) throw new Error("Supply exactly one spectrum source");
      return { kind: row.kind, sample_rate, signal: row.signal === null ? null : numbers(row.signal, -32, 32, 2, 192000), frequencies: row.frequencies === null ? null : tones(row.frequencies, sample_rate) };
    }
    case "scpn":
      fields(row, ["kind", "resolution", "layer", "phase"]);
      return { kind: row.kind, resolution: resolution(), layer: number(row.layer, 1, 16, true), phase: phase() };
    default: throw new Error("Unsupported cymatics study");
  }
}
/** Return independent admitted controls for import, outgoing requests and returned snapshots. */
export function controls(value: unknown): ImageControls {
  const row = record(value);
  fields(row, ["schema_version", "study", "width", "height", "colour_scheme"]);
  if (row.schema_version !== IMAGE_VERSION) throw new Error("Unsupported cymatics image version");
  const colour_scheme = PALETTES.find((palette) => palette === row.colour_scheme);
  if (!colour_scheme) throw new Error("Unsupported cymatics palette");
  return { schema_version: IMAGE_VERSION, study: study(row.study), width: number(row.width, 8, 1024, true), height: number(row.height, 8, 1024, true), colour_scheme };
}
/** Admit a saved workspace without introducing file or live-motion consent fields. */
export function preferences(value: unknown): Preferences {
  const row = record(value);
  fields(row, ["schema_version", "image"]);
  if (row.schema_version !== WORKSPACE_VERSION) throw new Error("Unsupported cymatics workspace version");
  return { schema_version: WORKSPACE_VERSION, image: controls(row.image) };
}
/** Compare canonical admitted controls without depending on JSON input key order. */
export function sameControls(left: ImageControls, right: ImageControls): boolean {
  return JSON.stringify(controls(left)) === JSON.stringify(controls(right));
}
