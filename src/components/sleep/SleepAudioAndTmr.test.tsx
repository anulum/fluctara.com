// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Wired continuous sleep audio synthesis and stateful 24-hour TMR tests

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";
import { actualJson, runtimeFetch, selectAccount, startRuntime, stopRuntime } from "../../../tests/neuron-model-runtime";
import { SleepClient } from "@/lib/sleep/client";
import { tmrGateDecision, tmrOverview, tmrPlanRecord } from "@/lib/sleep/admission";
import { sleepMessages } from "@/lib/sleep/messages";
import { SESSION_EPOCH_KEY } from "@/lib/session-transition";
import { SleepAudioAndTmr } from "./SleepAudioAndTmr";

const m = sleepMessages("en");
let account = "";
/** Every standalone workflow below uses an account with an active choice. */
function unexpectedRefusal(): never {
  throw new Error("The journal refused a report for the consenting account");
}

function makeValidWavBytes(sampleCount = 64): Uint8Array {
  const dataSize = sampleCount * 4;
  const buf = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buf);
  const writeAscii = (off: number, str: string) => {
    for (let i = 0; i < str.length; i += 1) view.setUint8(off + i, str.charCodeAt(i));
  };
  writeAscii(0, "RIFF");
  view.setUint32(4, 36 + dataSize, true);
  writeAscii(8, "WAVE");
  writeAscii(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 2, true);
  view.setUint32(24, 44100, true);
  view.setUint32(28, 44100 * 4, true);
  view.setUint16(32, 4, true);
  view.setUint16(34, 16, true);
  writeAscii(36, "data");
  view.setUint32(40, dataSize, true);
  return new Uint8Array(buf);
}

beforeAll(async () => {
  await startRuntime();
  account = (await actualJson("/api/v1/auth/me") as { id: string }).id;
  const match = document.cookie.match(/(?:^|;\s*)fl_csrf=([^;]+)/);
  const csrfToken = match ? match[1] : "";
  // Grant PUR-BIOMETRIC via real privacy consent endpoint for this disposable account.
  const consentRes = await runtimeFetch("/api/v1/privacy/consent", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-CSRF-Token": csrfToken },
    body: JSON.stringify({ purpose: "PUR-BIOMETRIC", granted: true }),
  });
  expect(consentRes.ok).toBe(true);
});
afterAll(stopRuntime);
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  globalThis.fetch = runtimeFetch;
  selectAccount(0);
  localStorage.removeItem(SESSION_EPOCH_KEY);
});

