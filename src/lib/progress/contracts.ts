// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Source-separated progress read contracts
import type { AnalyticsGoal, AnalyticsMetrics, GamificationProgress } from "../api";

/** Existing server catalogue text; evaluated=false means no award criterion exists yet. */
export interface Achievement {
  /** Stable catalogue identity; hidden entries are disclosed only after earning. */
  id: string;
  /** Source-supplied presentation, displayed as text. */
  name: string;
  /** Source-supplied requirement description, without an inferred health benefit. */
  description: string;
  /** Whether the server keeps every count required to award this entry. */
  evaluated: boolean;
}

/** A bounded report over persisted caller records, separate from reward receipts. */
export interface Summary {
  /** Account whose cookie authenticated the request. */
  user_id: string;
  /** Exact wire version supporting explicit bounds and observation sources. */
  schema_version: "progress-overview.v1";
  /** Newest analytics records considered, ordered by database creation time. */
  recorded_session_limit: 100;
  /** Total number of this caller's analytics records, including records outside the window. */
  recorded_session_count: number;
  /** Maximum newest stored goals returned; values are caller-reported. */
  goal_limit: 100;
  /** Session reports are distinct from the server-timed reward counters. */
  session_source: "reported_analytics_records";
  /** Goal values are retained reports, not automatic listening measurements. */
  goal_source: "reported_goal_progress";
  /** Existing independently server-timed reward projection. */
  progress: GamificationProgress;
  /** Aggregates over the bounded reported session window; duration is minutes. */
  metrics: AnalyticsMetrics;
  /** At most100 stored goals with explicit reported progress and units. */
  goals: AnalyticsGoal[];
}

/** Independent current level read; zero XP remaining at the maximum level. */
export interface Level {
  /** Authenticated account. */
  user_id: string;
  /** Current level,1 through20. */
  level: number;
  /** Retained cumulative XP, not a physiological measurement. */
  xp: number;
  /** XP still needed for the next level; zero at the maximum. */
  xp_to_next_level: number;
  /** Current run of active UTC days ending today or yesterday. */
  streak_days: number;
  /** Longest server-recorded UTC streak. */
  streak_best: number;
}

/** Complete three-operation read. Separate requests need not be one SQL snapshot. */
export interface Overview {
  /** Rewards, reported metrics and goals from the summary operation. */
  summary: Summary;
  /** Level from its independently authenticated operation. */
  level: Level;
  /** Known earned catalogue entries, including earned hidden entries. */
  earned: Achievement[];
  /** Visible catalogue with honest evaluated/unevaluated states. */
  available: Achievement[];
}
