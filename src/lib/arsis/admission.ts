// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Source and owner admission for editorial listening
import { CONTEXT_FIELDS, type Goal, type JsonValue, type Preferences, type Protocol, type Selection, type Stats, type Suggestion, type Summary } from "./contracts";

/** Admit a JSON object without assigning a type to untrusted properties. */
export function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Invalid ARSIS object");
  return value as Record<string, unknown>;
}

/** Admit a bounded finite numeric value; safe integer counters remain exact. */
export function numeric(value: unknown, min: number, max: number, integer = false): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value < min || value > max || (integer && !Number.isSafeInteger(value))) throw new Error("Invalid ARSIS number");
  return value;
}

/** Admit bounded server text while retaining its exact supplied content. */
export function text(value: unknown): string {
  if (typeof value !== "string" || !value || value.length > 4096) throw new Error("Invalid ARSIS text");
  return value;
}

/** Admit a bounded list of source-supplied strings. */
function strings(value: unknown): string[] {
  if (!Array.isArray(value) || value.length > 128) throw new Error("Invalid ARSIS text list");
  return value.map(text);
}

/** Admit a bounded catalogue before validating each owner row. */
function rows(value: unknown): Record<string, unknown>[] {
  if (!Array.isArray(value) || value.length > 128) throw new Error("Invalid ARSIS catalogue");
  return value.map(object);
}

/** Require the exact authenticated account on a private response. */
function owner(row: Record<string, unknown>, account: string): void {
  if (row.user_id !== account) throw new Error("ARSIS account changed");
}

/** Refuse duplicated catalogue identities before presenting choices. */
function unique(values: string[]): void {
  if (new Set(values).size !== values.length) throw new Error("Duplicated ARSIS catalogue identity");
}

/** Admit the actual goal catalogue without substituting local recommended aims. */
export function goals(value: unknown): Goal[] {
  const result = rows(object(value).goals).map((row) => ({ id: text(row.id), name: text(row.name), description: text(row.description) }));
  unique(result.map((row) => row.id));
  if (!result.length) throw new Error("ARSIS goals unavailable");
  return result;
}

/** Admit declared protocol controls supported by the existing tonal renderer. */
export function protocols(value: unknown, aims: readonly Goal[]): Protocol[] {
  const result = rows(object(value).protocols).map((row) => {
    const goal = text(row.goal);
    if (!aims.some((aim) => aim.id === goal)) throw new Error("Unknown ARSIS goal");
    return { protocol_name: text(row.protocol_name), internal_protocol_id: text(row.internal_protocol_id), goal,
      frequency_hz: numeric(row.frequency_hz, 0.1, 100), duration_minutes: numeric(row.duration_minutes, 1, 60, true),
      best_times: strings(row.best_times), target_states: strings(row.target_states), description: text(row.description) };
  });
  unique(result.map((row) => row.protocol_name));
  if (!result.length) throw new Error("ARSIS protocols unavailable");
  return result;
}

/** Retain bounded opaque scheduling data without assigning clinical meaning. */
function json(value: unknown, depth = 0): JsonValue {
  if (depth > 16) throw new Error("ARSIS preferences are too deeply nested");
  if (value === null || typeof value === "string" || typeof value === "boolean") return value;
  if (typeof value === "number") return numeric(value, -Number.MAX_VALUE, Number.MAX_VALUE);
  if (Array.isArray(value)) return value.map((item: unknown) => json(item, depth + 1));
  return Object.fromEntries(Object.entries(object(value)).sort(([left], [right]) => left.localeCompare(right)).map(([key, item]) => [key, json(item, depth + 1)]));
}

/** Admit editable finite scalar settings and preserved JSON scheduling data. */
export function preferenceInput(value: unknown): Preferences {
  const row = object(value);
  if (JSON.stringify(row).length > 8192) throw new Error("ARSIS preferences are too large");
  return { preferred_goals: strings(row.preferred_goals),
    circadian_preferences: Object.fromEntries(Object.entries(object(row.circadian_preferences)).sort(([left], [right]) => left.localeCompare(right)).map(([key, item]) => [key, json(item)])),
    sensitivity_profile: Object.fromEntries(Object.entries(object(row.sensitivity_profile)).sort(([left], [right]) => left.localeCompare(right)).map(([key, item]) => [key, numeric(item, -Number.MAX_VALUE, Number.MAX_VALUE)])) };
}

/** Require the authenticated owner and expected read/write status before restoring settings. */
export function preferences(value: unknown, account: string, status: "ok" | "updated"): Preferences {
  const row = object(value); owner(row, account);
  if (row.status !== status) throw new Error("ARSIS preference result is unavailable");
  return preferenceInput(row);
}

