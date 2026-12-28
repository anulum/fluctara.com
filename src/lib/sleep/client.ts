// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Actual authenticated sleep journal operations

import { boundedAbortSignal, combineAbortSignals } from "../abort-signals";
import { API_REQUEST_TIMEOUT_MS } from "../api-request-deadline";
import { api, authenticatedFetch, authenticatedJson } from "../api";
import { BiometricChoiceRequired, rethrowBiometricRefusal } from "../privacy-choice";
import { refusalText } from "../failure-text";
import { LISTENING_ADMISSION_HEADER } from "../ambient/api";
import { sessionEpoch } from "../session-transition";
import {
  catalogue, clockInput, cue, dreamRecord, intentInput, numeric, object, profile,
  recordId, records, sleepAudioModeInput, sleepRecord, stageInput, suggestion, text,
  tmrCueInput, tmrGateDecision, tmrModeInput, tmrOverview, tmrPlanRecord,
} from "./admission";
import type {
  ClockInput, DreamRecord, Intent, Overview, RenderedSleepAudio, SleepAudioRenderInput,
  SleepRecord, Stage, TmrGateDecision, TmrGateEvaluateOptions, TmrOverview, TmrPlanCreateInput, TmrPlanRecord,
} from "./contracts";

/** Discard answers from a closed form or an account that has changed. */
function requireCurrent(signal: AbortSignal, epoch: string): void {
  signal.throwIfAborted();
  if (sessionEpoch() !== epoch) throw new Error("Sleep journal account changed");
}

/** Ask about the signed-in account without sending any journal data. */
async function mayReport(signal: AbortSignal): Promise<boolean> {
  signal.throwIfAborted();
  const epoch = sessionEpoch();
  const choice = await api.checkBiometricCollection();
  requireCurrent(signal, epoch);
  return choice.allowed === true;
}

/** Recheck the choice before sending a report and respect the server's final decision. */
async function request(
  path: string, signal: AbortSignal, method = "GET", value?: unknown, purpose?: "PUR-BIOMETRIC",
): Promise<unknown> {
  const epoch = sessionEpoch(), bounded = boundedAbortSignal(signal, API_REQUEST_TIMEOUT_MS);
  if (purpose && !await mayReport(bounded)) throw new BiometricChoiceRequired();
  requireCurrent(bounded, epoch);
  const result = await authenticatedJson<unknown>(path, {
    method, signal: bounded, body: value === undefined ? undefined : JSON.stringify(value),
  }).catch(rethrowBiometricRefusal);
  requireCurrent(bounded, epoch);
  return result;
}

/** Marks reports that the server keeps private; no answer of the server can equal it. */
const PRIVATE = Symbol("private reports");

/** Let the server decide on a read, which sends no report and so needs no question before it. */
async function readReports(
  reading: Promise<unknown>, signal: AbortSignal, onRefused: () => void,
): Promise<unknown> {
  const epoch = sessionEpoch();
  try {
    return await reading;
  } catch (error) {
    if (!(error instanceof BiometricChoiceRequired)) throw error;
    requireCurrent(signal, epoch);
    onRefused();
    return PRIVATE;
  }
}

