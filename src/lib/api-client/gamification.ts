// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Backend client: rewards, streaks, levels and the opt-in leaderboard

/**
 * Types and client methods for `/api/v1/gamification`: session awards measured from the
 * server's own receive times, progress, local-time-zone streaks with non-punitive rest
 * days, the level curve, and the opt-in leaderboard that publishes only a chosen display
 * name.
 *
 * @module
 */
import { request } from "./transport";

/** The caller's gamification standing. */
export interface GamificationProgress {
  /** The caller's account identifier. */
  user_id: string;
  /** Total experience points the server holds for the account. */
  xp: number;
  /** Level reached with that XP on the level curve, starting at 1. */
  level: number;
  /** Coins the account holds. */
  coins: number;
  /** Run of active local calendar days ending today or yesterday (rest-day bridged). */
  streak_days: number;
  /** Longest run of active days the server has recorded. */
  streak_best: number;
  /** Sessions whose server-measured time reached the completion minimum. */
  sessions_completed: number;
  /** Whole minutes of server-measured session time. */
  listening_minutes: number;
  /** Identifiers of the achievements earned. */
  achievements: string[];
  /** Identifiers of the unlocked skill-tree nodes. */
  skill_nodes_unlocked: string[];
}

/** Local IANA time zone and non-punitive weekly rest-day standing for streaks. */
export interface StreakPreferences {
  /** Effective IANA time zone for streak and reward boundaries. */
  time_zone: string;
  /** Preference source used to resolve the effective time zone. */
  time_zone_source: "rewards" | "account" | "schedule" | "default";
  /** IANA time zone stored on the account when available. */
  account_time_zone?: string | null;
  /** Current calendar day in the effective time zone. */
  current_local_day: string;
  /** Recorded rest-day dates in the effective time zone. */
  rest_days: string[];
  /** Weekly rest-day allowance already used. */
  rest_days_used_this_week: number;
  /** Maximum rest days admitted per week. */
  rest_days_per_week_limit: number;
  /** Length of the current protected streak. */
  streak_days: number;
  /** Longest recorded streak. */
  streak_best: number;
}

/** Result of recording a non-punitive rest/grace day without adding XP or active days. */
export interface RestDayOutcome {
  /** Local calendar day recorded by the request. */
  rest_day: string;
  /** Streak state after applying the rest day. */
  streak: StreakPreferences;
  /** Current rewards progress returned with the update. */
  progress: GamificationProgress;
}

/** What one session award added, measured from the server receive times on its receipt. */
export interface SessionAward {
  /** Session seconds no earlier award had covered. */
  new_seconds: number;
  /** XP added, including the rewards of achievements earned by this award. */
  xp: number;
  /** Coins added, including the rewards of achievements earned by this award. */
  coins: number;
  /** Whether this award completed the session for achievement counts. */
  session_counted: boolean;
  /** Identifiers of the achievements this award earned. */
  achievements_earned: string[];
  /** The caller's progress after the award. */
  progress: GamificationProgress;
}

/** One level's cumulative XP requirement and the span to the next (0 at the top level). */
export interface LevelThreshold {
  /** Level number, starting at 1. */
  level: number;
  /** Cumulative XP at which the level is reached. */
  xp_required: number;
  /** XP between this level and the next; 0 at the top level. */
  xp_to_next: number;
}

/** The level curve. */
export interface LevelLadder {
  /** Every level in ascending order. */
  levels: LevelThreshold[];
}

/**
 * A leaderboard row. Only accounts that opted in appear, under the display name
 * they chose; no row carries an account identifier.
 */
export interface LeaderboardEntry {
  /** Position by XP; equal XP shares a rank. */
  rank: number;
  /** The name the account chose when it joined. */
  display_name: string;
  /** XP the server holds for the account. */
  xp: number;
  /** Level derived from that XP. */
  level: number;
  /** Whether the row is the caller's own. */
  is_you: boolean;
}

/** One page of the opt-in leaderboard with the caller's own row, if it takes part. */
export interface LeaderboardPage {
  /** Rows of the requested page, best first. */
  leaderboard: LeaderboardEntry[];
  /** Number of accounts on the leaderboard. */
  total: number;
  /** The caller's row wherever it ranks, or `null` when the caller has not joined. */
  you: LeaderboardEntry | null;
}

/** Whether the caller appears on leaderboards, and under which name. */
export interface LeaderboardParticipation {
  /** Whether the caller has joined. */
  participating: boolean;
  /** The published name, or `null` when not joined. */
  display_name: string | null;
  /** When the caller first joined (ISO-8601), or `null` when not joined. */
  joined_at: string | null;
}

/** Client methods for the rewards routes, merged into the shared `api` object. */
export const gamificationApi = {
  /** Award the caller for the server-measured time of one of its session-history records. */
  awardSession: (historyId: string) =>
    request<SessionAward>(
      `/api/v1/gamification/sessions/${encodeURIComponent(historyId)}/award`,
      { method: "POST" },
      true,
    ),

  /** The caller's XP, level, coins and streak. */
  gamificationProgress: () =>
    request<GamificationProgress>("/api/v1/gamification/progress", {}, true),

  /** Read the caller's streak IANA time zone and non-punitive weekly rest-day allowance. */
  streakSettings: () =>
    request<StreakPreferences>("/api/v1/gamification/streak/settings", {}, true),

  /** Persist a validated IANA time zone override, or pass `null` to follow the account zone. */
  setStreakTimeZone: (timeZone: string | null) =>
    request<StreakPreferences>(
      "/api/v1/gamification/streak/settings",
      { method: "PUT", body: JSON.stringify({ time_zone: timeZone }) },
      true,
    ),

  /** Record a non-punitive rest/grace day that preserves streak continuity without adding XP. */
  recordStreakRestDay: (day?: string) =>
    request<RestDayOutcome>(
      "/api/v1/gamification/streak/rest-day",
      { method: "POST", body: JSON.stringify(day ? { day } : {}) },
      true,
    ),

  /** The level ladder with XP thresholds. */
  gamificationLevels: () =>
    request<LevelLadder>("/api/v1/gamification/levels", {}, true),

  /** The opt-in leaderboard, most XP first, with the caller's own row. */
  gamificationLeaderboard: (limit = 10) =>
    request<LeaderboardPage>(
      `/api/v1/gamification/leaderboard/global?limit=${limit}`,
      {},
      true,
    ),

  /** Whether the caller appears on leaderboards. */
  leaderboardParticipation: () =>
    request<LeaderboardParticipation>("/api/v1/gamification/leaderboard/participation", {}, true),

  /** Appear on leaderboards under a display name, or change it. */
  joinLeaderboard: (displayName: string) =>
    request<LeaderboardParticipation>(
      "/api/v1/gamification/leaderboard/participation",
      { method: "PUT", body: JSON.stringify({ display_name: displayName }) },
      true,
    ),

  /** Stop appearing on leaderboards. */
  leaveLeaderboard: () =>
    request<LeaderboardParticipation>(
      "/api/v1/gamification/leaderboard/participation",
      { method: "DELETE" },
      true,
    ),
};
