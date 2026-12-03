// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Discovery intelligence API client (dose-response, washout, reproducibility, polyvagal)

import { authenticatedJson } from "./api";
import { BiometricChoiceRequired, refusedForChoice } from "./privacy-choice";

/** One insight record emitted by GET /api/v1/discovery/insights. */
export interface DiscoveryInsightItem {
  /** Machine-readable insight category. */
  category?: string;
  /** Human-readable insight summary. */
  title?: string;
  /** Detailed description of the observed pattern. */
  description?: string;
  /** Confidence score in [0, 1], if computed. */
  confidence?: number;
}

/** Dose-response cumulative exposure state returned by GET /api/v1/discovery/dose. */
export interface DoseStateResponse {
  /** Cumulative session exposure count or duration. */
  session_count?: number;
  /** Cumulative dose index (population prior). */
  cumulative_dose?: number;
  /** Current modelled response level, or null when unmeasured. */
  current_response?: number | null;
  /** Optional habituation/diminishing-return indicator. */
  habituation_detected?: boolean;
}

/** Population-prior timing hypothesis returned by GET /api/v1/discovery/dose/prior-timing. */
export interface DosePriorTimingResponse {
  /** Population-prior suggested hours until next session, or null when insufficient data. */
  population_prior_next_session_interval_hours: number | null;
  /** Provenance basis tag. */
  basis: string;
  /** Explicit uncertainty band tag. */
  uncertainty: string;
  /** Always false until personal parameter fitting is supported. */
  personal_parameter_fit_available: boolean;
  /** Explicit claim boundary sentence from backend. */
  claim_boundary: string;
}

/** Washout remaining effect returned by GET /api/v1/discovery/washout/remaining. */
export interface WashoutRemainingResponse {
  /** Remaining modelled post-session effect fraction/score (0 when unmeasured). */
  effect_remaining: number;
}

/** Reproducibility & habituation rotation check from POST /api/v1/discovery/reproducibility. */
export interface ReproducibilityResponse {
  /** Consistency coefficient across recent session EVS scores. */
  coefficient: number;
  /** Qualitative reproducibility band. */
  level: string;
  /** Whether protocol rotation / washout break is suggested. */
  should_rotate: boolean;
}

/** Polyvagal autonomic state classification from POST /api/v1/discovery/polyvagal (PUR-BIOMETRIC). */
export interface PolyvagalResponse {
  /** Classified autonomic state label (e.g. ventral_vagal, sympathetic, dorsal_vagal). */
  state: string;
  /** Classification confidence in [0, 1]. */
  confidence?: number;
  /** Optional guidance note. */
  description?: string;
}

/** Aggregated non-biometric discovery overview loaded for an authenticated account. */
export interface DiscoveryOverview {
  /** Discovered patterns (empty when insufficient history). */
  insights: DiscoveryInsightItem[];
  /** Current cumulative dose-response state. */
  dose: DoseStateResponse;
  /** Population-prior next-session timing hypothesis and explicit claim boundary. */
  priorTiming: DosePriorTimingResponse;
  /** Remaining post-session washout effect estimate. */
  washout: WashoutRemainingResponse;
}

/** True when an API error indicates missing optional PUR-BIOMETRIC consent. */
export function isBiometricConsentError(err: unknown): boolean {
  return err instanceof BiometricChoiceRequired || refusedForChoice(err, "PUR-BIOMETRIC");
}

/** Load account-scoped discovery insights, dose-response state, prior timing, and washout. */
export async function loadDiscoveryOverview(signal?: AbortSignal): Promise<DiscoveryOverview> {
  const [insightsRes, dose, priorTiming, washout] = await Promise.all([
    authenticatedJson<{ insights?: DiscoveryInsightItem[] }>("/api/v1/discovery/insights", {
      signal,
    }),
    authenticatedJson<DoseStateResponse>("/api/v1/discovery/dose", { signal }),
    authenticatedJson<DosePriorTimingResponse>("/api/v1/discovery/dose/prior-timing", { signal }),
    authenticatedJson<WashoutRemainingResponse>("/api/v1/discovery/washout/remaining", { signal }),
  ]);
  return {
    insights: Array.isArray(insightsRes.insights) ? insightsRes.insights : [],
    dose,
    priorTiming,
    washout,
  };
}

/** Evaluate session EVS reproducibility and protocol-rotation / habituation advisory. */
export async function checkProtocolReproducibility(
  evsScores: readonly number[],
  signal?: AbortSignal,
): Promise<ReproducibilityResponse> {
  if (evsScores.length < 2) {
    throw new Error("At least two measured session EVS scores are required");
  }
  return authenticatedJson<ReproducibilityResponse>("/api/v1/discovery/reproducibility", {
    method: "POST",
    signal,
    body: JSON.stringify({ evs_scores: [...evsScores] }),
  });
}

/**
 * Classify polyvagal state from user-measured HRV values.
 * Requires active PUR-BIOMETRIC consent on the server; never fabricates a score without input.
 */
export async function classifyPolyvagalState(
  input: {
    rmssd_ms: number;
    hf_power: number;
    respiratory_rate: number;
    heart_rate_bpm: number;
  },
  signal?: AbortSignal,
): Promise<PolyvagalResponse> {
  return authenticatedJson<PolyvagalResponse>("/api/v1/discovery/polyvagal", {
    method: "POST",
    signal,
    body: JSON.stringify(input),
  });
}
