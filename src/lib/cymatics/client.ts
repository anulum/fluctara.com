// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Account-bound cymatics HTTP operations
import { authenticatedJson } from "../api";
import { sessionEpoch } from "../session-transition";
import { controls, fields, number, numbers, preferences, record, sameControls, study } from "./admission";
import { catalogue } from "./catalogue";
import { MODEL_VERSION, WORKSPACE_VERSION, type ImageControls, type ImageOutput, type Preferences, type Study } from "./contracts";
import { imageOutput } from "./png";

async function request(path: string, signal: AbortSignal, method = "GET", value?: unknown): Promise<unknown> {
  const epoch = sessionEpoch();
  signal.throwIfAborted();
  const result = await authenticatedJson<unknown>(path, { method, signal, body: value === undefined ? undefined : JSON.stringify(value) });
  signal.throwIfAborted();
  if (sessionEpoch() !== epoch) throw new Error("Session changed during the cymatics request");
  return result;
}

function workspace(value: unknown): Preferences | null {
  const row = record(value);
  fields(row, ["schema_version", "model_version", "basis", "qualified_visual_output", "preferences"]);
  if (row.schema_version !== WORKSPACE_VERSION || row.model_version !== MODEL_VERSION || row.basis !== "mathematical_study" || row.qualified_visual_output !== false) throw new Error("Unsupported saved cymatics result");
  return row.preferences === null ? null : preferences(row.preferences);
}

/** Require actual supplied-signal spectral bins and a truthful null peak for silence. */
export function spectrumPeak(value: unknown, supplied: Extract<Study, { kind: "spectrum" }>): number | null {
  const row = record(value);
  fields(row, ["type", "frequency_bins", "magnitude_db", "peak_frequency", "peak_magnitude_db", "sample_rate", "source", "model_version", "implementation"]);
  if (row.type !== "spectrum" || row.source !== "supplied_signal" || row.sample_rate !== supplied.sample_rate || row.model_version !== MODEL_VERSION || row.implementation !== "python-numpy" || supplied.signal === null) throw new Error("Invalid playing-audio spectrum source");
  const bins = numbers(row.frequency_bins, 0, 20000, 1, 96001);
  const magnitudes = numbers(row.magnitude_db, -240, 0, 1, 96001);
  const count = supplied.signal.length;
  const expected = Math.min(Math.floor(count / 2), Math.floor(20000 * count / supplied.sample_rate)) + 1;
  if (bins.length !== expected || magnitudes.length !== expected || bins.some((value, index) => Math.abs(value - index * supplied.sample_rate / count) > 1e-8)) throw new Error("Invalid playing-audio spectral bins");
  if (row.peak_frequency === null) {
    if (row.peak_magnitude_db !== -240 || magnitudes.some((value) => value !== -240)) throw new Error("Invalid silence result");
    return null;
  }
  const peak = number(row.peak_frequency, 0, 20000);
  if (row.peak_magnitude_db !== 0 || !bins.some((bin, index) => bin === peak && magnitudes[index] === 0)) throw new Error("Invalid spectral peak");
  return peak;
}

/** Canonical authenticated operations using the shared cookie/CSRF and cancellation transport. */
export const cymaticsApi = {
  /** Load every retained frequency, palette and truthful medium state. */
  async catalogue(signal: AbortSignal) {
    return catalogue(await request("/api/v1/cymatics/catalogue", signal));
  },
  /** Generate the exact admitted study and validate the returned PNG custody. */
  async render(value: ImageControls, signal: AbortSignal): Promise<ImageOutput> {
    const admitted = controls(value);
    return imageOutput(await request("/api/v1/cymatics/images", signal, "POST", admitted), admitted);
  },
  /** Read token-attributed settings, preserving a genuine unsaved null result. */
  async load(signal: AbortSignal): Promise<Preferences | null> {
    return workspace(await request("/api/v1/cymatics/workspace", signal));
  },
  /** Explicitly persist admitted controls and verify the server's committed echo. */
  async save(value: ImageControls, signal: AbortSignal): Promise<Preferences> {
    const image = controls(value);
    const result = workspace(await request("/api/v1/cymatics/workspace", signal, "PUT", { schema_version: WORKSPACE_VERSION, image }));
    if (!result || !sameControls(result.image, image)) throw new Error("Saved cymatics controls do not match");
    return result;
  },
  /** Delete only the authenticated account's saved controls. */
  async remove(signal: AbortSignal): Promise<boolean> {
    const row = record(await request("/api/v1/cymatics/workspace", signal, "DELETE"));
    fields(row, ["deleted"]);
    if (typeof row.deleted !== "boolean") throw new Error("Invalid cymatics deletion result");
    return row.deleted;
  },
  /** Analyse bounded observed PCM through the existing server spectrum operation. */
  async peak(value: Extract<Study, { kind: "spectrum" }>, signal: AbortSignal): Promise<number | null> {
    const admitted = study(value);
    if (admitted.kind !== "spectrum" || admitted.signal === null) throw new Error("Playing audio requires supplied PCM");
    return spectrumPeak(await request("/api/v1/cymatics/spectrum", signal, "POST", {
      signal: admitted.signal, frequencies: null, sample_rate: admitted.sample_rate,
    }), admitted);
  },
};

/** Export frozen displayed controls with actual implementation and explicit mathematical provenance. */
export function imageExport(output: ImageOutput): string {
  return JSON.stringify({ schema_version: "fluctara.cymatics-export.v1", model_version: MODEL_VERSION,
    implementation: output.implementation, basis: "mathematical_study", qualified_visual_output: false,
    image: controls(output.controls) }, null, 2);
}

/** Import a versioned private export or workspace; never restore motion consent or a local file. */
export function importImage(text: string): ImageControls {
  if (text.length > 8 * 1024 * 1024) throw new Error("Cymatics replay file is too large");
  const row = record(JSON.parse(text) as unknown);
  if (row.schema_version === WORKSPACE_VERSION) return preferences(row).image;
  fields(row, ["schema_version", "model_version", "implementation", "basis", "qualified_visual_output", "image"]);
  if (row.schema_version !== "fluctara.cymatics-export.v1" || row.model_version !== MODEL_VERSION || row.basis !== "mathematical_study" || row.qualified_visual_output !== false || (row.implementation !== "rust" && row.implementation !== "python-reference" && row.implementation !== "python-numpy")) throw new Error("Unsupported cymatics replay file");
  return controls(row.image);
}
