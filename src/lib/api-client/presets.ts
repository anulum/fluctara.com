// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Backend client: saved sound presets

/**
 * Types and client methods for `/api/v1/presets`: the built-in sound presets with the
 * caller's own saved ones, saving a preset, and deleting one of the caller's presets.
 *
 * @module
 */
import { request } from "./transport";

/** A saved single-tone sound preset as returned by the backend. */
export interface Preset {
  /** Preset identifier. */
  preset_id: string;
  /** Display name. */
  name: string;
  /** Short description. */
  description: string;
  /**
   * `relaxation`, `sleep`, `focus`, `meditation`, `clinical`, `experimental` or `custom`.
   */
  category: string;
  /** Beat frequency in hertz. */
  beat_frequency: number;
  /** Carrier frequency in hertz. */
  carrier_frequency: number;
  /** Session length in minutes. */
  duration_min: number;
  /** Modulation depth, 0–1. */
  modulation_depth: number;
  /** Free-form labels. */
  tags: string[];
  /** `system` for a built-in preset; otherwise who saved it. */
  created_by: string;
}

/** The fields needed to save a new sound preset. */
export interface CreatePresetBody {
  /** Display name. */
  name: string;
  /** Beat frequency in hertz, above 0. */
  beat_frequency: number;
  /** Carrier frequency in hertz, above 0. */
  carrier_frequency: number;
  /** Session length in minutes, above 0. */
  duration_min: number;
  /** Category; `custom` when omitted. */
  category?: string;
  /** Short description; empty when omitted. */
  description?: string;
  /** Modulation depth, 0–1; 0.8 when omitted. */
  modulation_depth?: number;
  /** Free-form labels. */
  tags?: string[];
}

/** The built-in and saved presets. */
export interface PresetList {
  /** The built-in presets, then the caller's own saved presets. */
  presets: Preset[];
}

/** The outcome of deleting a preset. */
export interface PresetDeletion {
  /** `deleted`; a built-in, unknown or foreign preset answers 404 instead. */
  status: string;
}

/** Client methods for the preset routes, merged into the shared `api` object. */
export const presetsApi = {
  /** The built-in presets followed by the caller's own saved presets. */
  listPresets: () =>
    request<PresetList>("/api/v1/presets/", {}, true),

  /** Persist a new sound preset for the authenticated user. */
  createPreset: (body: CreatePresetBody) =>
    request<Preset>(
      "/api/v1/presets/",
      { method: "POST", body: JSON.stringify(body) },
      true,
    ),

  /** Delete one of the caller's saved sound presets. */
  deletePreset: (presetId: string) =>
    request<PresetDeletion>(
      `/api/v1/presets/${encodeURIComponent(presetId)}`,
      { method: "DELETE" },
      true,
    ),
};
