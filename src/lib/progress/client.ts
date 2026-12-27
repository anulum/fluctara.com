// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Authenticated and admitted progress reads
import { boundedAbortSignal } from "../abort-signals";
import { API_REQUEST_TIMEOUT_MS } from "../api-request-deadline";
import { authenticatedJson } from "../api";
import { sessionEpoch } from "../session-transition";
import type { Achievement, Level, Overview, Summary } from "./contracts";

function refuse(): never { throw new Error("Invalid progress response"); }
function object(value: unknown): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) refuse();
  return value as Record<string, unknown>;
}
function finite(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value)) refuse();
  return value;
}
function number(value: unknown): number {
  const result = finite(value);
  if (result < 0) refuse();
  return result;
}
function count(value: unknown): number {
  const result = number(value);
  if (!Number.isSafeInteger(result)) refuse();
  return result;
}
function text(value: unknown): string {
  if (typeof value !== "string") refuse();
  return value;
}
function boolean(value: unknown): boolean {
  if (typeof value !== "boolean") refuse();
  return value;
}
function array(value: unknown, limit: number): unknown[] {
  if (!Array.isArray(value) || value.length > limit) refuse();
  return value;
}
function owner(value: unknown, account: string): Record<string, unknown> {
  const row = object(value);
  if (row.user_id !== account) refuse();
  return row;
}
function achievement(value: unknown): Achievement {
  const row = object(value);
  return { id: text(row.id), name: text(row.name), description: text(row.description), evaluated: boolean(row.evaluated) };
}
function level(value: unknown, account: string): Level {
  const row = owner(value, account), current = count(row.level);
  if (current < 1 || current > 20) refuse();
  return { user_id: account, level: current, xp: count(row.xp), xp_to_next_level: count(row.xp_to_next_level),
    streak_days: count(row.streak_days), streak_best: count(row.streak_best) };
}
function summary(value: unknown, account: string): Summary {
  const row = owner(value, account), progress = owner(row.progress, account), metrics = owner(row.metrics, account);
  if (row.schema_version !== "progress-overview.v1" || row.recorded_session_limit !== 100 || row.goal_limit !== 100
    || row.session_source !== "reported_analytics_records" || row.goal_source !== "reported_goal_progress"
    || metrics.time_range !== "recent_records") refuse();
  const total = count(metrics.total_sessions), completed = count(metrics.completed_sessions), available = count(row.recorded_session_count);
  const rate = number(metrics.completion_rate);
  if (total > 100 || completed > total || available < total || rate > 1) refuse();
  const current = count(progress.level);
  if (current < 1 || current > 20) refuse();
  return {
    user_id: account, schema_version: "progress-overview.v1", recorded_session_limit: 100, recorded_session_count: available,
    goal_limit: 100, session_source: "reported_analytics_records", goal_source: "reported_goal_progress",
    progress: { user_id: account, level: current, xp: count(progress.xp), coins: count(progress.coins),
      streak_days: count(progress.streak_days), streak_best: count(progress.streak_best), sessions_completed: count(progress.sessions_completed),
      listening_minutes: count(progress.listening_minutes), achievements: array(progress.achievements, 1000).map(text),
      skill_nodes_unlocked: array(progress.skill_nodes_unlocked, 1000).map(text) },
    metrics: { user_id: account, time_range: "recent_records", total_sessions: total, completed_sessions: completed,
      completion_rate: rate, total_duration_min: number(metrics.total_duration_min), avg_duration_min: number(metrics.avg_duration_min) },
    goals: array(row.goals, 100).map((value) => {
      const goal = owner(value, account);
      return { user_id: account, goal_id: text(goal.goal_id), goal_type: text(goal.goal_type), target_value: finite(goal.target_value),
        current_value: finite(goal.current_value), unit: text(goal.unit), start_date: text(goal.start_date),
        target_date: text(goal.target_date), achieved: boolean(goal.achieved) };
    }),
  };
}

/** Read all three real operations with one15-second cancellation boundary and account generation.
 * @param account Authenticated cookie-session identity; every nested owner must match.
 * @param signal Caller lifetime; aborting or signing out prevents admission of late data.
 * @returns Source-separated bounded summary, current level and evaluated catalogue entries.
 * @throws Network/auth/timeout/abort failures and malformed, foreign or unsupported contracts.
 */
export async function loadOverview(account: string, signal: AbortSignal): Promise<Overview> {
  signal.throwIfAborted();
  const epoch = sessionEpoch(), bounded = boundedAbortSignal(signal, API_REQUEST_TIMEOUT_MS);
  const [s, a, l] = await Promise.all([
    authenticatedJson<unknown>("/api/v1/progress/summary", { signal: bounded }),
    authenticatedJson<unknown>("/api/v1/progress/achievements", { signal: bounded }),
    authenticatedJson<unknown>("/api/v1/progress/level", { signal: bounded }),
  ]);
  bounded.throwIfAborted();
  if (sessionEpoch() !== epoch) throw new Error("Progress account changed");
  const achievements = owner(a, account);
  const earned = array(achievements.earned, 1000).map((value) => {
    const row = object(value);
    if (row.earned !== true) refuse();
    return achievement(row);
  });
  return { summary: summary(s, account), level: level(l, account), earned,
    available: array(achievements.available, 1000).map(achievement) };
}
