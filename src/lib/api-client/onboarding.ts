// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Backend client: first-run onboarding

/**
 * Types and client methods for `/api/v1/onboarding`: the goal, experience-level and
 * contraindication catalogues, and processing the caller's onboarding choices, which stores
 * the safety flags on the profile and returns a recommended preset with any cautions.
 *
 * @module
 */
import { request } from "./transport";

/** What the first-run onboarding flow submits (the acting user comes from the token). */
export interface OnboardingSubmit {
  /**
   * Goal identifiers: `sleep`, `focus`, `relaxation`, `meditation`, `performance` or
   * `exploration`; unknown identifiers are ignored.
   */
  goals: string[];
  /** `beginner`, `intermediate` or `advanced`. */
  experience: string;
  /**
   * Contraindication keys: `epilepsy`, `heart_condition`, `pacemaker`, `pregnant` or
   * `psychiatric_medication`.
   */
  contraindications: string[];
  /** Whether listening is through headphones. */
  uses_headphones: boolean;
  /** Whether the terms were accepted; onboarding does not complete without it. */
  accepts_terms: boolean;
  /** Age in years, 0–150, or `null`. */
  age?: number | null;
}

/** The onboarding profile as the server stored it. */
export interface OnboardingProfile {
  /** The caller's account identifier. */
  user_id: string;
  /** The recognised goal identifiers. */
  goals: string[];
  /** The experience level. */
  experience: string;
  /** The declared contraindication keys. */
  contraindications: string[];
  /** Whether listening is through headphones. */
  uses_headphones: boolean;
  /** Whether the terms were accepted. */
  accepts_terms: boolean;
  /** Age in years, or `null`. */
  age: number | null;
}

/** The personalised result the backend returns from onboarding. */
export interface OnboardingResult {
  /** Whether onboarding completed; `false` when the terms were not accepted. */
  completed: boolean;
  /**
   * Built-in preset recommended from the first goal (relaxation without a goal); empty when
   * the terms were not accepted or a pacemaker was declared. Epilepsy replaces the 40 Hz
   * gamma preset with deep relaxation.
   */
  recommended_preset: string;
  /** Cautions raised by the declared contraindications, each once. */
  warnings: string[];
  /** The stored profile. */
  profile: OnboardingProfile;
}

/** The supported goals. */
export interface OnboardingGoalMap {
  /** Goal identifier → the built-in preset it recommends. */
  goals: Record<string, string>;
}

/** The accepted experience levels. */
export interface OnboardingLevelList {
  /** `beginner`, `intermediate` and `advanced`. */
  levels: string[];
}

/** The contraindications a user may declare. */
export interface OnboardingContraindicationList {
  /** The recognised contraindication keys. */
  contraindications: string[];
}

/** Client methods for the onboarding routes, merged into the shared `api` object. */
export const onboardingApi = {
  /** The goal catalogue (goal id → recommended built-in preset id). */
  onboardingGoals: () =>
    request<OnboardingGoalMap>(
      "/api/v1/onboarding/goals",
      {},
      true,
    ),

  /** The accepted experience levels. */
  onboardingExperienceLevels: () =>
    request<OnboardingLevelList>(
      "/api/v1/onboarding/experience-levels",
      {},
      true,
    ),

  /** The contraindications a user may flag (each gates or swaps protocols). */
  onboardingContraindications: () =>
    request<OnboardingContraindicationList>(
      "/api/v1/onboarding/contraindications",
      {},
      true,
    ),

  /** Run the onboarding workflow for the authenticated user and persist it. */
  submitOnboarding: (body: OnboardingSubmit) =>
    request<OnboardingResult>(
      "/api/v1/onboarding/process",
      { method: "POST", body: JSON.stringify(body) },
      true,
    ),
};
