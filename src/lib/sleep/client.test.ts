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
import { sleepMessages } from "./messages";
import type { Intent, Stage } from "./contracts";

let account = "", client: SleepClient;
const signal = () => new AbortController().signal;
/** Collect the address of every request that reaches the actual server. */
function recordRequests(): string[] {
  const requests: string[] = [];
  globalThis.fetch = (input, init) => {
    requests.push(String(input));
    return runtimeFetch(input, init);
  };
  return requests;
}
beforeAll(async () => {
  await startRuntime();
  await actualJson("/api/v1/privacy/consent", JSON.stringify({ purpose: "PUR-BIOMETRIC", granted: true }));
  account = (await actualJson("/api/v1/auth/me") as { id: string }).id; client = new SleepClient(account);
});
afterAll(stopRuntime);
afterEach(() => { globalThis.fetch = runtimeFetch; selectAccount(0); localStorage.removeItem(SESSION_EPOCH_KEY); });

it("starts with genuinely empty owner data and then exercises all13 actual operations", async () => {
  expect(await client.load(signal())).toMatchObject({ sleep: [], dreams: [], profile: null });
  const record = await client.startSleep("n3", signal());
  expect(await client.readSleep(record.session_id, signal())).toEqual(record);
  expect(await client.stage(record.session_id, "n3", 12.5, signal())).toMatchObject({ total_deep_min: 12.5, sleep_score: null });
  const closed = await client.stopSleep(record.session_id, signal());
  expect(await client.stopSleep(record.session_id, signal())).toEqual(closed);
  await expect(client.stage(record.session_id, "n2", 1, signal())).rejects.toThrow();
  expect(await client.saveClock({ chronotype: "evening", wake_time: "08:30", sleep_time: "00:30" }, signal())).toMatchObject({ user_id: account });
  expect(await client.recommend(0, signal())).toMatchObject({ hour: 0, rule_id: "reported_clock_segments_v1", protocol: null });
  const dream = await client.startDream("dream_recall", signal());
  expect(await client.cue(dream.session_id, signal())).toMatchObject({ cue_requests: 1, cues_sent: 0, output_emitted: false });
  const report = await client.stopDream(dream.session_id, "A lake. 🌙", signal());
  expect(await client.stopDream(dream.session_id, "A lake. 🌙", signal())).toEqual(report);
  await expect(client.stopDream(dream.session_id, "Replacement", signal())).rejects.toThrow();
  const next = await client.load(signal());
  expect(next.sleep[0].stages_history).toHaveLength(1); expect(next.dreams[0].dream_report).toBe("A lake. 🌙");
  expect(sleepMessages("sk").title).toBe("Spánkový a snový denník"); expect(sleepMessages("unknown").title).toBe("Sleep and dream journal");
  selectAccount(1);
  const other = new SleepClient((await actualJson("/api/v1/auth/me") as { id: string }).id);
  const requests = recordRequests();
  expect(await other.load(signal())).toMatchObject({ reportsAllowed: false, sleep: [], dreams: [], profile: null });
  expect(requests).toHaveLength(4);
  requests.length = 0;
  await expect(other.startDream("dream_recall", signal())).rejects.toThrow("biometric choice");
  await expect(other.logTmrRecall("missing", "private notes", 3, true, signal())).rejects.toThrow("biometric choice");
  expect(requests).toHaveLength(2);
  expect(requests.every(path => path.endsWith("/privacy/processing/check"))).toBe(true);
});
it("reads the journal in four requests, because each one counts against the page's request budget", async () => {
  const requests = recordRequests();
  expect(await client.load(signal())).toMatchObject({ reportsAllowed: true });
  expect(requests.map(path => new URL(path, "http://127.0.0.1").pathname).sort()).toEqual([
    "/api/v1/sleep/circadian", "/api/v1/sleep/dreams", "/api/v1/sleep/sessions", "/api/v1/sleep/stages",
  ]);
});
it("hides reports already read when the choice ends before the second read", async () => {
  selectAccount(1);
  const choose = (granted: boolean) =>
    actualJson("/api/v1/privacy/consent", JSON.stringify({ purpose: "PUR-BIOMETRIC", granted }));
  await choose(true);
  const other = new SleepClient((await actualJson("/api/v1/auth/me") as { id: string }).id);
  await other.startSleep("n2", signal());
  const firstRead = Promise.withResolvers<number>();
  globalThis.fetch = async (input, init) => {
    if (String(input).includes("/sleep/dreams?")) {
      await firstRead.promise;
      await choose(false);
    }
    const response = await runtimeFetch(input, init);
    if (String(input).includes("/sleep/sessions?")) {
      firstRead.resolve((await response.clone().json()).sessions.length);
    }
    return response;
  };
  expect(await other.load(signal())).toMatchObject({ reportsAllowed: false, sleep: [], dreams: [] });
  expect(await firstRead.promise).toBe(1);
});
it("tells of refused reports even if another part fails, but not for a superseded account", async () => {
  let refusals = 0;
  const refused = () => { refusals += 1; };
  const failClock: typeof fetch = async (input, init) => {
    if (String(input).includes("/sleep/circadian")) throw new TypeError("Clock transport unavailable");
    return runtimeFetch(input, init);
  };
  globalThis.fetch = failClock;
  await expect(client.load(signal(), refused)).rejects.toThrow("Clock transport unavailable");
  expect(refusals).toBe(0);
  selectAccount(1);
  const other = new SleepClient((await actualJson("/api/v1/auth/me") as { id: string }).id);
  await expect(other.load(signal(), refused)).rejects.toThrow("Clock transport unavailable");
  expect(refusals).toBe(2);
  globalThis.fetch = async (input, init) => {
    const response = await runtimeFetch(input, init);
    localStorage.setItem(SESSION_EPOCH_KEY, JSON.stringify({ id: crypto.randomUUID(), kind: "session" }));
    return response;
  };
  await expect(other.load(signal(), refused)).rejects.toThrow("Sleep journal account changed");
  expect(refusals).toBe(2);
});
it("keeps explicit zero and all declared stage/intent identities as reported data", async () => {
  const record = await client.startSleep("awake", signal());
  for (const stage of ["awake", "n1", "n2", "n3", "rem"] as const) await client.stage(record.session_id, stage, 0, signal());
  for (const intent of ["lucid_induction", "nightmare_relief", "creative_incubation"] as const) {
    const dream = await client.startDream(intent, signal()); await client.stopDream(dream.session_id, "", signal());
  }
  const next = await client.readSleep(record.session_id, signal());
  expect(next.total_deep_min).toBe(0); expect(next.total_rem_min).toBe(0); expect(next.stages_history).toHaveLength(5);
});

