// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Actual progress HTTP admission and lifetime failures

// Client methods that no component test reaches, answered by the real application.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { actualJson, selectAccount, startRuntime, stopRuntime } from "../../../tests/neuron-model-runtime";
import { api } from "../api";
import type { DeliveryEventInput } from "./delivery";
import type { EvidenceGraphEnvelope } from "./evidence-graphs";

const backend = resolve(process.env.FLUCTARA_E2E_BACKEND_ROOT ?? "../FLUCTARA");
/** Read one of the backend's own contract examples. */
function example<T>(name: string): T {
  return JSON.parse(readFileSync(resolve(backend, "tests/fixtures", name), "utf8")) as T;
}

/** Grant one purpose under the notice the registry shows today. */
async function choose(purpose: string): Promise<void> {
  const { purposes } = await api.privacyRegistry();
  const { notice_version } = purposes.find((row) => row.id === purpose)!;
  await api.recordPrivacyConsent({ purpose, granted: true, notice_version, policy_region: "ch" });
}

let account = "";
beforeAll(async () => {
  await startRuntime();
  account = (await actualJson("/api/v1/auth/me") as { id: string }).id;
});
afterAll(stopRuntime);

describe("two-factor sign-in", () => {
  it("refuses to change the factors of an account that has none", async () => {
    await expect(api.mfaDisable("000000")).rejects.toThrow();
    await expect(api.mfaRegenerateRecoveryCodes("not-the-password", "000000")).rejects.toThrow();
  });
});

describe("health tracker", () => {
  const startedAt = new Date(Date.now() - 60_000).toISOString();

  it("refuses an observation before the account chose the biometric purpose", async () => {
    await expect(api.recordObservation({ type: "mood", started_at: startedAt, value: 4 }))
      .rejects.toThrow("privacy_choice_required");
    expect(await api.healthObservations()).toEqual({ observations: [], count: 0 });
  });

  it("records, reads, summarises and deletes one observation under the choice", async () => {
    const { types } = await api.observationTypes();
    expect(types.find((type) => type.type === "mood")).toMatchObject({ kind: "measure", minimum: 0, maximum: 10 });
    await choose("PUR-BIOMETRIC");

    const recorded = await api.recordObservation({ type: "mood", started_at: startedAt, value: 4, note: "after a walk" });
    expect(recorded).toMatchObject({ type: "mood", value: 4, note: "after a walk" });
    expect((await api.healthObservations()).observations.map((row) => row.id)).toEqual([recorded.id]);
    expect(await api.trackerToday("Europe/Zurich")).toMatchObject({ time_zone: "Europe/Zurich" });
    expect(await api.observationTrend("mood")).toMatchObject({ type: "mood", trend: "insufficient_data", sample_size: 1 });

    expect(await api.deleteObservation(recorded.id)).toEqual({ deleted: true, observation_id: recorded.id });
    expect((await api.healthObservations()).count).toBe(0);
  });

  it("reports an unknown device permission instead of confirming its withdrawal", async () => {
    expect(await api.healthConsents()).toEqual({ consents: [], count: 0 });
    await expect(api.withdrawHealthConsent("absent/consent")).rejects.toThrow();
  });
});

describe("SCPN engine", () => {
  it("steps the live engine and reads every projection of the same state", async () => {
    expect(await api.scpnInit(0.01, 0.1, 0.05)).toMatchObject({ status: "initialized" });
    expect(await api.scpnCompile()).toMatchObject({ status: "compiled", illustrative: true, calibrated: false });
    const { snapshot } = await api.scpnStep(5);
    const state = await api.scpnState();
    expect(snapshot.step_count).toBe(5);
    expect(state.step_count).toBe(5);
    expect(state.theta).toEqual(snapshot.theta);
    expect(await api.scpnAudio()).toMatchObject({ entrainment_intensity: expect.any(Number) });
    expect(await api.scpnSec()).toMatchObject({ r_global: state.r_global });
    expect(await api.scpnTopology()).toMatchObject({ point_count: 16 });
    const [scpn, compiled] = [await api.scpnLayers(), await api.scpnLayers("compiled")];
    expect(scpn.layers).toHaveLength(16);
    expect(compiled.layers).toHaveLength(16);
    expect(compiled.layers[0].name).not.toBe(scpn.layers[0].name);
  });
});

