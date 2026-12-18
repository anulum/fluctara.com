// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Backend client: therapy exercises, questionnaires, crisis support and mood

/**
 * Types and client methods for `/api/v1/therapy`: the guided exercise library and its
 * categories, the standardised questionnaires, verified crisis contacts, and the mood
 * journal. The mood routes refuse with HTTP 403 `privacy_choice_required` until the caller
 * has allowed the `PUR-BIOMETRIC` purpose.
 *
 * @module
 */
import { request } from "./transport";

/** A guided exercise drawn from a therapeutic approach (CBT, DBT, ACT and others). */
export interface TherapyExercise {
  /** Stable exercise identifier, for example `cbt_thought_record`. */
  id: string;
  /** Display name. */
  name: string;
  /** One-sentence purpose of the exercise. */
  description: string;
  /** Approach it comes from: `cbt`, `act`, `dbt`, `mi`, `mbct` or `solution_focused`. */
  framework: string;
  /**
   * Kind of exercise: `acceptance`, `behavioral`, `cognitive`, `distress_tolerance`,
   * `goal_setting`, `mindfulness` or `motivation`.
   */
  category: string;
  /** The steps, in order. */
  steps: string[];
  /** Typical length in minutes. */
  duration_minutes: number;
}

/** The exercise library. */
export interface TherapyExerciseList {
  /** Every exercise. */
  exercises: TherapyExercise[];
}

/** The exercise categories. */
export interface TherapyCategoryList {
  /** Category names, sorted. */
  categories: string[];
}

/** A standardised self-report questionnaire (e.g. PHQ-9, GAD-7). */
export interface AssessmentMeasure {
  /** Questionnaire identifier used by the scoring routes. */
  id: string;
  /** Short name, for example `PHQ-9`. */
  name: string;
  /** Full title of the questionnaire. */
  full_name: string;
  /** What the questionnaire measures, e.g. "depression". */
  construct: string;
  /** Lowest possible total score. */
  min: number;
  /** Highest possible total score. */
  max: number;
  /** Whether a higher total means more severe or better. */
  direction: "more_severe" | "better";
  /** Whether Fluctara may present and score it. */
  available: boolean;
  /** Why it is not offered (a licence or permission Fluctara does not hold), or `null`. */
  unavailable_reason: string | null;
}

/** The questionnaire catalogue. */
export interface AssessmentMeasureList {
  /** Every questionnaire with its range, direction and availability. */
  measures: AssessmentMeasure[];
}

/** A crisis helpline or emergency number, checked at its source. */
export interface CrisisContact {
  /** ISO 3166-1 alpha-2 region, or `EU` for the European emergency number. */
  region: string;
  /** Service name. */
  name: string;
  /** Number or other way to reach the service. */
  contact: string;
  /** Availability as the service states it. */
  hours: string;
  /** Price as the service states it. */
  cost: string;
  /** Page the details were checked at. */
  source: string;
}

/** The international directory of helplines. */
export interface HelplineDirectory {
  /** Directory name. */
  name: string;
  /** Directory address. */
  url: string;
  /** What the directory offers. */
  description: string;
  /** Page that recommends the directory. */
  source: string;
}

/** Crisis helplines, emergency numbers and the international helpline directory. */
export interface CrisisSupport {
  /** The region the contacts were selected for, or `null` for every listed region. */
  region: string | null;
  /** Helplines to talk to someone. */
  helplines: CrisisContact[];
  /** Emergency numbers. */
  emergency: CrisisContact[];
  /** Directory of helplines in other countries. */
  directory: HelplineDirectory;
  /** Date the contacts were last checked. */
  verified_on: string;
  /** What to do in immediate danger. */
  note: string;
}

/** A single mood-journal entry. */
export interface MoodEntry {
  /** Entry identifier. */
  id: string;
  /** Mood, 1 (lowest) to 10; the server clamps values into the range. */
  score: number;
  /** Energy, 1 to 10. */
  energy: number;
  /** Anxiety, 1 to 10. */
  anxiety: number;
  /** Hours slept, 0 to 24. */
  sleep_hours: number;
  /** When the entry was recorded, as an ISO 8601 UTC timestamp. */
  timestamp: string;
}

/** The caller's latest mood entries. */
export interface MoodEntryList {
  /** Up to the requested number of entries, oldest first. */
  entries: MoodEntry[];
}

/** A mood summary for a period without entries: the server sends no averages. */
export interface MoodSummaryEmpty {
  /** Length of the period in days, as requested. */
  period_days: number;
  /** No entries fell inside the period. */
  entries: 0;
}

/** A mood summary with the averages of the period's entries. */
export interface MoodSummaryAverages {
  /** Length of the period in days, as requested. */
  period_days: number;
  /** Number of entries inside the period, at least 1. */
  entries: number;
  /** Mean mood score, 1–10, to 2 decimals. */
  avg_score: number;
  /** Mean energy, 1–10, to 2 decimals. */
  avg_energy: number;
  /** Mean anxiety, 1–10, to 2 decimals. */
  avg_anxiety: number;
  /** Mean hours of sleep, to 2 decimals. */
  avg_sleep_hours: number;
}

/** A rolling summary of recent mood entries; test `"avg_score" in summary` before reading averages. */
export type MoodSummary = MoodSummaryEmpty | MoodSummaryAverages;

/** What a new mood entry records. */
export interface MoodEntryBody {
  /** Mood, 1 to 10. */
  score: number;
  /** Energy, 1 to 10. */
  energy: number;
  /** Anxiety, 1 to 10. */
  anxiety: number;
  /** Hours slept, 0 to 24. */
  sleep_hours: number;
}

/** Client methods for the therapy routes, merged into the shared `api` object. */
export const therapyApi = {
  /** The catalogue of guided therapeutic exercises. */
  therapyExercises: () =>
    request<TherapyExerciseList>("/api/v1/therapy/exercises", {}, true),

  /** The exercise category list. */
  therapyCategories: () =>
    request<TherapyCategoryList>("/api/v1/therapy/exercises/categories", {}, true),

  /** The standardised questionnaires with their availability. */
  therapyAssessments: () =>
    request<AssessmentMeasureList>("/api/v1/therapy/assessments", {}, true),

  /** Verified crisis helplines, emergency numbers and the helpline directory. */
  therapyCrisisResources: () =>
    request<CrisisSupport>("/api/v1/therapy/crisis-resources", {}, true),

  /** Record a mood-journal entry for the authenticated user. */
  logMood: (body: MoodEntryBody) =>
    request<MoodEntry>(
      "/api/v1/therapy/mood/entry",
      { method: "POST", body: JSON.stringify(body) },
      true,
    ),

  /** The caller's latest `limit` mood entries, oldest first. */
  moodEntries: (limit = 30) =>
    request<MoodEntryList>(
      `/api/v1/therapy/mood/entries?limit=${limit}`,
      {},
      true,
    ),

  /** A rolling summary of the caller's mood over the last `days` days. */
  moodSummary: (days = 7) =>
    request<MoodSummary>(`/api/v1/therapy/mood/summary?days=${days}`, {}, true),
};
