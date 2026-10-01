// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Editorial listening contracts

/** Retained scheduling values; their presence does not establish a measurement. */
export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };

/** One server-declared editorial aim, without a predicted benefit. */
export interface Goal {
  /** Stable source goal key. */
  id: string;
  /** Source-supplied goal name; known UI labels can be translated separately. */
  name: string;
  /** Editorial description, without predicted clinical benefit. */
  description: string;
}

/** Declared catalogue controls, distinct from actual playback observations. */
export interface Protocol {
  /** Stable catalogue selection key. */
  protocol_name: string;
  /** Legacy source preset identifier; it does not identify this raw tone interpretation. */
  internal_protocol_id: string;
  /** Owning goal key, admitted against the current source catalogue. */
  goal: string;
  /** Declared difference or pulse frequency in Hz, from 0.1 to 100. */
  frequency_hz: number;
  /** Declared recommendation duration in whole minutes, from 1 to 60. */
  duration_minutes: number;
  /** Supplied editorial time tags, retained as source text. */
  best_times: string[];
  /** Supplied target labels; their names establish no observed state. */
  target_states: string[];
  /** Supplied protocol description, separate from playback qualification. */
  description: string;
}

/** An owner's persisted editorial preferences. Scalar settings have no clinical units. */
export interface Preferences {
  /** Ordered preferred goal keys. Explicit changes are normalised by the server. */
  preferred_goals: string[];
  /** Retained scheduling JSON, merged on save without silently deleting unknown fields. */
  circadian_preferences: Record<string, JsonValue>;
  /** Finite generic scalar settings, with no clinical unit or effect on player volume. */
  sensitivity_profile: Record<string, number>;
}

/** A ranked catalogue suggestion. Rank is not a probability of clinical benefit. */
export interface Suggestion {
  /** Exact current catalogue controls underlying this suggestion. */
  protocol: Protocol;
  /** Editorial rank from 0 to 1; it is not a benefit probability. */
  rank: number;
  /** Source-supplied editorial reasons, displayed without an invented translation. */
  reasons: string[];
  /** Editorial state label, not a diagnosis or measured readiness. */
  context: string;
  /** Exact names of context fields provided by this caller. */
  supplied: string[];
}

/** Explicitly reported context; absent inputs remain absent. */
export type ContextKey = "hrv_rmssd" | "hrv_sdnn" | "heart_rate" | "stress_level" | "recovery_score" | "sleep_quality" | "body_battery";

/** A selected goal and optional finite self-supplied context. */
export interface Selection {
  /** Explicit goal key; null uses the source's editorial scheduling rules. */
  requested_goal: string | null;
  /** Only explicitly supplied context values; absence and zero remain distinct. */
  biometrics: Partial<Record<ContextKey, number>>;
  /** Requested whole-number suggestion count, from 1 to 10. */
  num_recommendations: number;
}

/** Source-separated aggregates. Null is absence; zero is a supplied value. */
export interface Summary {
  /** Exact nonnegative observation count for this one source. */
  samples: number;
  /** Source mean; null means no samples. Legacy unknown means have no normalised range. */
  mean: number | null;
}

/** Caller-owned metadata counts and three independent score series. */
export interface Stats {
  /** Persisted reported metadata count, without an inferred physiological result. */
  total_sessions: number;
  /** Caller-reported completion fraction from 0 to 1. */
  completion_rate: number;
  /** Last source recording timestamp, or null when no report exists. */
  last_session: string | null;
  /** Owner's retained ordered preferred goals. */
  preferred_goals: string[];
  /** Report counts by supplied goal key. */
  goal_distribution: Record<string, number>;
  /** Report counts by supplied protocol key. */
  protocol_distribution: Record<string, number>;
  /** Independent score-source aggregates; these series must never be combined. */
  score_summaries: {
    /** Explicit subjective user ratings. */
    user_rating: Summary;
    /** Supplied session EVS values, without independent device qualification. */
    session_evs: Summary;
    /** Retained historical scores with unknown provenance. */
    legacy_unknown: Summary;
  };
  /** Retained unverified historical outcome count. */
  legacy_unverified_outcomes: number;
}

/** A deliberate user report, never an automatically inferred physiological outcome. */
export interface SessionReport {
  /** Selected catalogue identity and declared frequency. */
  protocol: Protocol;
  /** Explicit caller-reported duration in whole minutes, from 1 to 60. */
  duration_minutes: number;
  /** Explicit caller-reported completion; playback does not set it automatically. */
  completed: boolean;
}

/** Known scheduling buckets are evaluated on the server's UTC clock. */
export const SCHEDULE_KEYS = ["early_morning_goal", "morning_goal", "afternoon_goal", "evening_goal", "night_goal", "late_night_goal"] as const;

/** One optional caller-input field and its UI admission range. */
export interface ContextField {
  /** Stable context property sent to the actual recommendation API. */
  key: ContextKey;
  /** Explicit displayed input unit. */
  unit: string;
  /** Finite UI upper bound; every supplied value also has a zero lower bound. */
  max: number;
}

/** Numeric input definitions with explicit caller-supplied units. */
export const CONTEXT_FIELDS: readonly ContextField[] = [
  { key: "hrv_rmssd", unit: "ms", max: 10000 }, { key: "hrv_sdnn", unit: "ms", max: 10000 },
  { key: "heart_rate", unit: "BPM", max: 500 }, { key: "stress_level", unit: "0–100", max: 100 },
  { key: "recovery_score", unit: "0–100", max: 100 }, { key: "sleep_quality", unit: "0–100", max: 100 },
  { key: "body_battery", unit: "0–100", max: 100 },
];
