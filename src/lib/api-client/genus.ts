// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Backend client: the GENUS 40 Hz protocol and its cognitive tasks

/**
 * Types and client methods for `/api/v1/genus`: the static 40 Hz GENUS protocol descriptor,
 * the cognitive battery's test types, and scoring a browser-run task, which the server keeps
 * only while the caller allows the `PUR-COGNITIVE` purpose.
 *
 * @module
 */
import { request } from "./transport";

/** The 40 Hz GENUS gamma-entrainment protocol specification. */
export interface GenusProtocol {
  /** Protocol identifier, `genus_40hz`. */
  id: string;
  /** Display name. */
  name: string;
  /** Stimulation frequency in hertz. */
  frequency_hz: number;
  /** Nominal session length in minutes. */
  duration_min: number;
  /** How the stimulus is delivered, for example `audio_visual`. */
  modality: string;
  /** What the protocol does and the research it draws on. */
  description: string;
  /** Conditions under which the protocol must not be used. */
  contraindications: string[];
  /** Citations of the research the protocol is based on. */
  research_refs: string[];
}

/** Cognitive tasks the GENUS runner scores in the browser. */
export type GenusTask = "n-back" | "stroop" | "trail-making";

/** One scored GENUS task, kept by the server only under ``PUR-COGNITIVE``. */
export interface GenusResult {
  /** Identifier of the kept result. */
  result_id: string;
  /** The task that was scored, in the server's naming. */
  test_type: string;
  /** Score in the task's own units. */
  raw_score: number;
  /** Score on the battery's common scale, to one decimal. */
  normalized_score: number;
  /** The first result of the same test; ``null`` on the first one. */
  baseline_score: number | null;
  /** Change from the baseline in percent; ``null`` without a usable baseline. */
  change_pct: number | null;
  /** The server's plain-language note on the result. */
  interpretation: string;
}

/** The cognitive battery's test types. */
export interface GenusTestList {
  /**
   * Test type identifiers: `face_name`, `digit_span_forward`, `digit_span_backward`,
   * `trail_making_a`, `trail_making_b`, `verbal_fluency`, `stroop`, `n_back`, `clock_drawing`,
   * `adas_cog` and `cdr_sb`.
   */
  tests: string[];
}

/** Client methods for the GENUS routes, merged into the shared `api` object. */
export const genusApi = {
  /** The 40 Hz GENUS gamma protocol specification. */
  genusProtocol: () =>
    request<GenusProtocol>("/api/v1/genus/protocol", {}, true),

  /** The cognitive test battery used to measure gamma-protocol effects. */
  genusTests: () =>
    request<GenusTestList>("/api/v1/genus/tests", {}, true),

  /** Score one browser-run cognitive task; the server keeps it only under ``PUR-COGNITIVE``. */
  genusScore: (task: GenusTask, body: Record<string, number | string>) =>
    request<GenusResult>(
      `/api/v1/genus/score/${task}`,
      { method: "POST", body: JSON.stringify(body) },
      true,
    ),
};
