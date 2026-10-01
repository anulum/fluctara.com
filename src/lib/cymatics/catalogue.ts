// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Truthful cymatics selection catalogue
import { fields, number, record } from "./admission";
import { KINDS, MODEL_VERSION, PALETTES, type Palette } from "./contracts";

/** Historical preset identifiers and exact frequency annotations carried through migration. */
export const PRESETS = {
  /** Delta frequency example in Hz, without an EEG or benefit claim. */ delta_deep: 2.5,
  /** Theta frequency example in Hz. */ theta_meditate: 6,
  /** Alpha frequency example in Hz. */ alpha_relax: 10,
  /** Beta frequency example in Hz. */ beta_focus: 18,
  /** Gamma frequency example in Hz. */ gamma_insight: 40,
  /** Solfeggio cultural selection in Hz. */ solfeggio_528: 528,
  /** Solfeggio cultural selection in Hz. */ solfeggio_396: 396,
  /** Root-chakra cultural selection in Hz. */ root_chakra: 256,
  /** Heart-chakra cultural selection in Hz. */ heart_chakra: 341.3,
  /** Third-eye cultural selection in Hz. */ third_eye: 426.7,
  /** Nominal geophysical reference in Hz, not a live reading. */ schumann: 7.83,
} as const;
/** One retained preset, with declared cultural/example/nominal provenance. */
export interface Preset {
  /** Stable historical selection identifier. */
  id: keyof typeof PRESETS;
  /** Exact retained Hz value, independent of plate-mode selection. */
  frequency_hz: number;
  /** Display palette applied when this frequency is selected. */
  colour_scheme: Palette;
  /** Historical grouping, without a measured brain-state claim. */
  category: "brainwave" | "solfeggio" | "chakra" | "special";
  /** Explicit example, tradition or nominal-reference provenance. */
  basis: "frequency_example" | "cultural_tradition" | "nominal_reference";
}
/** The validated selection catalogue; availability does not qualify a physical medium. */
export interface Catalogue {
  /** Every retained selection and its declared provenance. */
  presets: Preset[];
  /** Implemented palettes with their exact RGB interpolation stops. */
  colours: {
    /** Stable display-palette identifier. */ id: Palette;
    /** Two to five integer RGB triples, channels from 0 to 255. */ stops: number[][];
  }[];
  /** Retained medium names with truthful mathematical/gallery/unavailable states. */
  media: {
    /** Stable legacy medium identifier. */ id: "chladni" | "water" | "membrane" | "sand" | "3d";
    /** Actual availability without a physical-medium qualification. */ availability: "mathematical_study" | "gallery_only" | "unavailable";
    /** Corresponding actual image study, or null for gallery/unavailable entries. */ image_kind: "chladni" | "faraday" | null;
    /** Server-owned explanation of the medium's mathematical or availability limit. */ explanation: string;
  }[];
  /** Server-owned limit on traditional, frequency-example and nominal claims. */
  preset_note: string;
}

const CATEGORY_BY_ID: Record<keyof typeof PRESETS, Preset["category"]> = {
  delta_deep: "brainwave", theta_meditate: "brainwave", alpha_relax: "brainwave",
  beta_focus: "brainwave", gamma_insight: "brainwave",
  solfeggio_528: "solfeggio", solfeggio_396: "solfeggio",
  root_chakra: "chakra", heart_chakra: "chakra", third_eye: "chakra",
  schumann: "special",
};

function rows(value: unknown, count: number): unknown[] {
  if (!Array.isArray(value) || value.length !== count) throw new Error("Incomplete cymatics catalogue");
  return value;
}

/** Admit retained choices; refuse changed historical preset provenance or invented medium states. */
export function catalogue(value: unknown): Catalogue {
  const root = record(value);
  fields(root, ["schema_version", "model_version", "kinds", "colours", "presets", "media", "qualified_visual_output", "preset_note"]);
  if (root.schema_version !== "fluctara.cymatics-catalogue.v1" || root.model_version !== MODEL_VERSION || root.qualified_visual_output !== false || JSON.stringify(root.kinds) !== JSON.stringify(KINDS) || typeof root.preset_note !== "string" || !root.preset_note) throw new Error("Unsupported cymatics catalogue");
  const colours = rows(root.colours, PALETTES.length).map((value, index) => {
    const row = record(value);
    fields(row, ["id", "stops"]);
    const id = PALETTES[index];
    if (row.id !== id || !Array.isArray(row.stops) || row.stops.length < 2 || row.stops.length > 5) throw new Error("Invalid cymatics palette definition");
    return { id, stops: row.stops.map((rgb: unknown) => rows(rgb, 3).map((channel) => number(channel, 0, 255, true))) };
  });
  const ids = Object.keys(PRESETS);
  const presets = rows(root.presets, ids.length).map((value, index): Preset => {
    const row = record(value);
    fields(row, ["id", "frequency_hz", "colour_scheme", "category", "basis"]);
    const id = Object.keys(PRESETS).find((candidate): candidate is keyof typeof PRESETS => candidate === row.id);
    const colour_scheme = PALETTES.find((palette) => palette === row.colour_scheme);
    const category = row.category;
    const basis = row.basis;
    if (!id || id !== ids[index] || row.frequency_hz !== PRESETS[id] || !colour_scheme || (category !== "brainwave" && category !== "solfeggio" && category !== "chakra" && category !== "special") || (basis !== "frequency_example" && basis !== "cultural_tradition" && basis !== "nominal_reference")) throw new Error("Invalid cymatics preset");
    const expectedBasis = category === "brainwave" ? "frequency_example" : category === "special" ? "nominal_reference" : "cultural_tradition";
    if (category !== CATEGORY_BY_ID[id] || basis !== expectedBasis) throw new Error("Contradictory cymatics preset provenance");
    return { id, frequency_hz: PRESETS[id], colour_scheme, category, basis };
  });
  const expected = [
    ["chladni", "mathematical_study", "chladni"], ["water", "mathematical_study", "faraday"],
    ["membrane", "gallery_only", null], ["sand", "unavailable", null], ["3d", "unavailable", null],
  ] as const;
  const media = rows(root.media, expected.length).map((value, index) => {
    const row = record(value);
    fields(row, ["id", "availability", "image_kind", "explanation"]);
    const [id, availability, image_kind] = expected[index];
    if (row.id !== id || row.availability !== availability || row.image_kind !== image_kind || typeof row.explanation !== "string" || !row.explanation) throw new Error("Invalid cymatics medium availability");
    return { id, availability, image_kind, explanation: row.explanation };
  });
  return { presets, colours, media, preset_note: root.preset_note };
}
