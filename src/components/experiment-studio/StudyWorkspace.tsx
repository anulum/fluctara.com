// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Active personal study workspace
"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { onWithdrawal, refusedForChoice } from "@/lib/privacy-choice";
import { BlindedPeriodPlayer } from "./BlindedPeriodPlayer";
import {
  allocationMatchesCommitment,
  armNames,
  experimentStudioApi,
  type AssignmentEligibility,
  type StudyAnalysis,
  type StudySnapshot,
} from "@/lib/experiment-studio-api";

interface Props {
  study: StudySnapshot;
  onUpdated: (study: StudySnapshot) => void;
  onBack: () => void;
}

function formatNumber(value: number | null, unit: string): string {
  return value === null ? "Not available" : `${value.toFixed(2)} ${unit}`;
}

/** Present a frozen study's schedule, records, events, safety, and analysis. */
export function StudyWorkspace({ study, onUpdated, onBack }: Props) {
  const [assignment, setAssignment] = useState<AssignmentEligibility | null>(null);
  const [analysis, setAnalysis] = useState<StudyAnalysis | null>(null);
  const [outcome, setOutcome] = useState("");
  const [adherence, setAdherence] = useState(100);
  const [missing, setMissing] = useState(false);
  const [missingReason, setMissingReason] = useState("");
  const [eventKind, setEventKind] = useState<"deviation" | "adverse_event" | "manual_stop">("deviation");
  const [severity, setSeverity] = useState<"mild" | "moderate" | "severe" | "urgent_help_suggested">("mild");
  const [eventDescription, setEventDescription] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [choiceNeeded, setChoiceNeeded] = useState(false);
  const [allocationVerified, setAllocationVerified] = useState<boolean | null>(null);

  /** Show the biometric-choice notice for a refusal, the message of any other failure. */
  const reportFailure = (cause: unknown, fallback: string) => {
    if (refusedForChoice(cause, "PUR-BIOMETRIC")) return setChoiceNeeded(true);
    setError(cause instanceof Error ? cause.message : fallback);
  };

  useEffect(
    () =>
      onWithdrawal("PUR-BIOMETRIC", () => {
        setChoiceNeeded(true);
        void experimentStudioApi
          .getStudy(study.protocol.study_id)
          .then(onUpdated)
          .catch((cause) =>
            setError(cause instanceof Error ? cause.message : "Could not reload the study"),
          );
      }),
    [study.protocol.study_id, onUpdated],
  );

  const refresh = useCallback(async () => {
    const [next, result] = await Promise.all([
      experimentStudioApi.nextAssignment(study.protocol.study_id),
      experimentStudioApi.analysis(study.protocol.study_id),
    ]);
    setAssignment(next);
    setAnalysis(result);
  }, [study.protocol.study_id]);

  useEffect(() => {
    const timer = window.setTimeout(
      () =>
        void refresh().catch((cause) =>
          setError(cause instanceof Error ? cause.message : "Could not load study status"),
        ),
      0,
    );
    return () => window.clearTimeout(timer);
  }, [refresh, study.updated_at]);

  const submitObservation = async (event: FormEvent, periodIndex: number) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const body = missing
        ? {
            protocol_sha256: study.protocol.protocol_sha256,
            adherence: adherence / 100,
            missing_reason: missingReason,
          }
        : {
            protocol_sha256: study.protocol.protocol_sha256,
            adherence: adherence / 100,
            outcome_value: Number(outcome),
          };
      const updated = await experimentStudioApi.recordObservation(
        study.protocol.study_id,
        periodIndex,
        body,
      );
      setOutcome("");
      setMissingReason("");
      setMissing(false);
      setChoiceNeeded(false);
      onUpdated(updated);
    } catch (cause) {
      reportFailure(cause, "Could not record the period");
    } finally {
      setBusy(false);
    }
  };

  const submitEvent = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const updated = await experimentStudioApi.addEvent(study.protocol.study_id, {
        protocol_sha256: study.protocol.protocol_sha256,
        kind: eventKind,
        description: eventDescription,
        ...(eventKind === "adverse_event" ? { severity } : {}),
        ...(assignment?.period ? { period_index: assignment.period.period_index } : {}),
      });
      setEventDescription("");
      onUpdated(updated);
    } catch (cause) {
      reportFailure(cause, "Could not record the event");
    } finally {
      setBusy(false);
    }
  };

  const downloadExport = async () => {
    setError(null);
    try {
      const payload = await experimentStudioApi.exportStudy(study.protocol.study_id);
      const url = URL.createObjectURL(
        new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" }),
      );
      const link = document.createElement("a");
      link.href = url;
      link.download = `${study.protocol.study_id}.json`;
      link.click();
      URL.revokeObjectURL(url);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not export the study");
    }
  };

  useEffect(() => {
    if (!study.allocation) return;
    let current = true;
    void allocationMatchesCommitment(study.protocol, study.allocation).then((matches) => {
      if (current) setAllocationVerified(matches);
    });
    return () => {
      current = false;
    };
  }, [study.allocation, study.protocol]);

  /** Reload the study after today's playback is confirmed, which unlocks the period's record. */
  const reload = () =>
    void experimentStudioApi
      .getStudy(study.protocol.study_id)
      .then(onUpdated)
      .catch((cause) => setError(cause instanceof Error ? cause.message : "Could not reload the study"));

  const unit = study.protocol.outcome_registry.unit;
  const observed = new Set(study.observations.map((item) => item.period_index));
  const arms = armNames(study.protocol);
  const confirmed = new Set((study.playbacks ?? []).map((item) => item.period_index));
  const period = assignment?.eligible ? assignment.period : null;
  const needsPlayback =
    study.protocol.masking === "double_blind_active_sham" &&
    period?.phase === "intervention" &&
    !confirmed.has(period.period_index);
  const interventions = study.protocol.schedule.filter((item) => item.phase === "intervention");

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <button onClick={onBack} className="mb-3 min-h-11 text-sm text-muted hover:text-foreground">← All studies</button>
          <h2 className="text-2xl font-semibold">{study.protocol.title}</h2>
          <p className="mt-1 text-sm text-muted">
            {arms.a} versus {arms.b} · {study.status}
          </p>
        </div>
        <button onClick={() => void downloadExport()} className="min-h-11 rounded-lg border border-border px-4 text-sm">Export frozen record</button>
      </div>

      <section className="grid gap-3 sm:grid-cols-3" aria-label="Protocol facts">
        {[
          ["Primary outcome", study.protocol.outcome_registry.primary_outcome_label],
          ["Design", `${study.protocol.cycles} paired cycles · ${study.protocol.washout_days} washout day(s)`],
          ["Protocol fingerprint", study.protocol.protocol_sha256.slice(0, 12)],
        ].map(([label, value]) => (
          <div key={label} className="rounded-xl border border-border bg-surface p-4">
            <p className="text-xs uppercase tracking-wide text-muted">{label}</p>
            <p className="mt-1 text-sm font-medium">{value}</p>
          </div>
        ))}
      </section>

      <section className="rounded-xl border border-border bg-surface p-5">
        <h3 className="font-semibold">Frozen schedule</h3>
        <ol className="mt-4 grid gap-2 sm:grid-cols-2">
          {study.protocol.schedule.map((period) => (
            <li key={period.period_index} className="flex items-center justify-between rounded-lg border border-border px-3 py-2 text-sm">
              <span>Day {period.start_day + 1}–{period.end_day} · {period.phase}{period.condition && period.condition !== "baseline" ? ` ${period.condition}` : ""}</span>
              <span className={observed.has(period.period_index) ? "text-emerald-400" : "text-muted"}>{observed.has(period.period_index) ? "Recorded" : period.phase === "washout" ? "No measure" : "Planned"}</span>
            </li>
          ))}
        </ol>
      </section>

      {choiceNeeded && (
        <p role="status" className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-300">
          To record a period, a deviation or the details of an adverse event, allow biometric processing in{" "}
          <Link className="underline" href="/privacy">Privacy</Link>.
          A stop is recorded without it, as a fixed note. Withdrawing permission deletes these records; the study stays.
        </p>
      )}
      {error && <p role="alert" className="rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-400">{error}</p>}

      {needsPlayback && period && (
        <BlindedPeriodPlayer studyId={study.protocol.study_id} periodIndex={period.period_index} onConfirmed={reload} />
      )}

      {assignment?.eligible && assignment.period ? (
        <form onSubmit={(event) => void submitObservation(event, assignment.period!.period_index)} className="rounded-xl border border-accent/50 bg-surface p-5">
          <h3 className="font-semibold">Next period: {assignment.period.phase}{assignment.period.condition && assignment.period.condition !== "baseline" ? ` ${assignment.period.condition}` : ""}</h3>
          <p className="mt-1 text-sm text-muted">Safety was re-checked before this assignment. Record the prespecified outcome once.</p>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <label className="grid gap-1 text-sm"><span className="text-muted">Adherence (%)</span><input type="number" min={0} max={100} value={adherence} onChange={(event) => setAdherence(Number(event.target.value))} className="min-h-11 rounded-lg border border-border bg-surface px-3" /></label>
            <label className="flex items-center gap-2 self-end pb-3 text-sm"><input type="checkbox" checked={missing} onChange={(event) => setMissing(event.target.checked)} /> Outcome unavailable</label>
            {missing ? (
              <label className="grid gap-1 text-sm sm:col-span-2"><span className="text-muted">Why is it missing?</span><input required value={missingReason} onChange={(event) => setMissingReason(event.target.value)} className="min-h-11 rounded-lg border border-border bg-surface px-3" /></label>
            ) : (
              <label className="grid gap-1 text-sm sm:col-span-2"><span className="text-muted">{study.protocol.outcome_registry.primary_outcome_label} ({unit})</span><input required type="number" step="any" value={outcome} onChange={(event) => setOutcome(event.target.value)} className="min-h-11 rounded-lg border border-border bg-surface px-3" /></label>
            )}
          </div>
          {needsPlayback && <p className="mt-4 text-sm text-muted">Confirm today&apos;s session first.</p>}
          <button disabled={busy || needsPlayback} className="mt-4 min-h-11 rounded-lg bg-accent px-5 font-medium text-white disabled:opacity-50">{busy ? "Recording…" : "Freeze period record"}</button>
        </form>
      ) : assignment ? (
        <section className="rounded-xl border border-amber-500/40 bg-surface p-5">
          <h3 className="font-semibold">No further assignment</h3>
          <ul className="mt-2 list-disc pl-5 text-sm text-muted">{assignment.veto_reasons.map((reason) => <li key={reason}>{reason}</li>)}</ul>
        </section>
      ) : <p className="text-sm text-muted">Checking current assignment safety…</p>}

      <form onSubmit={(event) => void submitEvent(event)} className="rounded-xl border border-border bg-surface p-5">
        <h3 className="font-semibold">Deviation, adverse event, or stop</h3>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <label className="grid gap-1 text-sm"><span className="text-muted">Event</span><select value={eventKind} onChange={(event) => setEventKind(event.target.value as typeof eventKind)} className="min-h-11 rounded-lg border border-border bg-surface px-3"><option value="deviation">Protocol deviation</option><option value="adverse_event">Adverse event</option><option value="manual_stop">Stop study</option></select></label>
          {eventKind === "adverse_event" && <label className="grid gap-1 text-sm"><span className="text-muted">Severity</span><select value={severity} onChange={(event) => setSeverity(event.target.value as typeof severity)} className="min-h-11 rounded-lg border border-border bg-surface px-3"><option value="mild">Mild</option><option value="moderate">Moderate</option><option value="severe">Severe</option><option value="urgent_help_suggested">Urgent help suggested</option></select></label>}
          <label className="grid gap-1 text-sm sm:col-span-2"><span className="text-muted">What happened?</span><textarea required value={eventDescription} onChange={(event) => setEventDescription(event.target.value)} className="min-h-24 rounded-lg border border-border bg-surface p-3" /></label>
        </div>
        <button disabled={busy} className="mt-4 min-h-11 rounded-lg border border-border px-5 disabled:opacity-50">Record event</button>
      </form>

      {study.allocation && (
        <section className="rounded-xl border border-border bg-surface p-5" aria-label="Revealed allocation">
          <h3 className="font-semibold">Revealed allocation</h3>
          <ol className="mt-3 grid gap-1 text-sm sm:grid-cols-2">
            {interventions.map((item, ordinal) => (
              <li key={item.period_index}>
                Day {item.start_day + 1}–{item.end_day}: {study.allocation?.conditions[ordinal] === "A" ? "active beat" : "matched sham"}
              </li>
            ))}
          </ol>
          <p className="mt-3 text-sm text-muted">
            {allocationVerified === null
              ? "Checking the allocation against its commitment…"
              : allocationVerified
                ? "This allocation matches the commitment fixed when the study was created."
                : "This allocation does not match the commitment fixed when the study was created."}
          </p>
        </section>
      )}

      <section className="rounded-xl border border-border bg-surface p-5">
        <h3 className="font-semibold">Within-person descriptive analysis</h3>
        {analysis ? <><p className="mt-3 text-2xl font-semibold">B − A: {formatNumber(analysis.mean_difference_b_minus_a, analysis.unit)}</p><p className="mt-1 text-sm text-muted">Analyzable cycles: {analysis.analyzable_cycles} · exact randomization p: {analysis.exact_randomization_p_value ?? "not available"}</p><p className="mt-4 text-sm text-muted">{analysis.carryover_handling}</p><ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-muted">{analysis.limitations.map((item) => <li key={item}>{item}</li>)}</ul></> : <p className="mt-2 text-sm text-muted">Calculating from frozen records…</p>}
      </section>
    </div>
  );
}
