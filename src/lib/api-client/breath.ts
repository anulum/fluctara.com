// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Backend client: cited paced-breathing patterns

/**
 * Types and the client method for `/api/v2/breath-pacer/patterns`: the breathing patterns,
 * each with its phase lengths and the published source of its timing.
 *
 * @module
 */
import { request } from "./transport";

/** A paced-breathing pattern with its four phase durations (seconds). */
export interface BreathPattern {
  /** Pattern identifier. */
  id: string;
  /** Display name. */
  name: string;
  /** What the pattern is. */
  description: string;
  /** Inhale length in seconds. */
  inhale: number;
  /** Hold after the inhale, in seconds. */
  hold_in: number;
  /** A second inhale that tops the lungs up before the exhale (cyclic sighing). */
  inhale2?: number;
  /** Exhale length in seconds. */
  exhale: number;
  /** Hold after the exhale, in seconds. */
  hold_out: number;
  /** Breath cycles per second. */
  frequency_hz: number;
  /** Breath cycles per minute. */
  breaths_per_min: number;
  /** Benefits the source describes. */
  benefits: string[];
  /** Situations the pattern is suggested for. */
  recommended_for: string[];
  /** The published source of the pattern's timing. */
  citation?: string;
  /** `specified` when the source gives the seconds; `self_paced` when the seconds are the app's default pace. */
  timing_source?: "specified" | "self_paced";
}

/** The breathing pattern catalogue. */
export interface BreathPatternCatalogue {
  /** Pattern identifier → pattern. */
  patterns: Record<string, BreathPattern>;
}

/** Client methods for the breath pacer route, merged into the shared `api` object. */
export const breathApi = {
  /** The paced-breathing pattern catalogue, keyed by pattern id. */
  breathPatterns: () =>
    request<BreathPatternCatalogue>(
      "/api/v2/breath-pacer/patterns",
      {},
      true,
    ),
};
