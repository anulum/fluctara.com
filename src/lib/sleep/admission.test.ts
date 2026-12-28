// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Reported journal

import { afterAll, afterEach, beforeAll, expect, it } from "vitest";
import { actualJson, runtimeFetch, selectAccount, startRuntime, stopRuntime } from "../../../tests/neuron-model-runtime";
import { SESSION_EPOCH_KEY } from "../session-transition";
import { SleepClient } from "./client";

let account = "", client: SleepClient;
const signal = () => new AbortController().signal;
beforeAll(async () => {
  await startRuntime();
  await actualJson("/api/v1/privacy/consent", JSON.stringify({ purpose: "PUR-BIOMETRIC", granted: true }));
  account = (await actualJson("/api/v1/auth/me") as { id: string }).id; client = new SleepClient(account);
  const row = await client.startSleep("n3", signal()); await client.stage(row.session_id,"n3",0,signal());
  await client.startDream("dream_recall",signal()); await client.saveClock({chronotype:"evening",wake_time:"08:30",sleep_time:"00:30"},signal());
});
afterAll(stopRuntime);
afterEach(() => { globalThis.fetch = runtimeFetch; selectAccount(0); localStorage.removeItem(SESSION_EPOCH_KEY); });

type Fault = [string, string, unknown];
const faults: Fault[] = [
  ["sessions", "", null], ["sessions", "", []], ["sessions", "", 0], ["sessions", "sessions", "invalid"],
  ["sessions", "sessions", Array(101).fill({})], ["sessions", "sessions.0.session_id", ""], ["sessions", "sessions.0.session_id", "bad/id"],
  ["sessions", "sessions.0.session_id", "x".repeat(129)], ["sessions", "sessions.0.started_at", "not-a-date"],
  ["sessions", "sessions.0.started_at", 0], ["sessions", "sessions.0.ended_at", "bad"], ["sessions", "sessions.0.target_stage", "detected"],
  ["sessions", "sessions.0.current_stage", "unknown"], ["sessions", "sessions.0.sleep_score", 0],
  ["sessions", "sessions.0.measurement_source", "device"], ["sessions", "sessions.0.total_deep_min", -1],
  ["sessions", "sessions.0.total_rem_min", 1474561], ["sessions", "sessions.0.stages_history", Array(1025).fill({})],
  ["sessions", "sessions.0.stages_history", false], ["sessions", "sessions.0.stages_history.0", null],
  ["sessions", "sessions.0.stages_history.0.stage", "unknown"], ["sessions", "sessions.0.stages_history.0.duration_min", "1"],
  ["sessions", "sessions.0.stages_history.0.at", "bad"], ["sessions", "sessions.0.stages_history.0.measurement_source", "device"],
  ["dreams", "sessions.0.protocol", "new-intent"], ["dreams", "sessions.0.rem_detected", true],
  ["dreams", "sessions.0.output_emitted", true], ["dreams", "sessions.0.lucidity_cues_sent", 1],
  ["dreams", "sessions.0.cue_requests", 1.5], ["dreams", "sessions.0.target_frequency", null],
  ["dreams", "sessions.0.frequency_source", "measured"], ["dreams", "sessions.0.dream_report", "x".repeat(8001)],
  ["circadian", "user_id", "foreign"], ["circadian", "chronotype", "lion"], ["circadian", "wake_time", "99:00"],
  ["circadian", "sleep_time", "08:30"], ["circadian", "optimal_nap_window", "noon"], ["circadian", "melatonin_onset_est", 0],
  ["circadian", "light_exposure_min", 0], ["stages", "frequency_source", "measured"], ["stages", "physiological_measurement", true],
  ["stages", "stages", {}], ["stages", "stages.n1", null], ["stages", "stages.n1.low_hz", 1001],
  ["stages", "stages.n1.high_hz", 0],
];
for (const [operation, path, replacement] of faults) it(`refuses actual HTTP journal fault ${operation}:${path}:${String(replacement).slice(0, 12)}`, async () => {
  globalThis.fetch = async (input, init) => {
    const response = await runtimeFetch(input, init);
    if (!String(input).split("?")[0].endsWith(`/sleep/${operation}`)) return response;
    let value = await response.json();
    if (path === "") value = replacement;
    else {
      const keys = path.split("."); let row = value;
      for (const key of keys.slice(0, -1)) row = row[key];
      row[keys.at(-1)!] = replacement;
    }
    return new Response(JSON.stringify(value), { status: response.status });
  };
  await expect(client.load(signal())).rejects.toThrow("Invalid sleep journal response");
});

it("refuses an actual clock result for a different submitted hour", async () => {
  globalThis.fetch = async (input, init) => {
    const response = await runtimeFetch(input, init); if (!String(input).includes("/circadian/recommend")) return response;
    const value = await response.json(); value.hour = 1; return new Response(JSON.stringify(value), { status: response.status });
  };
  await expect(client.recommend(0, signal())).rejects.toThrow();
});
it("refuses a false emitted-output claim in an actual intent receipt", async () => {
  const dream = await client.startDream("dream_recall", signal());
  globalThis.fetch = async (input, init) => {
    const response = await runtimeFetch(input, init); if (!String(input).endsWith("/cue")) return response;
    const value = await response.json(); value.output_emitted = true; return new Response(JSON.stringify(value), { status: response.status });
  };
  await expect(client.cue(dream.session_id, signal())).rejects.toThrow();
});