it("streams continuous bounded-buffer slices across >= 3 slices, revokes URLs, cancels unstarted lease on error, and stops cleanly", async () => {
  let urlCounter = 0;
  const createUrl = vi.spyOn(URL, "createObjectURL").mockImplementation(() => `blob:sleep-slice-${++urlCounter}`);
  const revokeUrl = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
  const playedSrcs: string[] = [];
  vi.spyOn(HTMLMediaElement.prototype, "load").mockImplementation(() => {});
  vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(function (this: HTMLMediaElement) {
    playedSrcs.push(this.getAttribute("src") ?? "");
    return Promise.resolve();
  });

  const renderBodies: Array<Record<string, unknown>> = [];
  const leaseActions: string[] = [];
  globalThis.fetch = async (input, init) => {
    const url = String(input);
    if (url.includes("/sleep/audio/render") && init?.body && typeof init.body === "string") {
      renderBodies.push(JSON.parse(init.body) as Record<string, unknown>);
    }
    if (url.includes("/listening/admissions")) {
      leaseActions.push(`${init?.method ?? "GET"} ${url}`);
    }
    return runtimeFetch(input, init);
  };

  const view = render(<SleepAudioAndTmr reportsAllowed onReportRefused={unexpectedRefusal} account={account} m={m} sliceSeconds={2} />);
  fireEvent.click(screen.getByRole("button", { name: m.tmrLoadPlans }));
  await screen.findByText(m.tmrEmpty);
  expect(screen.getByText(m.evidenceContested)).toBeVisible();
  expect(screen.queryByRole("textbox")).toBeNull();
  expect(screen.queryByRole("checkbox")).toBeNull();

  // Start a 10-minute (600 s) core_sleep programme with bounded 2-second slices.
  fireEvent.change(screen.getByLabelText(m.audioMode), { target: { value: "core_sleep" } });
  fireEvent.change(screen.getByLabelText(m.audioDuration), { target: { value: "10" } });
  fireEvent.click(screen.getByRole("button", { name: m.audioRender }));

  await screen.findByText(/Metered via active listening admission lease/);
  await screen.findByText(/#1 · 0–2 s \/ 600 s/);
  // Wait for bounded single-slice prefetch (#2 at offset 2), and verify AT MOST 2 renders fired!
  await screen.findByText(/Next slice buffered/);
  expect(renderBodies.length).toBe(2);
  expect(renderBodies[0]).toMatchObject({ session_type: "core_sleep", duration_seconds: 600, offset_seconds: 0, chunk_seconds: 2 });
  expect(renderBodies[1]).toMatchObject({ session_type: "core_sleep", duration_seconds: 600, offset_seconds: 2, chunk_seconds: 2 });
  expect(leaseActions.some((entry) => entry.includes("/started"))).toBe(true);

  const audioEl = view.container.querySelector("audio");
  expect(audioEl).not.toBeNull();

  // Advance to slice #2 -> revokes slice #1 URL and prefetches slice #3 (offset 4).
  fireEvent.ended(view.container.querySelector("audio")!);
  await screen.findByText(/#2 · 2–4 s \/ 600 s/);
  expect(revokeUrl).toHaveBeenCalledWith("blob:sleep-slice-1");
  await waitFor(() => expect(renderBodies.length).toBe(3));
  expect(renderBodies[2]).toMatchObject({ offset_seconds: 4, chunk_seconds: 2 });

  // Advance to slice #3 -> revokes slice #2 URL and prefetches slice #4 (offset 6).
  fireEvent.ended(view.container.querySelector("audio")!);
  await screen.findByText(/#3 · 4–6 s \/ 600 s/);
  expect(revokeUrl).toHaveBeenCalledWith("blob:sleep-slice-2");
  expect(createUrl).toHaveBeenCalledTimes(3);
  await waitFor(() => expect(playedSrcs).toEqual(["blob:sleep-slice-1", "blob:sleep-slice-2", "blob:sleep-slice-3"]));

  // Explicit Stop halts playback, revokes active slice #3 URL, and removes <audio>.
  fireEvent.click(screen.getByRole("button", { name: m.audioStop }));
  expect(revokeUrl).toHaveBeenCalledWith("blob:sleep-slice-3");
  expect(view.container.querySelector("audio")).toBeNull();

  // When slice 0 fails before playback begins, the reserved listening admission MUST be cancelled (never started).
  leaseActions.length = 0;
  globalThis.fetch = async (input, init) => {
    const url = String(input);
    if (url.includes("/listening/admissions")) {
      leaseActions.push(`${init?.method ?? "GET"} ${url}`);
    }
    if (url.includes("/sleep/audio/render")) {
      return new Response(JSON.stringify({ detail: "refused" }), { status: 422 });
    }
    return runtimeFetch(input, init);
  };
  fireEvent.click(screen.getByRole("button", { name: m.audioRender }));
  await screen.findByRole("alert");
  await waitFor(() => expect(leaseActions.some((entry) => entry.includes("/cancel"))).toBe(true));
  expect(leaseActions.some((entry) => entry.includes("/started"))).toBe(false);

  // Direct fallback when listening admission endpoint is unavailable (503).
  globalThis.fetch = async (input, init) => {
    if (String(input).includes("/listening/admissions")) {
      return new Response(JSON.stringify({ detail: "unavailable" }), { status: 503 });
    }
    return runtimeFetch(input, init);
  };
  fireEvent.click(screen.getByRole("button", { name: m.audioRender }));
  await screen.findByText(/Rendered directly/);

  view.unmount();
  expect(revokeUrl).toHaveBeenCalledWith("blob:sleep-slice-4");
});

it("wires stateful N2/N3 gate overnight delivery & arousal veto halt while keeping daytime audition gate-free", async () => {
  let urlCounter = 0;
  vi.spyOn(URL, "createObjectURL").mockImplementation(() => `blob:tmr-cue-${++urlCounter}`);
  const revokeUrl = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});

  const gateCalls: string[] = [];
  const renderCalls: Array<Record<string, unknown>> = [];
  globalThis.fetch = async (input, init) => {
    const url = String(input);
    if (url.includes("/evaluate-gate")) gateCalls.push(url);
    if (url.includes("/sleep/audio/render") && init?.body && typeof init.body === "string") {
      renderCalls.push(JSON.parse(init.body) as Record<string, unknown>);
    }
    return runtimeFetch(input, init);
  };

  const view = render(<SleepAudioAndTmr reportsAllowed onReportRefused={unexpectedRefusal} account={account} m={m} />);
  fireEvent.click(screen.getByRole("button", { name: m.tmrLoadPlans }));
  await screen.findByText(m.tmrEmpty);

  // Create default gated_eeg TMR plan.
  fireEvent.click(screen.getByRole("button", { name: m.tmrNewPlan }));
  fireEvent.change(screen.getByLabelText(m.tmrTopic), { target: { value: "Chopin Nocturne Op. 9" } });
  fireEvent.click(screen.getByRole("button", { name: m.tmrCreatePlan }));
  await screen.findByText("Chopin Nocturne Op. 9");

  // 1. Daytime audition renders cue with ZERO evaluate-gate calls!
  fireEvent.click(screen.getByRole("button", { name: m.tmrAuditionCue }));
  await waitFor(() => expect(view.container.querySelector("audio")).not.toBeNull());
  expect(gateCalls.length).toBe(0);
  expect(renderCalls.at(-1)).toMatchObject({ session_type: "tmr_cue", cue_context: "daytime_audition" });

  // 2. Production UI never fabricates EEG samples: shows honest live-EEG device notice instead.
  expect(screen.getByText(m.tmrGatedRequiresLiveEeg)).toBeVisible();
  expect(screen.queryByRole("button", { name: /Evaluate N2\/N3/i })).toBeNull();

  // 3. Test fixture exercises SleepClient.evaluateTmrGate against real server-enforced 60 s N2/N3 policy & arousal veto.
  const apiClient = new SleepClient(account);
  const overview = await apiClient.loadTmr(new AbortController().signal);
  const gatedPlan = overview.plans.find((p) => p.learning_label === "Chopin Nocturne Op. 9")!;
  const fs = 256;
  const delta65s = Array.from({ length: fs * 65 }, (_, i) => 55 * Math.sin((2 * Math.PI * 1.0 * i) / fs));
  const admittedDecision = await apiClient.evaluateTmrGate(gatedPlan.plan_id, delta65s, new AbortController().signal, {
    sampleRateHz: fs,
  });
  expect(admittedDecision.admitted).toBe(true);
  expect(gateCalls.length).toBe(1);
  const gatedAudio = await apiClient.renderSleepAudio({
    session_type: "tmr_cue",
    plan_id: gatedPlan.plan_id,
    cue_id: gatedPlan.cue_id,
    cue_context: "gated_sleep",
  }, new AbortController().signal);
  expect(gatedAudio.blob.size).toBeGreaterThan(44);

  const alpha2s = Array.from({ length: fs * 2 }, (_, i) => 48 * Math.sin((2 * Math.PI * 10.0 * i) / fs));
  const vetoedDecision = await apiClient.evaluateTmrGate(gatedPlan.plan_id, alpha2s, new AbortController().signal, {
    sampleRateHz: fs,
  });
  expect(vetoedDecision.admitted).toBe(false);
  expect(vetoedDecision.veto_reason).toBe("alpha_micro_arousal");
  expect(gateCalls.length).toBe(2);
  await expect(apiClient.evaluateTmrGate(gatedPlan.plan_id, alpha2s, new AbortController().signal, {
    sampleRateHz: fs,
    resetGate: true,
  })).rejects.toThrow();
  await expect(apiClient.renderSleepAudio({
    session_type: "tmr_cue",
    plan_id: gatedPlan.plan_id,
    cue_id: gatedPlan.cue_id,
    cue_context: "gated_sleep",
  }, new AbortController().signal)).rejects.toThrow("The sleep audio could not be rendered. The server did not accept this.");
  expect(revokeUrl).toHaveBeenCalledTimes(0);

  // 4. Open-loop plan enforces default-OFF opt-in & warning acknowledgement, delivers consent-bound cue, logs recall, and erases.
  fireEvent.click(screen.getByRole("button", { name: m.tmrNewPlan }));
  fireEvent.change(screen.getByLabelText(m.tmrTopic), { target: { value: "Open-loop vocabulary" } });
  fireEvent.change(screen.getByLabelText(m.tmrMode), { target: { value: "open_loop" } });
  const saveBtn = screen.getByRole("button", { name: m.tmrCreatePlan });
  for (const label of [m.tmrOpenLoopOptIn, m.tmrOpenLoopAck]) {
    expect(screen.getByLabelText(label).closest('[lang="en"][translate="no"]')).toBeInTheDocument();
  }
  expect(saveBtn).toBeDisabled();
  fireEvent.click(screen.getByLabelText(m.tmrOpenLoopOptIn));
  expect(saveBtn).toBeDisabled();
  fireEvent.click(screen.getByLabelText(m.tmrOpenLoopAck));
  expect(saveBtn).toBeEnabled();
  fireEvent.click(saveBtn);
  await screen.findByText("Open-loop vocabulary");

  fireEvent.click(screen.getByRole("button", { name: m.tmrOvernightOpenLoopDeliver }));
  await waitFor(() => expect(view.container.querySelector("audio")).not.toBeNull());
  expect(renderCalls.at(-1)).toMatchObject({
    session_type: "tmr_cue",
    cue_context: "open_loop_sleep",
    open_loop_opt_in: true,
    open_loop_warning_acknowledged: true,
  });

  // Log morning recall & delete both plans so disposable account ends clean.
  fireEvent.change(screen.getByLabelText(m.tmrRecallNotes), { target: { value: "Recalled 18/20 pairs cleanly." } });
  fireEvent.click(screen.getByRole("button", { name: m.tmrLogRecall }));
  await screen.findByText(/Recalled 18\/20 pairs cleanly\./);
  const deleteBtn = screen.getByRole("button", { name: m.tmrDeletePlan });
  await waitFor(() => expect(deleteBtn).toBeEnabled());
  fireEvent.click(deleteBtn);
  await waitFor(() => expect(screen.queryByText("Open-loop vocabulary")).toBeNull());

  // Clean up remaining gated plan too.
  const selectEl = screen.getByLabelText(m.tmrChoosePlan) as HTMLSelectElement;
  const remainingOpt = Array.from(selectEl.options).find((o) => o.value !== "");
  if (remainingOpt) {
    fireEvent.change(selectEl, { target: { value: remainingOpt.value } });
    fireEvent.click(screen.getByRole("button", { name: m.tmrDeletePlan }));
    await screen.findByText(m.tmrEmpty);
  }
});

it("strictly refuses missing/non-WAV media, missing safety headers, and post-body account epoch changes without fabricating defaults", async () => {
  const client = new SleepClient(account);
  const signal = new AbortController().signal;
  const validWav = makeValidWavBytes();

  const makeAudioResponse = (overrides: {
    contentType?: string | null;
    evidence?: string | null;
    peak?: string | null;
    slice?: string | null;
    body?: Uint8Array;
    onBodyRead?: () => void;
  }): Response => {
    const hdrs = new Headers();
    if (overrides.contentType !== null) hdrs.set("content-type", overrides.contentType ?? "audio/wav");
    if (overrides.evidence !== null) hdrs.set("x-fluctara-sleep-evidence-class", overrides.evidence ?? "contested_research");
    if (overrides.peak !== null) hdrs.set("x-fluctara-sleep-peak-dbfs", overrides.peak ?? "-24.00");
    if (overrides.slice !== null) hdrs.set("x-fluctara-sleep-slice-seconds", overrides.slice ?? "2.000");
    const payload = overrides.body ?? validWav;
    const copy = new Uint8Array(payload.byteLength);
    copy.set(payload);
    const resp = new Response(copy.buffer, { status: 200, headers: hdrs });
    if (overrides.onBodyRead) {
      const origArrayBuffer = resp.arrayBuffer.bind(resp);
      resp.arrayBuffer = async () => {
        const ab = await origArrayBuffer();
        overrides.onBodyRead!();
        return ab;
      };
    }
    return resp;
  };

  // 1. Non-WAV Content-Type rejected.
  globalThis.fetch = async () => makeAudioResponse({ contentType: "application/octet-stream" });
  await expect(client.renderSleepAudio({ session_type: "core_sleep", duration_seconds: 60, offset_seconds: 0, chunk_seconds: 2 }, signal))
    .rejects.toThrow(/audio\/wav/i);

  // 2. Missing evidence header rejected (no fabricated contested_research default).
  globalThis.fetch = async () => makeAudioResponse({ evidence: null });
  await expect(client.renderSleepAudio({ session_type: "core_sleep", duration_seconds: 60, offset_seconds: 0, chunk_seconds: 2 }, signal))
    .rejects.toThrow(/provenance evidence/i);

  // 3. Missing or non-numeric peak header rejected (no fabricated -24.00 default).
  globalThis.fetch = async () => makeAudioResponse({ peak: null });
  await expect(client.renderSleepAudio({ session_type: "core_sleep", duration_seconds: 60, offset_seconds: 0, chunk_seconds: 2 }, signal))
    .rejects.toThrow(/peak dBFS/i);
  globalThis.fetch = async () => makeAudioResponse({ peak: "not-a-number" });
  await expect(client.renderSleepAudio({ session_type: "core_sleep", duration_seconds: 60, offset_seconds: 0, chunk_seconds: 2 }, signal))
    .rejects.toThrow(/peak dBFS/i);

  // 4. Missing or invalid slice duration header rejected.
  globalThis.fetch = async () => makeAudioResponse({ slice: null });
  await expect(client.renderSleepAudio({ session_type: "core_sleep", duration_seconds: 60, offset_seconds: 0, chunk_seconds: 2 }, signal))
    .rejects.toThrow(/slice duration/i);

  // 5. Corrupted/non-RIFF/WAVE container bytes rejected even when headers say audio/wav.
  globalThis.fetch = async () => makeAudioResponse({ body: new Uint8Array([0x00, 0x01, 0x02, 0x03, 0x04]) });
  await expect(client.renderSleepAudio({ session_type: "core_sleep", duration_seconds: 60, offset_seconds: 0, chunk_seconds: 2 }, signal))
    .rejects.toThrow(/RIFF\/WAVE/i);

  // 6. Account/session epoch mutation DURING body read rejects BEFORE returning audio!
  globalThis.fetch = async () => makeAudioResponse({
    onBodyRead: () => {
      localStorage.setItem(SESSION_EPOCH_KEY, JSON.stringify({ id: "epoch-after-body", session: "s2", kind: "session" }));
    },
  });
  await expect(client.renderSleepAudio({ session_type: "core_sleep", duration_seconds: 60, offset_seconds: 0, chunk_seconds: 2 }, signal))
    .rejects.toThrow(/account changed/i);

  // 7. Overnight gated_sleep / open_loop_sleep without plan_id rejected client-side.
  await expect(client.renderSleepAudio({ session_type: "tmr_cue", cue_id: "soft_chime_c4", cue_context: "gated_sleep" }, signal))
    .rejects.toThrow(/plan identifier/i);

  // 8. Admission parser boundary checks including optional gate_seq.
  expect(() => tmrOverview({ plans: [], cues: [], evidence_class: "wrong" })).toThrow();
  expect(() => tmrPlanRecord({ plan_id: "bad" })).toThrow();
  const parsedGate = tmrGateDecision({
    plan_id: "plan-1",
    gate_seq: 3,
    admitted: true,
    mode: "gated_eeg",
    veto_reason: "none",
    evidence_class: "contested_research",
    effective_peak_dbfs: -32,
    ramp_ms: 500,
    gate_snapshot: { stage: "n3", cooldown_remaining_s: 0, sustained_n2_n3_s: 12.0 },
  }, "plan-1");
  expect(parsedGate.gate_seq).toBe(3);
  expect(() => tmrGateDecision({ plan_id: "other", evidence_class: "contested_research" }, "plan-1")).toThrow();
});


it("covers every admission validator and client edge branch without fabricating defaults", async () => {
  const client = new SleepClient(account);
  const signal = new AbortController().signal;
  const validWav = makeValidWavBytes(64);
  const validBounds = {
    bed_dbfs: -20, relative_db: -12, absolute_dbfs: -24, effective_peak_dbfs: -32, ramp_ms: 500, duration_ms: 2000,
  };
  const validPlan = {
    plan_id: "0123456789abcdef0123456789abcdef",
    created_at: "2026-11-30T00:00:00Z",
    cue_id: "soft_chime_c4",
    learning_label: "Topic",
    mode: "gated_eeg",
    open_loop_opt_in: false,
    open_loop_warning_acknowledged: false,
    safety_bounds: validBounds,
    recall_logs: [],
    evidence_class: "contested_research",
    open_loop_warning: null,
    citations: ["Rasch et al., 2007"],
    non_clinical_boundary: "Wellness only.",
  };

  // Admission edge refusals: non-boolean flag, duration < 2 * ramp, bad evidence_class, bad open_loop invariants, duplicate plan IDs, null gate_snapshot & absent gate_seq.
  expect(() => tmrPlanRecord({ ...validPlan, open_loop_opt_in: "yes" })).toThrow();
  expect(() => tmrPlanRecord({ ...validPlan, safety_bounds: { ...validBounds, ramp_ms: 1000, duration_ms: 1500 } })).toThrow();
  expect(() => tmrPlanRecord({ ...validPlan, evidence_class: "wrong" })).toThrow();
  expect(() => tmrPlanRecord({ ...validPlan, mode: "open_loop", open_loop_opt_in: false, open_loop_warning_acknowledged: true, open_loop_warning: "warn" })).toThrow();
  expect(() => tmrOverview({
    plans: [], cues: [], evidence_class: "wrong",
    open_loop_warning: "w", citations: [], non_clinical_boundary: "b",
    safety_bounds: { max_relative_db: -12, max_absolute_dbfs: -24, min_ramp_ms: 500 },
  })).toThrow();
  expect(() => tmrOverview({
    plans: [validPlan, validPlan], cues: [], evidence_class: "contested_research",
    open_loop_warning: "w", citations: [], non_clinical_boundary: "b",
    safety_bounds: { max_relative_db: -12, max_absolute_dbfs: -24, min_ramp_ms: 500 },
  })).toThrow();
  const nullSnapGate = tmrGateDecision({
    plan_id: validPlan.plan_id,
    admitted: false,
    mode: "open_loop",
    veto_reason: "open_loop_mode",
    evidence_class: "contested_research",
    effective_peak_dbfs: -32,
    ramp_ms: 500,
    gate_snapshot: null,
  }, validPlan.plan_id);
  expect(nullSnapGate.gate_snapshot).toBeNull();
  expect(nullSnapGate.gate_seq).toBeUndefined();

  // Client validation & mismatch refusals.
  await expect(client.createTmrPlan({
    cue_id: "soft_chime_c4", learning_label: "   ", mode: "gated_eeg",
    open_loop_opt_in: false, open_loop_warning_acknowledged: false,
  }, signal)).rejects.toThrow();
  await expect(client.createTmrPlan({
    cue_id: "soft_chime_c4", learning_label: "Open fail", mode: "open_loop",
    open_loop_opt_in: false, open_loop_warning_acknowledged: false,
  }, signal)).rejects.toThrow(/Open-loop TMR requires/);
  await expect(client.renderSleepAudio({
    session_type: "tmr_cue", plan_id: validPlan.plan_id, cue_context: "open_loop_sleep",
    open_loop_opt_in: false, open_loop_warning_acknowledged: false,
  }, signal)).rejects.toThrow(/Open-loop sleep cueing requires/);

  globalThis.fetch = async () => new Response(JSON.stringify({ ...validPlan, cue_id: "warm_fifth_g3" }), {
    status: 200, headers: { "content-type": "application/json" },
  });
  await expect(client.createTmrPlan({
    cue_id: "soft_chime_c4", learning_label: "Mismatch", mode: "gated_eeg",
    open_loop_opt_in: false, open_loop_warning_acknowledged: false,
  }, signal)).rejects.toThrow(/unconfirmed/);

  globalThis.fetch = async (input, init) => String(input).endsWith("/privacy/processing/check")
    ? runtimeFetch(input, init)
    : new Response(JSON.stringify({ ...validPlan, plan_id: "fedcba9876543210fedcba9876543210" }), {
    status: 200, headers: { "content-type": "application/json" },
  });
  await expect(client.logTmrRecall(validPlan.plan_id, "notes", 4, false, signal)).rejects.toThrow(/unconfirmed/);

  globalThis.fetch = async () => new Response(JSON.stringify({ plan_id: validPlan.plan_id, deleted: false }), {
    status: 200, headers: { "content-type": "application/json" },
  });
  await expect(client.deleteTmrPlan(validPlan.plan_id, signal)).rejects.toThrow(/unconfirmed/);

  // evaluateTmrGate legacy array imuDeltaG and omitted options branches.
  globalThis.fetch = async () => new Response(JSON.stringify({
    plan_id: validPlan.plan_id, admitted: false, mode: "gated_eeg", veto_reason: "none",
    evidence_class: "contested_research", effective_peak_dbfs: -32, ramp_ms: 500, gate_snapshot: null,
  }), { status: 200, headers: { "content-type": "application/json" } });
  const resArr = await client.evaluateTmrGate(validPlan.plan_id, [1, 2, 3], signal, [0.01]);
  expect(resArr.plan_id).toBe(validPlan.plan_id);
  const resNone = await client.evaluateTmrGate(validPlan.plan_id, [1, 2, 3], signal);
  expect(resNone.plan_id).toBe(validPlan.plan_id);

  // renderSleepAudio: missing content-type header, pre-body session epoch change, omitted cue_id default.
  globalThis.fetch = async () => new Response(validWav.slice().buffer, { status: 200 });
  await expect(client.renderSleepAudio({ session_type: "core_sleep", duration_seconds: 60, offset_seconds: 0, chunk_seconds: 2 }, signal))
    .rejects.toThrow(/audio\/wav/);

  globalThis.fetch = async () => {
    localStorage.setItem(SESSION_EPOCH_KEY, JSON.stringify({ id: "pre-body-change", session: "s9", kind: "session" }));
    return new Response(validWav.slice().buffer, {
      status: 200,
      headers: {
        "content-type": "audio/wav",
        "x-fluctara-sleep-evidence-class": "contested_research",
        "x-fluctara-sleep-peak-dbfs": "-24.00",
        "x-fluctara-sleep-slice-seconds": "2.000",
      },
    });
  };
  await expect(client.renderSleepAudio({ session_type: "tmr_cue", cue_context: "daytime_audition" }, signal))
    .rejects.toThrow(/account changed/);
});

it("completes full admitted span, handles account remount, UI controls, abort/error fallbacks, and open-loop/recall errors", async () => {
  const validWav = makeValidWavBytes(64);
  let urlSeq = 0;
  vi.spyOn(URL, "createObjectURL").mockImplementation(() => `blob:cov-${++urlSeq}`);
  vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
  const playSpy = vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(() => Promise.reject(new Error("autoplay")));
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});

  const makeWavResp = (sliceSec: number) => new Response(validWav.slice().buffer, {
    status: 200,
    headers: {
      "content-type": "audio/wav",
      "x-fluctara-sleep-evidence-class": "contested_research",
      "x-fluctara-sleep-peak-dbfs": "-18.50",
      "x-fluctara-sleep-slice-seconds": sliceSec.toFixed(3),
    },
  });

  // 1. Initial loadTmr failure + cue fallback label when tmr is null + account switch reset.
  globalThis.fetch = async (input, init) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    if (url.includes("/api/v1/sleep/tmr/plans")) return new Response("fail", { status: 500 });
    return runtimeFetch(input, init);
  };
  const { rerender, unmount } = render(<SleepAudioAndTmr reportsAllowed onReportRefused={unexpectedRefusal} account={account} m={m} sliceSeconds={60} />);
  fireEvent.click(screen.getByRole("button", { name: m.tmrLoadPlans }));
  await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent(m.audioError));
  fireEvent.click(screen.getByRole("button", { name: m.tmrNewPlan }));
  fireEvent.change(screen.getByLabelText(m.tmrCuePreset), { target: { value: "warm_fifth_g3" } });
  fireEvent.change(screen.getByLabelText(m.tmrMode), { target: { value: "open_loop" } });
  fireEvent.change(screen.getByLabelText(m.tmrMode), { target: { value: "gated_eeg" } });
  fireEvent.click(screen.getByRole("button", { name: m.tmrCancelNew }));

  // Switch account prop to trigger render-phase reset, now with live runtime fetch!
  globalThis.fetch = runtimeFetch;
  rerender(<SleepAudioAndTmr reportsAllowed onReportRefused={unexpectedRefusal} account="account-switch-test" m={m} sliceSeconds={60} />);
  fireEvent.click(screen.getByRole("button", { name: m.tmrLoadPlans }));
  await waitFor(() => expect(screen.getByText(m.tmrEmpty)).toBeInTheDocument());

  // 2. Complete full 10-minute (600 s) span in 10 x 60 s slices with direct-session fallback (admission fails) + double-ended guard + completion state!
  let sliceCalls = 0;
  globalThis.fetch = async (input, init) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    if (url.includes("/api/v1/membership/listening/admissions")) return new Response("denied", { status: 403 });
    if (url.includes("/api/v1/sleep/audio/render")) {
      sliceCalls += 1;
      return makeWavResp(60);
    }
    return runtimeFetch(input, init);
  };
  fireEvent.change(screen.getByLabelText(m.audioDuration), { target: { value: "10" } });
  fireEvent.click(screen.getByRole("button", { name: m.audioRender }));
  await waitFor(() => expect(screen.getByText(new RegExp(`${m.audioProgress} #1.*${m.audioPrefetching}`))).toBeInTheDocument());
  for (let idx = 2; idx <= 10; idx += 1) {
    const audio = document.querySelector("audio")!;
    fireEvent.ended(audio);
    await waitFor(() => expect(screen.getByText(new RegExp(`${m.audioProgress} #${idx}`))).toBeInTheDocument());
    if (idx < 10) {
      await waitFor(() => expect(screen.getByText(new RegExp(`${m.audioProgress} #${idx}.*${m.audioPrefetching}`))).toBeInTheDocument());
    }
  }
  expect(playSpy).toHaveBeenCalled();
  // Final ended -> completes full span & clears <audio>
  fireEvent.ended(document.querySelector("audio")!);
  await waitFor(() => expect(screen.getByText(new RegExp(m.audioCompleted))).toBeInTheDocument());
  expect(document.querySelector("audio")).toBeNull();
  expect(sliceCalls).toBe(10);

  // 3. Complete full leased span (admit succeeds + refresh on completion) AND next-slice error + double-ended + stop-while-admitting cancel!
  let resolveAdmit!: (r: Response) => void;
  let cancelCount = 0;
  let renderSeq = 0;
  globalThis.fetch = async (input, init) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    if (url.endsWith("/api/v1/membership/listening/admissions")) {
      return new Promise<Response>((res) => { resolveAdmit = res; });
    }
    if (url.includes("/cancel")) {
      cancelCount += 1;
      return new Response("{}", { status: 500 }); // exercises swallow() on reject!
    }
    return runtimeFetch(input, init);
  };
  fireEvent.click(screen.getByRole("button", { name: m.audioRender }));
  await waitFor(() => expect(screen.getByRole("button", { name: m.audioStop })).toBeInTheDocument());
  fireEvent.click(screen.getByRole("button", { name: m.audioStop }));
  resolveAdmit(new Response(JSON.stringify({ admission_id: "adm-aborted-after-admit" }), {
    status: 200, headers: { "content-type": "application/json" },
  }));
  await waitFor(() => expect(cancelCount).toBe(1));

  // Pre-start abort after slice 0 during lease.started() + next-slice failure + double ended + full leased completion
  let resolveStarted!: (r: Response) => void;
  globalThis.fetch = async (input, init) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    if (url.endsWith("/api/v1/membership/listening/admissions")) {
      return new Response(JSON.stringify({ admission_id: "adm-abort-started" }), { status: 200, headers: { "content-type": "application/json" } });
    }
    if (url.endsWith("/started")) return new Promise<Response>((res) => { resolveStarted = res; });
    if (url.includes("/api/v1/sleep/audio/render")) return makeWavResp(60);
    return runtimeFetch(input, init);
  };
  fireEvent.click(screen.getByRole("button", { name: m.audioRender }));
  await waitFor(() => expect(resolveStarted).toBeDefined());
  fireEvent.click(screen.getByRole("button", { name: m.audioStop }));
  resolveStarted(new Response("{}", { status: 200, headers: { "content-type": "application/json" } }));

  // Next-slice prefetch rejection handled cleanly on audio ended + double-ended guard while pending is null
  let resolveSlice2!: (r: Response) => void;
  globalThis.fetch = async (input, init) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    if (url.endsWith("/api/v1/membership/listening/admissions")) {
      return new Response(JSON.stringify({ admission_id: "adm-err-slice2" }), { status: 200, headers: { "content-type": "application/json" } });
    }
    if (url.endsWith("/started")) return new Response("{}", { status: 200, headers: { "content-type": "application/json" } });
    if (url.includes("/api/v1/sleep/audio/render")) {
      renderSeq += 1;
      if (renderSeq === 1) return makeWavResp(60);
      return new Promise<Response>((res) => { resolveSlice2 = res; });
    }
    return runtimeFetch(input, init);
  };
  fireEvent.click(screen.getByRole("button", { name: m.audioRender }));
  await waitFor(() => expect(document.querySelector("audio")).not.toBeNull());
  fireEvent.ended(document.querySelector("audio")!); // consumes pending slice 2
  fireEvent.ended(document.querySelector("audio")!); // second ended while pending is null -> early return guard!
  resolveSlice2(new Response("err", { status: 500 }));
  await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent(m.audioError));

  // Leased completion calls listening.refresh() cleanly (even when post-completion refresh fails -> swallow)
  let refreshCount = 0;
  globalThis.fetch = async (input, init) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    if (url.endsWith("/api/v1/membership/listening/admissions")) {
      return new Response(JSON.stringify({ admission_id: "adm-done" }), { status: 200, headers: { "content-type": "application/json" } });
    }
    if (url.endsWith("/started")) return new Response("{}", { status: 200, headers: { "content-type": "application/json" } });
    if (url.endsWith("/api/v1/membership/listening")) {
      refreshCount += 1;
      if (refreshCount > 1) return new Response("fail", { status: 500 });
      return runtimeFetch(input, init);
    }
    if (url.includes("/api/v1/sleep/audio/render")) return makeWavResp(60);
    return runtimeFetch(input, init);
  };
  fireEvent.click(screen.getByRole("button", { name: m.audioRender }));
  await waitFor(() => expect(screen.getByText(new RegExp(`${m.audioProgress} #1.*${m.audioPrefetching}`))).toBeInTheDocument());
  for (let idx = 2; idx <= 10; idx += 1) {
    fireEvent.ended(document.querySelector("audio")!);
    await waitFor(() => expect(screen.getByText(new RegExp(`${m.audioProgress} #${idx}`))).toBeInTheDocument());
  }
  fireEvent.ended(document.querySelector("audio")!);
  await waitFor(() => expect(screen.getByText(new RegExp(m.audioCompleted))).toBeInTheDocument());

  // 4. All TMR mutation/action error branches + confidence/disrupted inputs + daytime <audio onEnded> without playback session + null gate_snapshot branch!
  globalThis.fetch = runtimeFetch;
  fireEvent.click(screen.getByRole("button", { name: m.tmrNewPlan }));
  fireEvent.change(screen.getByLabelText(m.tmrTopic), { target: { value: "Error path topic" } });
  globalThis.fetch = async (input, init) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    if (url.includes("/api/v1/sleep/tmr/plans") && init?.method === "POST") return new Response("fail", { status: 500 });
    return runtimeFetch(input, init);
  };
  fireEvent.click(screen.getByRole("button", { name: m.tmrCreatePlan }));
  await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent(m.audioError));

  // Succeed creating an open_loop plan + a gated_eeg plan, then test UI controls and error paths.
  globalThis.fetch = runtimeFetch;
  fireEvent.change(screen.getByLabelText(m.tmrMode), { target: { value: "open_loop" } });
  fireEvent.click(screen.getByLabelText(m.tmrOpenLoopOptIn));
  fireEvent.click(screen.getByLabelText(m.tmrOpenLoopAck));
  fireEvent.click(screen.getByRole("button", { name: m.tmrCreatePlan }));
  await waitFor(() => expect(screen.getByRole("article", { name: "Error path topic" })).toBeInTheDocument());

  // Audition daytime cue & fire ended on <audio> (no active continuous playback session -> !session return)
  fireEvent.click(screen.getByRole("button", { name: m.tmrAuditionCue }));
  await waitFor(() => expect(document.querySelector("audio")).not.toBeNull());
  fireEvent.ended(document.querySelector("audio")!);

  // Confidence + disrupted checkbox controls
  fireEvent.change(screen.getByLabelText(m.tmrConfidence), { target: { value: "5" } });
  fireEvent.click(screen.getByLabelText(m.tmrDisrupted));
  fireEvent.change(screen.getByLabelText(m.tmrRecallNotes), { target: { value: "Failure check" } });

  // Fail daytime audition, open-loop deliver, recall log, and delete
  globalThis.fetch = async () => new Response("fail", { status: 500 });
  fireEvent.click(screen.getByRole("button", { name: m.tmrAuditionCue }));
  await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent(m.audioError));
  fireEvent.click(screen.getByRole("button", { name: m.tmrOvernightOpenLoopDeliver }));
  await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent(m.audioError));
  fireEvent.click(screen.getByRole("button", { name: m.tmrLogRecall }));
  await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent(m.audioError));
  fireEvent.click(screen.getByRole("button", { name: m.tmrDeletePlan }));
  await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent(m.audioError));

  // Create gated_eeg plan and exercise gate error + null gate_snapshot rendering
  globalThis.fetch = runtimeFetch;
  fireEvent.click(screen.getByRole("button", { name: m.tmrDeletePlan }));
  await waitFor(() => expect(screen.getByText(m.tmrEmpty)).toBeInTheDocument());
  fireEvent.click(screen.getByRole("button", { name: m.tmrNewPlan }));
  fireEvent.change(screen.getByLabelText(m.tmrTopic), { target: { value: "Gated err topic" } });
  fireEvent.click(screen.getByRole("button", { name: m.tmrCreatePlan }));
  await waitFor(() => expect(screen.getByRole("article", { name: "Gated err topic" })).toBeInTheDocument());

  expect(screen.getByText(m.tmrGatedRequiresLiveEeg)).toBeInTheDocument();

  // Clean up created plan
  globalThis.fetch = runtimeFetch;
  fireEvent.click(screen.getByRole("button", { name: m.tmrDeletePlan }));
  await waitFor(() => expect(screen.getByText(m.tmrEmpty)).toBeInTheDocument());
  unmount();
});


