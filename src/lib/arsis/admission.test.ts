// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Admission of actual source responses and explicit corruptions
import { afterAll, beforeAll, expect, it } from "vitest";
import { actualJson, startRuntime, stopRuntime } from "../../../tests/neuron-model-runtime";
import { goals, numeric, object, preferenceInput, preferences, protocols, selection, stats, suggestions, text } from "./admission";
import { tonePlan } from "./tone";
import type { Goal, JsonValue, Protocol, Selection } from "./contracts";

let account: string, aims: Goal[], catalogue: Protocol[], request: Selection;
let goalSource: Record<string, unknown>, protocolSource: Record<string, unknown>, suggestionSource: Record<string, unknown>, statsSource: Record<string, unknown>, preferenceSource: Record<string, unknown>;
beforeAll(async () => {
  await startRuntime(); account = String(object(await actualJson("/api/v1/auth/me")).id);
  goalSource = object(await actualJson("/api/v1/arsis/goals")); aims = goals(goalSource);
  protocolSource = object(await actualJson("/api/v1/arsis/protocols")); catalogue = protocols(protocolSource, aims);
  request = selection("focus", "3", { recovery_score: "0", heart_rate: "70" }, aims);
  await actualJson("/api/v1/privacy/consent", JSON.stringify({ purpose: "PUR-BIOMETRIC", granted: true })); // supplied values are body readings
  suggestionSource = object(await actualJson("/api/v1/arsis/recommendations", JSON.stringify(request)));
  statsSource = object(await actualJson(`/api/v1/arsis/user/${account}/stats`));
  preferenceSource = object(await actualJson("/api/v1/arsis/preferences"));
}, 120000);
afterAll(stopRuntime, 120000);

it("rejects invalid JSON shapes, text, finite ranges and unsafe counters", () => {
  for (const value of [null, undefined, false, 1, "x", []]) expect(() => object(value)).toThrow();
  for (const value of [null, 1, "", "x".repeat(4097)]) expect(() => text(value)).toThrow();
  for (const value of [null, "0", NaN, Infinity, -1, 11, 0.5, Number.MAX_SAFE_INTEGER + 1]) expect(() => numeric(value, 0, 10, true)).toThrow();
  expect(numeric(0, 0, 10)).toBe(0); expect(numeric(10, 0, 10, true)).toBe(10);
});

it("requires a nonempty, unique goal and protocol catalogue with actual goal ownership", () => {
  const sourceGoals = goalSource.goals as unknown[]; const sourceProtocols = protocolSource.protocols as unknown[];
  for (const changed of [null, [], new Array(129).fill(sourceGoals[0]), [...sourceGoals, sourceGoals[0]]]) expect(() => goals({ ...goalSource, goals: changed })).toThrow();
  for (const changed of [null, [], new Array(129).fill(sourceProtocols[0]), [...sourceProtocols, sourceProtocols[0]], [{ ...object(sourceProtocols[0]), goal: "not_a_goal" }]]) expect(() => protocols({ ...protocolSource, protocols: changed }, aims)).toThrow();
  for (const field of ["best_times", "target_states"]) expect(() => protocols({ protocols: [{ ...object(sourceProtocols[0]), [field]: new Array(129).fill("x") }] }, aims)).toThrow();
});

it("retains opaque scheduling JSON and rejects excessive size, depth and nonfinite scalar settings", () => {
  const value = preferences(preferenceSource, account, "ok");
  expect(preferenceInput({ ...value, circadian_preferences: { z: { b: false, a: [null, 0, "future"] }, a: true }, sensitivity_profile: { z: -1, a: 0 } })).toMatchObject({ sensitivity_profile: { a: 0, z: -1 } });
  expect(() => preferences({ ...preferenceSource, status: "failed" }, account, "ok")).toThrow();
  for (const preferred_goals of [null, new Array(129).fill("focus")]) expect(() => preferenceInput({ ...value, preferred_goals })).toThrow();
  expect(() => preferenceInput({ ...value, sensitivity_profile: { x: Infinity } })).toThrow();
  expect(() => preferenceInput({ ...value, circadian_preferences: { x: "x".repeat(8192) } })).toThrow();
  let nested: JsonValue = false; for (let i = 0; i < 18; i += 1) nested = { nested };
  expect(() => preferenceInput({ ...value, circadian_preferences: { nested } })).toThrow();
  expect(() => preferenceInput({ ...value, circadian_preferences: { unsupported: undefined } })).toThrow();
});