/** Parse optional context from the actual form: blank remains absent and zero survives. */
export function selection(goal: string, count: string, values: Partial<Record<string, string>>, aims: readonly Goal[]): Selection {
  if (goal && !aims.some((aim) => aim.id === goal)) throw new Error("Unknown ARSIS goal");
  const biometrics: Selection["biometrics"] = {};
  for (const field of CONTEXT_FIELDS) {
    const raw = values[field.key];
    if (raw !== undefined && raw.trim() !== "") biometrics[field.key] = numeric(Number(raw), 0, field.max);
  }
  if (!count.trim()) throw new Error("ARSIS count is required");
  return { requested_goal: goal || null, num_recommendations: numeric(Number(count), 1, 10, true), biometrics };
}

/** Admit a source-labelled response against the catalogue and exact submitted context. */
export function suggestions(value: unknown, account: string, catalogue: readonly Protocol[], submitted: Selection): Suggestion[] {
  const row = object(value); owner(row, account);
  if (row.readiness_score !== null || row.user_state_kind !== "editorial_context") throw new Error("Unsupported ARSIS prediction");
  if (submitted.requested_goal !== null && row.target_goal !== submitted.requested_goal) throw new Error("ARSIS selected a different requested goal");
  const context = text(row.user_state);
  const result = rows(row.recommendations).map((item) => {
    const protocol = catalogue.find((candidate) => candidate.protocol_name === item.protocol_name);
    const parameters = object(item.parameters);
    const supplied = strings(parameters.provided_biometrics).sort();
    if (!protocol || item.goal !== protocol.goal || item.protocol !== protocol.protocol_name || item.internal_protocol_id !== protocol.internal_protocol_id
      || item.frequency_hz !== protocol.frequency_hz || item.duration_minutes !== protocol.duration_minutes
      || item.confidence_kind !== "editorial_rank" || item.expected_effectiveness !== null || item.confidence !== item.rank_score
      || parameters.readiness_score !== null || parameters.context_source !== "caller_supplied" || parameters.user_state !== context
      || JSON.stringify(supplied) !== JSON.stringify(Object.keys(submitted.biometrics).sort())) throw new Error("ARSIS suggestion does not match its source");
    return { protocol, rank: numeric(item.rank_score, 0, 1), reasons: strings(item.reasoning), context, supplied };
  });
  unique(result.map((item) => item.protocol.protocol_name));
  if (!result.length || result.length > submitted.num_recommendations) throw new Error("ARSIS suggestions unavailable");
  return result;
}

/** Admit source-separated counts and preserve absent means as null. */
function summary(value: unknown, legacy = false): Summary {
  const row = object(value); const samples = numeric(row.samples, 0, Number.MAX_SAFE_INTEGER, true);
  const mean = row.mean === null ? null : numeric(row.mean, legacy ? -Number.MAX_VALUE : 0, legacy ? Number.MAX_VALUE : 1);
  if ((samples === 0) !== (mean === null)) throw new Error("ARSIS summary has no matching observations");
  return { samples, mean };
}

/** Admit exact nonnegative distribution counters. */
function counts(value: unknown): Record<string, number> {
  return Object.fromEntries(Object.entries(object(value)).map(([key, count]) => [key, numeric(count, 0, Number.MAX_SAFE_INTEGER, true)]));
}

/** Require independent source summaries and preserve unknown means as null. */
export function stats(value: unknown, account: string): Stats {
  const row = object(value); owner(row, account);
  const sources = object(row.score_summaries);
  const score_summaries = { user_rating: summary(sources.user_rating), session_evs: summary(sources.session_evs), legacy_unknown: summary(sources.legacy_unknown, true) };
  if (row.average_effectiveness_source !== "user_rating" || row.average_effectiveness !== score_summaries.user_rating.mean
    || row.session_count !== row.total_sessions || row.sessions !== row.total_sessions
    || !(row.last_session === null || typeof row.last_session === "string" && Number.isFinite(Date.parse(row.last_session)))) throw new Error("Unsupported ARSIS statistics");
  return { total_sessions: numeric(row.total_sessions, 0, Number.MAX_SAFE_INTEGER, true), completion_rate: numeric(row.completion_rate, 0, 1),
    last_session: row.last_session as string | null, preferred_goals: strings(row.preferred_goals),
    goal_distribution: counts(row.goal_distribution), protocol_distribution: counts(row.protocol_distribution), score_summaries,
    legacy_unverified_outcomes: numeric(row.legacy_unverified_outcomes, 0, Number.MAX_SAFE_INTEGER, true) };
}
