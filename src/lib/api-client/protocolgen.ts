// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Backend client: generated multi-stage protocol blueprints

/**
 * Types and client methods for `/api/v1/protocolgen`: the goal catalogue with the number of
 * stages in each built-in profile, and generating a stored, ready blueprint whose stages span
 * the requested duration.
 *
 * @module
 */
import { request } from "./transport";

/** A protocol-generator goal with its stage count. */
export interface ProtocolGoal {
  /**
   * Goal identifier: `relaxation`, `focus`, `sleep`, `pain_relief`, `meditation`,
   * `creativity`, `recovery` or `custom`.
   */
  goal: string;
  /** Number of stages in the goal's built-in profile; 0 when it has none. */
  stages: number;
}

/** The goal catalogue. */
export interface ProtocolGoalList {
  /** Every goal with its stage count. */
  goals: ProtocolGoal[];
}

/** One stage of a generated protocol blueprint. */
export interface BlueprintStage {
  /** Stage type: `warmup`, `entrainment`, `deepening`, `plateau` or `cooldown`. */
  stage: string;
  /** Stage length in whole seconds. */
  duration_seconds: number;
  /** Entrainment target frequency in hertz. */
  target_hz: number;
  /** Stimulus intensity, 0–1. */
  intensity: number;
  /** Audio carrier frequency in hertz; 200 unless the profile sets another. */
  carrier_hz: number;
  /** Modulation method; `binaural` unless the profile sets another. */
  modulation: string;
}

/** A generated multi-stage protocol blueprint. */
export interface Blueprint {
  /** Blueprint identifier. */
  blueprint_id: string;
  /** The goal it was generated for; an unknown goal uses the relaxation profile. */
  goal: string;
  /** Lifecycle state; a freshly generated blueprint is `ready`. */
  status: string;
  /** The stages in order; their lengths add up to the requested duration. */
  stages: BlueprintStage[];
}

/** Client methods for the protocol generator routes, merged into the shared `api` object. */
export const protocolgenApi = {
  /** The protocol-generator goal catalogue. */
  protocolGoals: () =>
    request<ProtocolGoalList>("/api/v1/protocolgen/goals", {}, true),

  /** Generate a multi-stage protocol blueprint for a goal and duration. */
  generateBlueprint: (goal: string, durationSeconds: number) =>
    request<Blueprint>(
      "/api/v1/protocolgen/blueprints",
      { method: "POST", body: JSON.stringify({ goal, duration_seconds: durationSeconds }) },
      true,
    ),
};