it("requires explicit finite input, a supported goal and exact requested recommendation count", () => {
  expect(selection("", "1", { recovery_score: "", sleep_quality: " " }, aims)).toEqual({ requested_goal: null, num_recommendations: 1, biometrics: {} });
  for (const [goal, count, values] of [["unknown", "1", {}], ["focus", " ", {}], ["focus", "0", {}], ["focus", "1.5", {}], ["focus", "2", { heart_rate: "-1" }]] as const) expect(() => selection(goal, count, values, aims)).toThrow();
  const actual = suggestions(suggestionSource, account, catalogue, request); expect(actual).toHaveLength(3);
  expect(() => suggestions({ ...suggestionSource, readiness_score: 0.8 }, account, catalogue, request)).toThrow();
  expect(() => suggestions({ ...suggestionSource, target_goal: "sleep" }, account, catalogue, request)).toThrow();
  for (const recommendations of [[], [...(suggestionSource.recommendations as unknown[]), (suggestionSource.recommendations as unknown[])[0]]]) expect(() => suggestions({ ...suggestionSource, recommendations }, account, catalogue, request)).toThrow();
  expect(() => suggestions(suggestionSource, account, catalogue, { ...request, num_recommendations: 1 })).toThrow();
});

it("refuses every change that would relabel catalogue controls or fabricate clinical provenance", () => {
  const original = (suggestionSource.recommendations as unknown[])[0];
  for (const changed of [
    { protocol_name: "unavailable" }, { protocol: "changed" }, { goal: "changed" }, { internal_protocol_id: "changed" },
    { frequency_hz: 1 }, { duration_minutes: 1 }, { confidence_kind: "clinical" }, { expected_effectiveness: 0.9 }, { confidence: -1 },
    { parameters: { ...object(object(original).parameters), readiness_score: 0 } },
    { parameters: { ...object(object(original).parameters), context_source: "sensor" } },
    { parameters: { ...object(object(original).parameters), user_state: "fabricated" } },
    { parameters: { ...object(object(original).parameters), provided_biometrics: [] } },
  ]) expect(() => suggestions({ ...suggestionSource, recommendations: [{ ...object(original), ...changed }] }, account, catalogue, request)).toThrow();
});

it("rejects unsupported aggregates, mismatched sample absence and malformed recorded dates", () => {
  expect(stats(statsSource, account).score_summaries.user_rating.mean).toBeNull();
  for (const changed of [{ average_effectiveness_source: "clinical" }, { last_session: "invalid" }, { sessions: 2 }, { completion_rate: 2 }, { goal_distribution: { focus: -1 } }]) expect(() => stats({ ...statsSource, ...changed }, account)).toThrow();
  const original = object(statsSource.score_summaries);
  for (const summary of [{ samples: 0, mean: 0 }, { samples: 1, mean: null }, { samples: 1, mean: 2 }]) expect(() => stats({ ...statsSource, score_summaries: { ...original, user_rating: summary } }, account)).toThrow();
  // Explicit negative control verifies legacy numerical evidence remains readable but unsourced.
  const legacy = { ...statsSource, score_summaries: { ...original, legacy_unknown: { samples: 1, mean: -2 } } };
  expect(stats(legacy, account).score_summaries.legacy_unknown).toEqual({ samples: 1, mean: -2 });
  expect(() => tonePlan({ ...catalogue[0], protocol_name: "colon:refused" }, 1, "binaural")).toThrow();
});
