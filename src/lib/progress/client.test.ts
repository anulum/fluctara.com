// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Actual progress HTTP admission and lifetime failures
import { afterAll, afterEach, beforeAll, expect, it } from "vitest";
import { actualJson, runtimeFetch, selectAccount, startRuntime, stopRuntime } from "../../../tests/neuron-model-runtime";
import { SESSION_EPOCH_KEY } from "../session-transition";
import { loadOverview } from "./client";
import { progressMessages } from "./messages";

let account = "";
beforeAll(async () => {
  await startRuntime("tests/e2e/serve_progress_runtime.py");
  account = (await actualJson("/api/v1/auth/me") as { id: string }).id;
}, 120_000);
afterAll(stopRuntime, 120_000);
afterEach(() => { globalThis.fetch = runtimeFetch; selectAccount(0); localStorage.removeItem(SESSION_EPOCH_KEY); });
const read = () => loadOverview(account, new AbortController().signal);

it("reads all three actual projections with earned, reported and unavailable source states", async () => {
  const value = await read();
  expect(value.summary.metrics).toMatchObject({ time_range: "recent_records", total_sessions: 2, total_duration_min: 5 });
  expect(value.summary.progress.sessions_completed).toBe(1);
  expect(value.earned[0].id).toBe("first_session");
  expect(value.available.some((a) => !a.evaluated)).toBe(true);
  expect(value.summary.goals.map((g) => g.achieved).sort()).toEqual([false, true]);
  expect(progressMessages("sk").title).toBe("Tvoj pokrok");
  expect(progressMessages("unknown").title).toBe("Your progress");
});
it("retains a finite signed goal value admitted by the actual analytics contract", async () => {
  const goal = await actualJson("/api/v1/analytics/goals", JSON.stringify({ goal_type: "Reported delta", target_value: -2, unit: "delta" })) as { goal_id: string };
  const value = await read();
  expect(value.summary.goals.find((row) => row.goal_id === goal.goal_id)).toMatchObject({ target_value: -2, current_value: 0, unit: "delta" });
});

type Fault = [string, string, unknown];
const faults: Fault[] = [
  ["summary", "", null], ["summary", "", []], ["summary", "", "invalid"],
  ["summary", "user_id", "foreign"], ["summary", "schema_version", "future"],
  ["summary", "recorded_session_limit", 101], ["summary", "goal_limit", 101],
  ["summary", "session_source", "measured"], ["summary", "goal_source", "measured"],
  ["summary", "metrics.time_range", "month"], ["summary", "metrics.user_id", "foreign"],
  ["summary", "metrics.total_sessions", "2"], ["summary", "metrics.total_sessions", null],
  ["summary", "metrics.total_sessions", -1], ["summary", "metrics.total_sessions", 1.5],
  ["summary", "metrics.total_sessions", 101], ["summary", "metrics.completed_sessions", 3],
  ["summary", "recorded_session_count", 1], ["summary", "metrics.completion_rate", 1.5],
  ["summary", "progress.level", 0], ["summary", "progress.level", 21],
  ["summary", "progress.achievements", "invalid"], ["summary", "progress.achievements", Array(1001).fill("x")],
  ["summary", "progress.achievements", [0]], ["summary", "goals.0.achieved", "true"],
  ["summary", "goals", Array(101).fill({})], ["summary", "goals.0.user_id", "foreign"],
  ["achievements", "user_id", "foreign"], ["achievements", "available.0.evaluated", null],
  ["achievements", "earned.0.earned", false], ["achievements", "earned.0.name", 1],
  ["level", "user_id", "foreign"], ["level", "level", 0], ["level", "level", 21],
  ["level", "xp", Number.MAX_SAFE_INTEGER + 1],
];
for (const [operation, path, replacement] of faults) it(`refuses actual HTTP response fault ${operation}:${path}:${String(replacement).slice(0, 24)}`, async () => {
  globalThis.fetch = async (input, init) => {
    const response = await runtimeFetch(input, init);
    if (!String(input).endsWith(`/progress/${operation}`)) return response;
    let value = await response.json();
    if (path === "") value = replacement;
    else {
      const keys = path.split("."); let row = value;
      for (const key of keys.slice(0, -1)) row = row[key];
      row[keys.at(-1)!] = replacement;
    }
    return new Response(JSON.stringify(value), { status: response.status });
  };
  await expect(read()).rejects.toThrow("Invalid progress response");
});

it("refuses foreign admission and anonymous actual requests", async () => {
  await expect(loadOverview("foreign", new AbortController().signal)).rejects.toThrow();
  selectAccount(null); await expect(read()).rejects.toThrow();
});
it("refuses a pre-cancelled request before issuing any HTTP", async () => {
  const control = new AbortController(); control.abort();
  await expect(loadOverview(account, control.signal)).rejects.toThrow();
});
it("refuses delayed actual data after cancellation or a changed account generation", async () => {
  const control = new AbortController();
  globalThis.fetch = async (input, init) => { const response = await runtimeFetch(input, init); control.abort(); return response; };
  await expect(loadOverview(account, control.signal)).rejects.toThrow();
  globalThis.fetch = async (input, init) => {
    const response = await runtimeFetch(input, init);
    localStorage.setItem(SESSION_EPOCH_KEY, JSON.stringify({ id: crypto.randomUUID(), kind: "session" }));
    return response;
  };
  await expect(read()).rejects.toThrow("Progress account changed");
});
it("bounds an actual unresponsive transport with the declared deadline", async () => {
  globalThis.fetch = (input, init) => {
    if (!String(input).endsWith("/progress/summary")) return runtimeFetch(input, init);
    return new Promise<Response>((_resolve, reject) => init!.signal!.addEventListener("abort", () => reject(init!.signal!.reason), { once: true }));
  };
  const start = Date.now(); await expect(read()).rejects.toThrow();
  expect(Date.now() - start).toBeGreaterThanOrEqual(14_500);
  expect(Date.now() - start).toBeLessThan(19_000);
}, 20_000);