describe("practice records", () => {
  it("lists, reads and deletes one session of the account", async () => {
    const { id } = await actualJson("/api/v1/sessions", JSON.stringify({ protocol_id: "focus" })) as { id: string };
    expect((await api.listSessions()).map((row) => row.id)).toEqual([id]);
    expect(await api.sessionRecording(id)).toEqual({ session_id: id, sample_count: 0, duration_s: 0, samples: [] });
    selectAccount(1);
    expect(await api.listSessions()).toEqual([]);
    await expect(api.deleteSession(id)).rejects.toThrow("session not found");
    selectAccount(0);
    await api.deleteSession(id);
    expect(await api.listSessions()).toEqual([]);
  });

  it("answers the analytics of an account without practice", async () => {
    expect(await api.analyticsMetrics("week")).toMatchObject({ user_id: account, time_range: "week", total_sessions: 0 });
    expect(await api.analyticsTrend("completion")).toMatchObject({ metric: "completion", data_points: 0 });
    expect(await api.analyticsGoals()).toEqual({ goals: [] });
    expect(await api.analyticsInsights()).toEqual({ insights: [] });
    await expect(api.dismissInsight("missing/insight")).rejects.toThrow("Insight not found");
    expect(await api.analyticsChart("session_count", "week")).toMatchObject({ chart_type: "bar", labels: [] });
  });

  it("answers an offline batch per operation and exports the history", async () => {
    const answer = await api.syncSessionHistory({
      device_id: "browser-1",
      operations: [{ operation_id: "op-1", history_id: "absent-history", action: "delete_history", expected_revision: 1 }],
    });
    expect(answer.acknowledgements).toMatchObject([{ operation_id: "op-1", status: "not_found" }]);
    expect(await api.exportSessionHistory()).toMatchObject({ tombstones: [] });
  });

  it("stores the streak zone and a rest day, today or on a named day", async () => {
    expect(await api.setStreakTimeZone("Europe/Zurich")).toMatchObject({ time_zone: "Europe/Zurich" });
    expect(await api.streakSettings()).toMatchObject({ time_zone: "Europe/Zurich" });
    const rest = await api.recordStreakRestDay();
    expect(rest.streak).toMatchObject({ time_zone: "Europe/Zurich" });
    expect(await api.recordStreakRestDay(rest.rest_day)).toMatchObject({ rest_day: rest.rest_day });
  });

  it("saves, reads and deletes the audio schedule and proposes a week at a place", async () => {
    expect(await api.schedulePreferences()).toEqual({ preferences: null });
    const saved = await api.saveSchedulePreferences({
      time_zone: "Europe/Zurich", wake_time: "07:00", sleep_time: "23:00", quiet_start: "22:00", quiet_end: "07:00",
      goals: ["focus"], meq_score: null, reminder_minutes: 10,
      rules: { quiet_hours: true, focus: true, wind_down: true, hrv_caution: true, rhr_caution: true, activity_caution: true },
    });
    expect((await api.schedulePreferences()).preferences).toEqual(saved);
    // Use the account's Monday, then request a different week inside the one-year window.
    const current = await api.scheduleWeek();
    expect(current.time_zone).toBe("Europe/Zurich");
    const next = new Date(`${current.week_start}T00:00:00Z`);
    expect(next.getUTCDay()).toBe(1);
    next.setUTCDate(next.getUTCDate() + 7);
    const monday = next.toISOString().slice(0, 10);
    const week = await api.scheduleWeek(monday, { includeBrac: false, latitude: 47.38, longitude: 9.57 });
    expect(week).toMatchObject({ week_start: monday, time_zone: "Europe/Zurich" });
    // Half a position is no position: the week is the same as without one.
    const placeless = await api.scheduleWeek(monday);
    expect(placeless.week_start).toBe(monday);
    expect(await api.scheduleWeek(monday, { includeBrac: true, latitude: 47.38 })).toEqual(placeless);
    expect(await api.deleteSchedulePreferences()).toEqual({ deleted: true });
    expect(await api.schedulePreferences()).toEqual({ preferences: null });
  });
});