it("retains an actual response's unknown historical fields and event source without promoting origin", async () => {
  globalThis.fetch = async (input, init) => {
    const response = await runtimeFetch(input, init);
    if (!String(input).includes("/sleep/sessions?")) return response;
    const value = await response.json();
    value.sessions[0].measurement_source = "legacy_unknown"; value.sessions[0].archived_extra = { legacy: true };
    delete value.sessions[0].stages_history[0].measurement_source;
    return new Response(JSON.stringify(value), { status: response.status });
  };
  const next = await client.load(signal()); expect(next.sleep[0].measurement_source).toBe("legacy_unknown");
  expect(next.sleep[0].archived_extra).toEqual({ legacy: true }); expect(next.sleep[0].stages_history[0].measurement_source).toBeUndefined();
});
it("refuses duplicated actual list identities", async () => {
  globalThis.fetch = async (input, init) => {
    const response = await runtimeFetch(input, init); if (!String(input).includes("/sleep/dreams?")) return response;
    const value = await response.json(); value.sessions = [value.sessions[0], value.sessions[0]];
    return new Response(JSON.stringify(value), { status: response.status });
  };
  await expect(client.load(signal())).rejects.toThrow();
});
it("rejects malformed public inputs before they can append a reported event", async () => {
  const row = (await client.load(signal())).sleep[0];
  for (const minutes of [NaN, Infinity, -1, 1441]) await expect(client.stage(row.session_id, "n2", minutes, signal())).rejects.toThrow();
  await expect(client.stage(row.session_id, "unknown" as Stage, 0, signal())).rejects.toThrow();
  await expect(client.startSleep("unknown" as Stage, signal())).rejects.toThrow();
  await expect(client.startDream("unknown" as Intent, signal())).rejects.toThrow();
  await expect(client.recommend(1.5, signal())).rejects.toThrow(); await expect(client.recommend(24, signal())).rejects.toThrow();
  await expect(client.saveClock({ chronotype: "early", wake_time: "", sleep_time: "23:00" }, signal())).rejects.toThrow();
  await expect(client.saveClock({ chronotype: "early", wake_time: "07:00", sleep_time: "07:00" }, signal())).rejects.toThrow();
  await expect(client.stopDream("bad/id", "", signal())).rejects.toThrow();
  await expect(client.stopDream("missing", "🌙".repeat(8001), signal())).rejects.toThrow();
  await expect(client.readSleep("missing", signal())).rejects.toThrow();
  selectAccount(null); await expect(client.load(signal())).rejects.toThrow();
});
it("refuses a cancelled request and actual late data from a superseded account generation", async () => {
  const controller = new AbortController(); controller.abort(); await expect(client.load(controller.signal)).rejects.toThrow();
  globalThis.fetch = async (input, init) => { const response = await runtimeFetch(input, init); localStorage.setItem(SESSION_EPOCH_KEY, JSON.stringify({ id: crypto.randomUUID(), kind: "session" })); return response; };
  await expect(client.load(signal())).rejects.toThrow("Sleep journal account changed");
});
it("times out an actually unresponsive request without inventing an empty journal", async () => {
  globalThis.fetch = (input, init) => !String(input).includes("/sleep/sessions?") ? runtimeFetch(input, init) :
    new Promise<Response>((_resolve, reject) => init!.signal!.addEventListener("abort", () => reject(init!.signal!.reason), { once: true }));
  const start = Date.now(); await expect(client.load(signal())).rejects.toThrow();
  expect(Date.now() - start).toBeGreaterThanOrEqual(14_500);
});


