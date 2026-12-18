// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Backend client: context readiness evaluation

/**
 * Types and client method for the context readiness evaluation: one revision of the
 * transient context evaluated into a transparent state (blocked, insufficient, caution or
 * available) with its reasons. It states availability before a session and never a health
 * score.
 *
 * @module
 */
import type { ContextObservation } from "./privacy";
import { request } from "./transport";

/** Transparent live context decision without an opaque health score. */
export interface ReadinessInputs {
  /** Context identifier. */
  context_id: string;
  /** Context revision evaluated. */
  revision: number;
  /** `blocked` by a safety input, `insufficient`, `caution` or `available`. */
  state: "blocked" | "insufficient" | "caution" | "available";
  /** Why the state was reached. */
  reasons: string[];
  /** The context observations evaluated, without the sovereignty view's explanations. */
  fields: ContextObservation[];
  /** Required fields without an observation. */
  missing_field_ids: string[];
  /** Fields whose observation has expired. */
  expired_field_ids: string[];
  /** Whether a user stop dominated the decision. */
  user_stop_active: boolean;
  /** Contraindications considered. */
  contraindication_refs: string[];
  /** Always `null`: no health or efficacy score is computed. */
  score: null;
}

/** Client method for the context readiness route, merged into the shared `api` object. */
export const contextProfileApi = {
  /** Evaluate one context revision into a transparent readiness state, never a score. */
  readinessInputs: (contextRevision: number, userStopActive = false) =>
    request<ReadinessInputs>(
      "/api/v1/context-profile/readiness-inputs",
      {
        method: "POST",
        body: JSON.stringify({
          context_revision: contextRevision,
          user_stop_active: userStopActive,
          contraindication_refs: [],
        }),
      },
      true,
    ),
};