describe("evidence records", () => {
  it("creates one delivery receipt, appends its checkpoint and finds the graph that names it", async () => {
    const source = example<{ ir_id: string; ir_digest: string; expected_channel_ids: string[]; events: DeliveryEventInput[] }>(
      "delivery_receipt_v1_examples.json",
    );
    const created = await api.createDeliveryReceipt({
      idempotency_key: "receipt-1", ir_id: source.ir_id, ir_digest: source.ir_digest,
      expected_channel_ids: source.expected_channel_ids,
    });
    const appended = await api.appendDeliveryEvent(created.receipt_id, source.events[0]);
    expect(appended.events.map((event) => event.event_id)).toEqual([source.events[0].event_id]);
    expect(await api.deliveryReceipt(created.receipt_id)).toEqual(appended);

    const { graph } = example<{ graph: EvidenceGraphEnvelope["graph"] }>("evidence_graph_v1_examples.json");
    const objects = graph.objects.map((object) =>
      object.kind === "delivery_receipt" ? { ...object, object_id: created.receipt_id } : object);
    const former = graph.objects.find((object) => object.kind === "delivery_receipt")!.object_id;
    const rename = (id: string) => (id === former ? created.receipt_id : id);
    const relations = graph.relations.map((relation) => ({
      ...relation, source_object_id: rename(relation.source_object_id), target_object_id: rename(relation.target_object_id),
    }));
    const first = await actualJson("/api/v1/evidence-graphs", JSON.stringify({
      subject_id: "subject-1", idempotency_key: "graph-1", purpose_id: graph.purpose_id, objects, relations,
    })) as EvidenceGraphEnvelope;
    const id = first.graph.graph_id;
    expect((await api.evidenceGraphsForDelivery(created.receipt_id)).map((row) => row.graph.graph_id)).toEqual([id]);
    expect(await api.evidenceGraphsForDelivery("another-receipt")).toEqual([]);
    expect((await api.evidenceGraphsForInspection()).map((row) => row.graph.graph_id)).toEqual([id]);
    expect((await api.evidenceGraphForInspection(id)).revision_digest).toBe(first.revision_digest);
    expect(await api.inspectEvidenceGraph(id, 1)).toMatchObject({ causal_conclusion: "not_inferred" });

    const corrected = await actualJson(`/api/v1/evidence-graphs/${id}/revisions`, JSON.stringify({
      expected_revision: 1, correction_reason: "exact-programme-correction", relations,
      objects: objects.map((object) => object.kind === "programme" ? { ...object, version: "v2" } : object),
    })) as EvidenceGraphEnvelope;
    const compared = await api.compareEvidenceGraph(id, 1, 2, 2);
    expect(compared).toMatchObject({
      base_revision_digest: first.revision_digest, target_revision_digest: corrected.revision_digest,
    });
    expect(await api.exportEvidenceComparison(id, 1, 2, 2)).toMatchObject({
      schema: "fluctara.evidence-comparison-export.v1", base_revision_digest: first.revision_digest,
      target_revision_digest: corrected.revision_digest, current_revision: 2,
    });
  });

  it("reads one qualification claim of the account", async () => {
    const { create_request: claim } = example<{ create_request: { qualification_id: string } }>("qualification_claim_v1_examples.json");
    const expiresAt = Date.now() + 30 * 86_400_000;
    await actualJson("/api/v1/qualification/claims", JSON.stringify({
      ...claim, expires_at: new Date(expiresAt).toISOString(),
    }));
    const draft = await api.qualification(claim.qualification_id);
    expect(draft).toMatchObject({
      qualification_id: claim.qualification_id, version: 1, status: "draft",
    });
    expect(Date.parse(draft.expires_at ?? "")).toBe(expiresAt);
    await expect(api.qualification("absent")).rejects.toThrow("qualification not found");
  });
});

