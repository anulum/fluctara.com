// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Admit actual reported journal responses

import { CHRONOTYPES, INTENTS, STAGES } from "./contracts";
import type { Catalogue, ClockInput, ClockProfile, ClockSuggestion, CueReceipt, DreamRecord, SleepRecord, Source, Stage, StageReport } from "./contracts";

/** Reject malformed data without inventing a substitute record. */
function refuse(): never { throw new Error("Invalid sleep journal response"); }
/** Require an actual JSON object rather than a fabricated empty document. */
export function object(value: unknown): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) refuse();
  return value as Record<string, unknown>;
}
/** Admit bounded Unicode text; use code points for the backend's narrative limit. */
export function text(value: unknown, max = 8000): string {
  if (typeof value !== "string" || Array.from(value).length > max) refuse();
  return value;
}
/** Admit a finite bounded number without coercing absent values to zero. */
export function numeric(value: unknown, min: number, max: number, integer = false): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value < min || value > max || integer && !Number.isSafeInteger(value)) refuse();
  return value;
}
/** Admit only a supported literal without string coercion. */
function choice<T extends string>(value: unknown, choices: readonly T[]): T {
  if (!choices.includes(value as T)) refuse();
  return value as T;
}
/** Preserve explicit caller and unknown historical provenance. */
function source(value: unknown): Source { return choice(value, ["user_report", "legacy_unknown"]); }
/** Require a bounded parseable recording timestamp instead of creating a clock value. */
function timestamp(value: unknown): string {
  const result = text(value, 128);
  if (!Number.isFinite(Date.parse(result))) refuse();
  return result;
}
/** Preserve the distinction between an open document and a real completion timestamp. */
function ended(value: unknown): string | null { return value === null ? null : timestamp(value); }
/** Require a bounded opaque identifier that is safe in a route segment. */
function id(value: unknown): string {
  const result = text(value, 128);
  if (!/^[a-zA-Z0-9_-]+$/.test(result)) refuse();
  return result;
}
/** Require an actual bounded JSON array. */
function list(value: unknown, max: number): unknown[] {
  if (!Array.isArray(value) || value.length > max) refuse();
  return value;
}
/** Admit one timestamped caller declaration without detected sleep. */
function report(value: unknown): StageReport {
  const row = object(value);
  return { ...row, stage: choice(row.stage, STAGES), duration_min: numeric(row.duration_min, 0, 1440),
    at: timestamp(row.at), ...(row.measurement_source === undefined ? {} : { measurement_source: source(row.measurement_source) }) };
}
/** Admit one complete reported sleep document, retaining historical unknown fields. */
export function sleepRecord(value: unknown): SleepRecord {
  const row = object(value);
  if (row.sleep_score !== null) refuse();
  return { ...row, session_id: id(row.session_id), started_at: timestamp(row.started_at), ended_at: ended(row.ended_at),
    target_stage: choice(row.target_stage, STAGES), current_stage: choice(row.current_stage, STAGES),
    stages_history: list(row.stages_history, 1024).map(report), total_deep_min: numeric(row.total_deep_min, 0, 1474560),
    total_rem_min: numeric(row.total_rem_min, 0, 1474560), sleep_score: null, measurement_source: source(row.measurement_source) };
}
/** Admit one actual saved narrative and independently declared intention counter. */
export function dreamRecord(value: unknown): DreamRecord {
  const row = object(value);
  if (row.rem_detected !== null || row.lucidity_cues_sent !== 0 || row.output_emitted !== false) refuse();
  return { ...row, session_id: id(row.session_id), protocol: choice(row.protocol, INTENTS),
    started_at: timestamp(row.started_at), ended_at: ended(row.ended_at), dream_report: text(row.dream_report),
    target_frequency: numeric(row.target_frequency, 0.001, 1000), cue_requests: numeric(row.cue_requests, 0, 1024, true),
    frequency_source: choice(row.frequency_source, ["editorial_catalogue", "legacy_unknown"]), rem_detected: null,
    lucidity_cues_sent: 0, output_emitted: false, measurement_source: source(row.measurement_source) };
}
/** Admit a list response with no invented records or duplicate identifiers. */
export function records<T extends SleepRecord | DreamRecord>(value: unknown, admit: (value: unknown) => T): T[] {
  const result = list(object(value).sessions, 100).map(admit);
  if (new Set(result.map((row) => row.session_id)).size !== result.length) refuse();
  return result;
}
/** Validate civil preferences before a write; these are not questionnaire scores. */
export function clockInput(value: ClockInput): ClockInput {
  const clock = (v: unknown) => { const result = text(v, 5); if (!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(result)) refuse(); return result; };
  const wake_time = clock(value.wake_time), sleep_time = clock(value.sleep_time);
  if (wake_time === sleep_time) refuse();
  return { chronotype: choice(value.chronotype, CHRONOTYPES), wake_time, sleep_time };
}
/** Distinguish absent saved preferences from an actual owner-bound profile. */
export function profile(value: unknown, account: string): ClockProfile | null {
  if (value === null) return null;
  const row = object(value);
  if (row.user_id !== account || row.optimal_nap_window !== null || row.melatonin_onset_est !== null || row.light_exposure_min !== null) refuse();
  return { ...row, ...clockInput(row as unknown as ClockInput), user_id: account, measurement_source: source(row.measurement_source),
    optimal_nap_window: null, melatonin_onset_est: null, light_exposure_min: null };
}
/** Admit the real declared stage ranges and refuse a false measurement claim. */
export function catalogue(value: unknown): Catalogue {
  const row = object(value), ranges = object(row.stages);
  if (row.frequency_source !== "editorial_catalogue" || row.physiological_measurement !== false || Object.keys(ranges).length !== STAGES.length) refuse();
  return Object.fromEntries(STAGES.map((stage) => {
    const range = object(ranges[stage]), low = numeric(range.low_hz, 0, 1000), high = numeric(range.high_hz, 0, 1000);
    if (high < low) refuse();
    return [stage, { low_hz: low, high_hz: high }];
  })) as Catalogue;
}
/** Require a transparent supported clock result for the exact submitted hour. */
export function suggestion(value: unknown, hour: number): ClockSuggestion {
  const row = object(value);
  if (row.hour !== hour || row.protocol !== null || row.frequency_source !== "editorial_catalogue" || row.rule_id !== "reported_clock_segments_v1") refuse();
  const clocks = clockInput({ chronotype: "intermediate", wake_time: row.wake_time as string, sleep_time: row.sleep_time as string });
  return { ...row, phase: choice(row.phase, ["morning", "midday", "afternoon", "evening", "night"]), hour,
    frequency: numeric(row.frequency, 0, 1000), protocol: null, description: text(row.description),
    frequency_source: "editorial_catalogue", rule_id: "reported_clock_segments_v1", wake_time: clocks.wake_time, sleep_time: clocks.sleep_time,
    elapsed_since_wake_min: numeric(row.elapsed_since_wake_min, 0, 1439), declared_awake_span_min: numeric(row.declared_awake_span_min, 1, 1439),
    profile_source: choice(row.profile_source, ["user_report", "legacy_unknown", "editorial_default"]) };
}
/** Admit a recorded intention only when the actual receipt explicitly emits nothing. */
export function cue(value: unknown, expectedId: string): CueReceipt {
  const row = object(value);
  if (row.session_id !== expectedId || row.cues_sent !== 0 || row.output_emitted !== false || row.status !== "intent_recorded") refuse();
  return { session_id: expectedId, cue_requests: numeric(row.cue_requests, 1, 1024, true), cues_sent: 0, output_emitted: false,
    frequency: numeric(row.frequency, 0.001, 1000), frequency_source: choice(row.frequency_source, ["editorial_catalogue", "legacy_unknown"]),
    status: "intent_recorded", reason: text(row.reason) };
}
/** Validate a clicked existing record ID before issuing a write or read. */
export function recordId(value: string): string { return id(value); }
/** Validate a stage label before issuing the caller's report. */
export function stageInput(value: Stage): Stage { return choice(value, STAGES); }
/** Validate an existing journal intent before creating its document. */
export function intentInput(value: string): typeof INTENTS[number] { return choice(value, INTENTS); }