/** Consume all 19 real sleep journal, audio synthesis, and TMR operations without fabricated success. */
export class SleepClient {
  /** Actual cookie-session account supplied by the mounted authenticated page. */
  readonly account: string;
  /**
   * Bind requests to the account supplied by the actual authenticated page.
   * @param account Actual cookie-session account; responses must preserve its identity.
   */
  constructor(account: string) { this.account = account; }
  /**
   * Keep the clock and stage catalogue available when the reports are private.
   *
   * @param signal Ends the waiting for every part.
   * @param onRefused Called as soon as the server refuses the reports, whatever the other parts do,
   * so that a page hides the reports it still shows.
   */
  async load(signal: AbortSignal, onRefused: () => void = () => undefined): Promise<Overview> {
    const controller = new AbortController();
    const { signal: bounded, disconnect } = combineAbortSignals(signal, controller.signal);
    const reports = [
      readReports(request("/api/v1/sleep/sessions?limit=100", bounded), bounded, onRefused),
      readReports(request("/api/v1/sleep/dreams?limit=100", bounded), bounded, onRefused),
    ];
    const settings = [
      request("/api/v1/sleep/circadian", bounded), request("/api/v1/sleep/stages", bounded),
    ];
    try {
      const [s, d, p, c] = await Promise.all([...reports, ...settings]);
      // The choice can end between the two reads: one refusal hides both.
      const reportsAllowed = s !== PRIVATE && d !== PRIVATE;
      return {
        reportsAllowed,
        sleep: reportsAllowed ? records(s, sleepRecord) : [],
        dreams: reportsAllowed ? records(d, dreamRecord) : [],
        profile: profile(p, this.account), catalogue: catalogue(c),
      };
    } catch (error) {
      // The reports may still answer, because a refusal matters even when another part fails.
      await Promise.allSettled(reports);
      controller.abort(); await Promise.allSettled(settings); throw error;
    } finally {
      disconnect?.();
    }
  }
  /** Open a caller-reported stage document; this creates no audio player. */
  async startSleep(stage: Stage, signal: AbortSignal): Promise<SleepRecord> {
    const result = sleepRecord(await request(`/api/v1/sleep/sessions/start?target_stage=${stageInput(stage)}`, signal, "POST", undefined, "PUR-BIOMETRIC"));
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
    const result = sleepRecord(await request(`/api/v1/sleep/sessions/${recordId(id)}/stage`, signal, "POST", value, "PUR-BIOMETRIC"));
    const last = result.stages_history.at(-1);
    if (result.session_id !== id || result.ended_at !== null || result.current_stage !== stage || last?.stage !== stage || last.duration_min !== minutes) throw new Error("Stage report unconfirmed");
    return result;
  }
  /** Complete the clicked reported document; identical repeat stop stays stable. */
  async stopSleep(id: string, signal: AbortSignal): Promise<SleepRecord> {
    const result = sleepRecord(await request(`/api/v1/sleep/sessions/${recordId(id)}/stop`, signal, "POST", undefined, "PUR-BIOMETRIC"));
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
    const result = dreamRecord(await request(`/api/v1/sleep/dreams/start?protocol=${intentInput(intent)}`, signal, "POST", undefined, "PUR-BIOMETRIC"));
    if (result.protocol !== intent || result.ended_at !== null || result.measurement_source !== "user_report") throw new Error("Dream creation unconfirmed");
    return result;
  }
  /** Record an explicit intention with an actual non-delivery receipt. */
  async cue(id: string, signal: AbortSignal) {
    return cue(await request(`/api/v1/sleep/dreams/${recordId(id)}/cue`, signal, "POST", undefined, "PUR-BIOMETRIC"), id);
  }
  /** Freeze the exact clicked narrative; completed reports cannot be replaced. */
  async stopDream(id: string, narrative: string, signal: AbortSignal): Promise<DreamRecord> {
    text(narrative);
    const result = dreamRecord(await request(`/api/v1/sleep/dreams/${recordId(id)}/stop`, signal, "POST", { dream_report: narrative }, "PUR-BIOMETRIC"));
    if (result.session_id !== id || result.ended_at === null || result.dream_report !== narrative) throw new Error("Dream report unconfirmed");
    return result;
  }
  /** Read caller-owned sealed 24-hour TMR plans, cue presets, and immutable safety bounds. */
  async loadTmr(signal: AbortSignal): Promise<TmrOverview> {
    return tmrOverview(await request("/api/v1/sleep/tmr/plans?limit=100", signal));
  }
  /** Create a sealed 24-hour TMR plan with default-OFF open-loop opt-in validation. */
  async createTmrPlan(input: TmrPlanCreateInput, signal: AbortSignal): Promise<TmrPlanRecord> {
    const label = text(input.learning_label, 160).trim();
    if (!label) throw new Error("Invalid sleep journal response");
    const cueId = tmrCueInput(input.cue_id), mode = tmrModeInput(input.mode);
    if (mode === "open_loop" && (!input.open_loop_opt_in || !input.open_loop_warning_acknowledged)) {
      throw new Error("Open-loop TMR requires explicit opt-in and warning acknowledgement");
    }
    const created = tmrPlanRecord(await request("/api/v1/sleep/tmr/plans", signal, "POST", {
      cue_id: cueId,
      learning_label: label,
      mode,
      open_loop_opt_in: mode === "open_loop" ? input.open_loop_opt_in : false,
      open_loop_warning_acknowledged: mode === "open_loop" ? input.open_loop_warning_acknowledged : false,
    }));
    if (created.cue_id !== cueId || created.mode !== mode) throw new Error("TMR plan creation unconfirmed");
    return created;
  }
  /** Evaluate causal EEG/IMU telemetry against the stateful per-plan N2/N3 arousal-veto gate. */
  async evaluateTmrGate(
    planId: string,
    eegUv: number[],
    signal: AbortSignal,
    options?: number[] | TmrGateEvaluateOptions,
  ): Promise<TmrGateDecision> {
    const normalized: TmrGateEvaluateOptions = Array.isArray(options) ? { imuDeltaG: options } : (options ?? {});
    const body: Record<string, unknown> = { eeg_uv: eegUv };
    if (normalized.imuDeltaG !== undefined) body.imu_delta_g = normalized.imuDeltaG;
    if (normalized.sampleRateHz !== undefined) body.sample_rate_hz = numeric(normalized.sampleRateHz, 64, 1024);
    if (normalized.resetGate !== undefined) body.reset_gate = Boolean(normalized.resetGate);
    return tmrGateDecision(
      await request(`/api/v1/sleep/tmr/plans/${recordId(planId)}/evaluate-gate`, signal, "POST", body),
      planId,
    );
  }
  /** Append a sealed-at-rest morning recall log to an owned TMR plan. */
  async logTmrRecall(
    planId: string,
    recallNotes: string,
    confidenceRating: number,
    sleepDisrupted: boolean,
    signal: AbortSignal,
  ): Promise<TmrPlanRecord> {
    text(recallNotes, 8000);
    numeric(confidenceRating, 1, 5, true);
    const updated = tmrPlanRecord(
      await request(`/api/v1/sleep/tmr/plans/${recordId(planId)}/recall`, signal, "POST", {
        recall_notes: recallNotes,
        confidence_rating: confidenceRating,
        sleep_disrupted: sleepDisrupted,
      }, "PUR-BIOMETRIC"),
    );
    if (updated.plan_id !== planId) throw new Error("TMR recall unconfirmed");
    return updated;
  }
  /** Erase an owned TMR plan and all of its sealed morning recall logs. */
  async deleteTmrPlan(planId: string, signal: AbortSignal): Promise<void> {
    const result = object(await request(`/api/v1/sleep/tmr/plans/${recordId(planId)}`, signal, "DELETE"));
    if (result.plan_id !== planId || result.deleted !== true) throw new Error("TMR deletion unconfirmed");
  }
  /** Render a bounded sleep-audio WAV slice or safety-capped TMR cue with strict media & metadata checks. */
  async renderSleepAudio(
    input: SleepAudioRenderInput,
    signal: AbortSignal,
    admissionId?: string,
  ): Promise<RenderedSleepAudio> {
    signal.throwIfAborted();
    if (input.session_type === "tmr_cue") {
      tmrCueInput(input.cue_id ?? "soft_chime_c4");
      if (input.cue_context === "gated_sleep" || input.cue_context === "open_loop_sleep") {
        if (!input.plan_id) throw new Error("Overnight TMR cue delivery requires a saved plan identifier");
        recordId(input.plan_id);
      }
      if (input.cue_context === "open_loop_sleep" && (!input.open_loop_opt_in || !input.open_loop_warning_acknowledged)) {
        throw new Error("Open-loop sleep cueing requires explicit opt-in and warning acknowledgement");
      }
    } else {
      sleepAudioModeInput(input.session_type);
    }
    const epoch = sessionEpoch(), bounded = boundedAbortSignal(signal, API_REQUEST_TIMEOUT_MS);
    const headers: Record<string, string> = {};
    if (admissionId) headers[LISTENING_ADMISSION_HEADER] = admissionId;
    const response = await authenticatedFetch("/api/v1/sleep/audio/render", {
      method: "POST",
      signal: bounded,
      headers,
      body: JSON.stringify(input),
    });
    bounded.throwIfAborted();
    if (sessionEpoch() !== epoch) throw new Error("Sleep journal account changed");
    if (!response.ok) throw new Error(`The sleep audio could not be rendered. ${refusalText(response.status)}`);

    const contentType = (response.headers.get("content-type") ?? "").trim().toLowerCase();
    if (!contentType.startsWith("audio/wav")) {
      throw new Error("Sleep audio response missing audio/wav content type");
    }
    const evidenceHeader = (response.headers.get("x-fluctara-sleep-evidence-class") ?? "").trim();
    if (!evidenceHeader) {
      throw new Error("Sleep audio response missing provenance evidence header");
    }
    const peakHeader = (response.headers.get("x-fluctara-sleep-peak-dbfs") ?? "").trim();
    const parsedPeak = Number(peakHeader);
    if (!peakHeader || !Number.isFinite(parsedPeak) || parsedPeak > 0) {
      throw new Error("Sleep audio response missing valid peak dBFS header");
    }
    const sliceHeader = (response.headers.get("x-fluctara-sleep-slice-seconds") ?? "").trim();
    const parsedSlice = Number(sliceHeader);
    if (!sliceHeader || !Number.isFinite(parsedSlice) || parsedSlice <= 0 || parsedSlice > 60) {
      throw new Error("Sleep audio response missing valid slice duration header");
    }

    const bytes = new Uint8Array(await response.arrayBuffer());
    bounded.throwIfAborted();
    if (sessionEpoch() !== epoch) throw new Error("Sleep journal account changed");
    const isRiffWave = bytes.byteLength >= 44
      && bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46
      && bytes[8] === 0x57 && bytes[9] === 0x41 && bytes[10] === 0x56 && bytes[11] === 0x45;
    if (!isRiffWave) {
      throw new Error("Sleep audio response did not contain a valid RIFF/WAVE header");
    }
    return {
      blob: new Blob([bytes], { type: "audio/wav" }),
      evidenceClass: evidenceHeader,
      peakDbfs: peakHeader,
      sliceSeconds: parsedSlice,
    };
  }
}