/** Corrupt only a real server acknowledgement to prove that it cannot confirm a different intent. */
it.each(["create-sleep", "read-sleep", "stage", "stop-sleep", "clock", "create-dream", "stop-dream"] as const)(
  "refuses a mismatched actual acknowledgement for %s", async (kind) => {
    const row = await client.startSleep("n3", signal()), dream = await client.startDream("dream_recall", signal());
    globalThis.fetch = async (input, init) => {
      const response = await runtimeFetch(input, init), path = String(input).split("?")[0];
      const operation = kind === "create-sleep" ? "/sessions/start" : kind === "read-sleep" ? "/sessions/" + row.session_id :
        kind === "stage" ? "/sessions/" + row.session_id + "/stage" : kind === "stop-sleep" ? "/sessions/" + row.session_id + "/stop" :
        kind === "clock" ? "/circadian/profile" : kind === "create-dream" ? "/dreams/start" : "/dreams/" + dream.session_id + "/stop";
      if (!path.endsWith(operation)) return response;
      let value = await response.json();
      if (kind === "create-sleep") value.target_stage = "n1";
      else if (kind === "read-sleep") value.session_id = "wrong";
      else if (kind === "stage") value.stages_history = [];
      else if (kind === "stop-sleep") value.ended_at = null;
      else if (kind === "clock") value = null;
      else if (kind === "create-dream") value.protocol = "lucid_induction";
      else value.dream_report = "A different narrative";
      return new Response(JSON.stringify(value), { status: response.status });
    };
    const operation = kind === "create-sleep" ? client.startSleep("n3", signal()) : kind === "read-sleep" ? client.readSleep(row.session_id, signal()) :
      kind === "stage" ? client.stage(row.session_id, "n3", 1, signal()) : kind === "stop-sleep" ? client.stopSleep(row.session_id, signal()) :
      kind === "clock" ? client.saveClock({ chronotype: "intermediate", wake_time: "07:00", sleep_time: "23:00" }, signal()) :
      kind === "create-dream" ? client.startDream("dream_recall", signal()) : client.stopDream(dream.session_id, "An exact private report", signal());
    await expect(operation).rejects.toThrow();
  });