describe("instruments and catalogues", () => {
  it("reads the declared replay and the live snapshot of an account without samples", async () => {
    const replay = await api.bioObservationReplay();
    expect(replay).toMatchObject({ source_kind: "synthetic_edf", retention: "none", arrival_uncertainty: "unmeasured" });
    expect(replay.channels.map((channel) => channel.channel_id)).toEqual(["SIM-F3", "SIM-F4"]);
    expect(replay.frames[0].sequence).toBe(1);
    expect(await api.evsSnapshot()).toEqual({ snapshot: null });
  });

  it("scores a cognitive task only after the account chose the cognitive purpose", async () => {
    const outcome = { hits: 8, misses: 2, false_alarms: 1 };
    await expect(api.genusScore("n-back", outcome)).rejects.toThrow("privacy_choice_required");
    await choose("PUR-COGNITIVE");
    expect(await api.genusScore("n-back", outcome)).toMatchObject({ test_type: "n_back", raw_score: 2.12, baseline_score: null });
  });

  it("lists visual calibrations and validates one output observation", async () => {
    expect(await api.visualCalibrations()).toEqual([]);
    const observation = {
      observation_id: "observation-1", route_fingerprint: "a".repeat(64), build_id: "web-1",
      observed_at_ms: Date.now(), route_state: "active", permission: "granted", route_kind: "headphones",
      route_kind_authority: "user_reported", sample_rate_hz: 48_000, max_channel_count: 2, output_latency_s: 0.02,
      platform_family: "linux", browser_family: "chromium",
    } as const;
    const profile = await api.recordConsumerOutput(observation);
    expect(profile).toMatchObject({ revision: 1, observation });

    const report = {
      schema_version: "fluctara.consumer-output-feedback.v1", idempotency_key: "report-1", profile_id: profile.profile_id,
      profile_revision: 1, build_id: "web-1", tested_at_ms: Date.now(), outcome: "degraded", stage: "playback",
      voluntary_consent: true, summary: "The left side is quieter.",
    } as const;
    const stored = await api.createConsumerOutputFeedback(report);
    expect(stored).toMatchObject({ current_revision: 1, revisions: [{ revision: 1, feedback: report }] });
    const replacement = { ...report, idempotency_key: "report-2", outcome: "compatible", summary: null } as const;
    const corrected = await api.correctConsumerOutputFeedback(stored.feedback_id, 1, "correction-1", replacement);
    expect(corrected.revisions.map((row) => row.feedback)).toEqual([report, replacement]);
    expect(await api.deleteConsumerOutputFeedback(stored.feedback_id, 2, "deletion-1"))
      .toMatchObject({ feedback_id: stored.feedback_id, deleted: true, deleted_revision: 2 });
  });

  it("filters the declared cosmic sources and records", async () => {
    const all = await api.cosmicProvenanceSources();
    const layer = all.sources[0].layer;
    const filtered = await api.cosmicProvenanceSources(layer);
    expect(filtered.sources.every((source) => source.layer === layer)).toBe(true);
    const records = await api.cosmicProvenanceRecords();
    const first = records.records[0];
    const narrowed = await api.cosmicProvenanceRecords(first.layer, first.subject_id);
    expect(narrowed.records.length).toBeGreaterThan(0);
    expect(narrowed.records.every((record) => record.subject_id === first.subject_id)).toBe(true);
    expect((await api.cosmicProvenanceRecords(first.layer)).records.every((record) => record.layer === first.layer)).toBe(true);
  });
});
