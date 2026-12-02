// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Actual authenticated sleep journal operations

import { boundedAbortSignal, combineAbortSignals } from "../abort-signals";
import { authenticatedJson } from "../api";
import { sessionEpoch } from "../session-transition";
import { catalogue, clockInput, cue, dreamRecord, intentInput, numeric, profile, recordId, records, sleepRecord, stageInput, suggestion, text } from "./admission";
import type { ClockInput, DreamRecord, Intent, Overview, SleepRecord, Stage } from "./contracts";

/** Use the shared cookie/CSRF transport with the request lifetime and account generation. */
async function request(path: string, signal: AbortSignal, method = "GET", value?: unknown): Promise<unknown> {
    signal.throwIfAborted();
    const epoch = sessionEpoch(), bounded = boundedAbortSignal(signal, 15_000);
    const result = await authenticatedJson<unknown>(path, { method, signal: bounded, body: value === undefined ? undefined : JSON.stringify(value) });
    bounded.throwIfAborted();
    if (sessionEpoch() !== epoch) throw new Error("Sleep journal account changed");
    return result;
}

/** Consume all13 real recording operations; no synthetic success or automatic append retry. */
export class SleepClient {
  /** Actual cookie-session account supplied by the mounted authenticated page. */
  readonly account: string;
  /**
   * Bind requests to the account supplied by the actual authenticated page.
   * @param account Actual cookie-session account; responses must preserve its identity.
   */
  constructor(account: string) { this.account = account; }
  /** Read four actual owner/catalogue operations; null profile stays unsaved. */
  async load(signal: AbortSignal): Promise<Overview> {
    const controller = new AbortController();
    const { signal: bounded, disconnect } = combineAbortSignals(signal, controller.signal);
    const pending = [
      request("/api/v1/sleep/sessions?limit=100", bounded), request("/api/v1/sleep/dreams?limit=100", bounded),
      request("/api/v1/sleep/circadian", bounded), request("/api/v1/sleep/stages", bounded),
    ];
    try {
      const [s, d, p, c] = await Promise.all(pending);
      return { sleep: records(s, sleepRecord), dreams: records(d, dreamRecord), profile: profile(p, this.account), catalogue: catalogue(c) };
    } catch (error) {
      controller.abort(); await Promise.allSettled(pending); throw error;
    } finally {
      disconnect?.();
    }
  }
  /** Open a caller-reported stage document; this creates no audio player. */
  async startSleep(stage: Stage, signal: AbortSignal): Promise<SleepRecord> {
    const result = sleepRecord(await request(`/api/v1/sleep/sessions/start?target_stage=${stageInput(stage)}`, signal, "POST"));
    if (result.target_stage !== stage || result.ended_at !== null || result.measurement_source !== "user_report") throw new Error("Sleep creation unconfirmed");
    return result;
  }
  /** Read the exact selected owner document after an uncertain append. */
  async readSleep(id: string, signal: AbortSignal): Promise<SleepRecord> {
    const result = sleepRecord(await request(`/api/v1/sleep/sessions/${recordId(id)}`, signal));
    if (result.session_id !== id) throw new Error("Sleep record identity changed");
    return result;
  }
  /** Append only explicit finite minutes; uncertain acknowledgement must be read back. */
  async stage(id: string, stage: Stage, minutes: number, signal: AbortSignal): Promise<SleepRecord> {
    const value = { stage: stageInput(stage), duration_min: numeric(minutes, 0, 1440) };
    const result = sleepRecord(await request(`/api/v1/sleep/sessions/${recordId(id)}/stage`, signal, "POST", value));
    const last = result.stages_history.at(-1);
    if (result.session_id !== id || result.ended_at !== null || result.current_stage !== stage || last?.stage !== stage || last.duration_min !== minutes) throw new Error("Stage report unconfirmed");
    return result;
  }
  /** Complete the clicked reported document; identical repeat stop stays stable. */
  async stopSleep(id: string, signal: AbortSignal): Promise<SleepRecord> {
    const result = sleepRecord(await request(`/api/v1/sleep/sessions/${recordId(id)}/stop`, signal, "POST"));
    if (result.session_id !== id || result.ended_at === null) throw new Error("Sleep completion unconfirmed");
    return result;
  }
  /** Save declared HH:MM preferences and require an exact committed input echo. */
  async saveClock(value: ClockInput, signal: AbortSignal) {
    const input = clockInput(value), saved = profile(await request("/api/v1/sleep/circadian/profile", signal, "POST", input), this.account);
    if (!saved || saved.chronotype !== input.chronotype || saved.wake_time !== input.wake_time || saved.sleep_time !== input.sleep_time) throw new Error("Clock preferences unconfirmed");
    return saved;
  }
  /** Evaluate the exact deliberately selected civil-clock hour, including midnight. */
  async recommend(hour: number, signal: AbortSignal) {
    numeric(hour, 0, 23, true);
    return suggestion(await request(`/api/v1/sleep/circadian/recommend?hour=${hour}`, signal), hour);
  }
  /** Open a caller journal intent, preserving the historical catalogue identifier. */
  async startDream(intent: Intent, signal: AbortSignal): Promise<DreamRecord> {
    const result = dreamRecord(await request(`/api/v1/sleep/dreams/start?protocol=${intentInput(intent)}`, signal, "POST"));
    if (result.protocol !== intent || result.ended_at !== null || result.measurement_source !== "user_report") throw new Error("Dream creation unconfirmed");
    return result;
  }
  /** Record an explicit intention with an actual non-delivery receipt. */
  async cue(id: string, signal: AbortSignal) {
    return cue(await request(`/api/v1/sleep/dreams/${recordId(id)}/cue`, signal, "POST"), id);
  }
  /** Freeze the exact clicked narrative; completed reports cannot be replaced. */
  async stopDream(id: string, narrative: string, signal: AbortSignal): Promise<DreamRecord> {
    text(narrative);
    const result = dreamRecord(await request(`/api/v1/sleep/dreams/${recordId(id)}/stop`, signal, "POST", { dream_report: narrative }));
    if (result.session_id !== id || result.ended_at === null || result.dream_report !== narrative) throw new Error("Dream report unconfirmed");
    return result;
  }
}