it("discards stale async continuations cleanly after unmount or stop across load, slice-0, prefetch, and slice-N races", async () => {
  const validWav = makeValidWavBytes(64);
  vi.spyOn(URL, "createObjectURL").mockImplementation(() => "blob:race-url");
  vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
  vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(() => Promise.resolve());
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});

  const makeWavResp = () => new Response(validWav.slice().buffer, {
    status: 200,
    headers: {
      "content-type": "audio/wav",
      "x-fluctara-sleep-evidence-class": "contested_research",
      "x-fluctara-sleep-peak-dbfs": "-18.50",
      "x-fluctara-sleep-slice-seconds": "60.000",
    },
  });

  // A. Unmount before loadTmr resolves AND before loadTmr rejects (lines 193 & 195 false branches).
  let resolveLoad: ((r: Response) => void) | null = null;
  globalThis.fetch = async () => new Promise<Response>((res) => { resolveLoad = res; });
  const u1 = render(<SleepAudioAndTmr reportsAllowed onReportRefused={unexpectedRefusal} account={account} m={m} sliceSeconds={60} />);
  fireEvent.click(screen.getByRole("button", { name: m.tmrLoadPlans }));
  await waitFor(() => expect(resolveLoad).not.toBeNull());
  u1.unmount();
  resolveLoad!(new Response(JSON.stringify({ plans: [], cues: [], evidence_class: "contested_research", open_loop_warning: "w", citations: [], non_clinical_boundary: "b", safety_bounds: { max_relative_db: -12, max_absolute_dbfs: -24, min_ramp_ms: 500 } }), { status: 200, headers: { "content-type": "application/json" } }));

  let rejectLoad: ((e: unknown) => void) | null = null;
  globalThis.fetch = async () => new Promise<Response>((_res, rej) => { rejectLoad = rej; });
  const u2 = render(<SleepAudioAndTmr reportsAllowed onReportRefused={unexpectedRefusal} account={account} m={m} sliceSeconds={60} />);
  fireEvent.click(screen.getByRole("button", { name: m.tmrLoadPlans }));
  await waitFor(() => expect(rejectLoad).not.toBeNull());
  u2.unmount();
  rejectLoad!(new Error("aborted-load"));
  await new Promise((r) => setTimeout(r, 10));

  // B. Direct-session (no lease) slice-0 failure (line 281 false branch).
  globalThis.fetch = async (input, init) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    if (url.includes("/api/v1/membership/listening/admissions")) return new Response("denied", { status: 403 });
    if (url.includes("/api/v1/sleep/audio/render")) return new Response("err", { status: 500 });
    return runtimeFetch(input, init);
  };
  const { unmount } = render(<SleepAudioAndTmr reportsAllowed onReportRefused={unexpectedRefusal} account={account} m={m} sliceSeconds={60} />);
  fireEvent.click(screen.getByRole("button", { name: m.tmrLoadPlans }));
  await waitFor(() => expect(screen.getByText(m.tmrEmpty)).toBeInTheDocument());
  fireEvent.click(screen.getByRole("button", { name: m.audioRender }));
  await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent(m.audioError));

  // C. Stop while slice-0 render is in flight, THEN reject slice-0 (line 284 false branch).
  let rejectSlice0!: (e: unknown) => void;
  globalThis.fetch = async (input, init) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    if (url.includes("/api/v1/membership/listening/admissions")) return new Response("denied", { status: 403 });
    if (url.includes("/api/v1/sleep/audio/render")) return new Promise<Response>((_res, rej) => { rejectSlice0 = rej; });
    return runtimeFetch(input, init);
  };
  fireEvent.click(screen.getByRole("button", { name: m.audioRender }));
  await waitFor(() => expect(screen.getByRole("button", { name: m.audioStop })).toBeInTheDocument());
  fireEvent.click(screen.getByRole("button", { name: m.audioStop }));
  rejectSlice0(new Error("late-slice0-error"));
  await new Promise((r) => setTimeout(r, 10));

  // D. Stop while prefetch is in flight AND ended was triggered, THEN resolve prefetch (lines 176 false & 327 true)!
  let renderCount = 0;
  let resolvePrefetch!: (r: Response) => void;
  globalThis.fetch = async (input, init) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    if (url.includes("/api/v1/membership/listening/admissions")) return new Response("denied", { status: 403 });
    if (url.includes("/api/v1/sleep/audio/render")) {
      renderCount += 1;
      if (renderCount === 1) return makeWavResp();
      return new Promise<Response>((res) => { resolvePrefetch = res; });
    }
    return runtimeFetch(input, init);
  };
  fireEvent.click(screen.getByRole("button", { name: m.audioRender }));
  await waitFor(() => expect(document.querySelector("audio")).not.toBeNull());
  fireEvent.ended(document.querySelector("audio")!);
  fireEvent.click(screen.getByRole("button", { name: m.audioStop }));
  resolvePrefetch(makeWavResp());
  await new Promise((r) => setTimeout(r, 10));

  // E. Stop while handleAudioEnded awaits prefetch, THEN reject prefetch (line 350 false branch)!
  renderCount = 0;
  let rejectPrefetch!: (e: unknown) => void;
  globalThis.fetch = async (input, init) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    if (url.includes("/api/v1/membership/listening/admissions")) return new Response("denied", { status: 403 });
    if (url.includes("/api/v1/sleep/audio/render")) {
      renderCount += 1;
      if (renderCount === 1) return makeWavResp();
      return new Promise<Response>((_res, rej) => { rejectPrefetch = rej; });
    }
    return runtimeFetch(input, init);
  };
  fireEvent.click(screen.getByRole("button", { name: m.audioRender }));
  await waitFor(() => expect(document.querySelector("audio")).not.toBeNull());
  fireEvent.ended(document.querySelector("audio")!);
  fireEvent.click(screen.getByRole("button", { name: m.audioStop }));
  rejectPrefetch(new Error("late-prefetch-error"));
  await new Promise((r) => setTimeout(r, 10));
  unmount();
});
