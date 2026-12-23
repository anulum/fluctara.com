// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Frozen personal study builder
"use client";

import { failureText } from "@/lib/failure-text";
import { useMemo, useState, type FormEvent } from "react";
import {
  experimentStudioApi,
  type ExperimentPrerequisites,
  type ProgrammeOption,
  type StudySnapshot,
} from "@/lib/experiment-studio-api";

interface Props {
  prerequisites: ExperimentPrerequisites;
  onCreated: (study: StudySnapshot) => void;
}

function optionKey(option: ProgrammeOption): string {
  return `${option.programme_id}\u0000${option.version}\u0000${option.qualification_id}`;
}

function selectedProgramme(value: string, options: ProgrammeOption[]) {
  const selected = options.find((option) => optionKey(option) === value);
  if (!selected) throw new Error("Select an eligible programme version");
  return {
    programme_id: selected.programme_id,
    version: selected.version,
    qualification_id: selected.qualification_id,
  };
}

/**
 * Collect and freeze one eligible, limitations-acknowledged study design.
 *
 * An open-label study compares two qualified programmes. A double-blind study compares an
 * active binaural beat with its matched sham from one audio preset; it needs no programme.
 */
export function StudyBuilder({ prerequisites, onCreated }: Props) {
  const programmesReady = prerequisites.programmes.length >= 2;
  const [title, setTitle] = useState("");
  const [blinded, setBlinded] = useState(!programmesReady);
  const [carrierHz, setCarrierHz] = useState(200);
  const [beatHz, setBeatHz] = useState(10);
  const [sessionMinutes, setSessionMinutes] = useState(20);
  const [programmeA, setProgrammeA] = useState(
    prerequisites.programmes[0] ? optionKey(prerequisites.programmes[0]) : "",
  );
  const [programmeB, setProgrammeB] = useState(
    prerequisites.programmes[1] ? optionKey(prerequisites.programmes[1]) : "",
  );
  const [outcome, setOutcome] = useState("");
  const [cycles, setCycles] = useState(4);
  const [baselineDays, setBaselineDays] = useState(3);
  const [periodDays, setPeriodDays] = useState(3);
  const [washoutDays, setWashoutDays] = useState(1);
  const [exclusionDays, setExclusionDays] = useState(0);
  const [acknowledged, setAcknowledged] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const outcomes = useMemo(
    () =>
      prerequisites.registries.flatMap((registry) => {
        const primary = new Set(
          registry.analyses.flatMap((analysis) =>
            analysis.endpoints
              .filter((endpoint) => endpoint.purpose === "primary")
              .map((endpoint) => endpoint.outcome_id),
          ),
        );
        return registry.outcomes
          .filter((item) => primary.has(item.outcome_id))
          .map((item) => ({
            key: `${registry.registry_id}\u0000${item.outcome_id}`,
            registryId: registry.registry_id,
            ...item,
          }));
      }),
    [prerequisites.registries],
  );
  const outcomeValue = outcome || outcomes[0]?.key || "";
  const ready = outcomes.length > 0;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    setSaving(true);
    try {
      const [registryId, outcomeId] = outcomeValue.split("\u0000");
      if (!blinded && programmeA === programmeB) throw new Error("Choose two different programme versions");
      const arms = blinded
        ? {
            masking: "double_blind_active_sham" as const,
            audio: { carrier_hz: carrierHz, beat_hz: beatHz, session_minutes: sessionMinutes },
          }
        : {
            programme_a: selectedProgramme(programmeA, prerequisites.programmes),
            programme_b: selectedProgramme(programmeB, prerequisites.programmes),
          };
      const created = await experimentStudioApi.createStudy({
        title,
        ...arms,
        outcome_registry_id: registryId,
        primary_outcome_id: outcomeId,
        baseline_days: baselineDays,
        period_days: periodDays,
        washout_days: washoutDays,
        early_measurement_exclusion_days: exclusionDays,
        cycles,
        minimum_adherence: 0.8,
        limitations_acknowledged: true,
      });
      onCreated(created);
    } catch (cause) {
      setError(failureText(cause, "Could not create the study"));
    } finally {
      setSaving(false);
    }
  };

  if (!ready) {
    return (
      <section className="rounded-xl border border-amber-500/40 bg-surface p-5">
        <h3 className="font-semibold">Study prerequisites are incomplete</h3>
        <p className="mt-2 text-sm text-muted">
          You need an outcome registry with a prespecified primary outcome, and for a programme
          comparison two active, qualified programme versions. Nothing can be improvised after the
          study starts.
        </p>
      </section>
    );
  }

  const programmeSelect = (
    label: string,
    value: string,
    setValue: (next: string) => void,
  ) => (
    <label className="grid gap-1 text-sm">
      <span className="text-muted">{label}</span>
      <select
        value={value}
        onChange={(event) => setValue(event.target.value)}
        className="min-h-11 rounded-lg border border-border bg-surface px-3"
      >
        {prerequisites.programmes.map((option) => (
          <option key={optionKey(option)} value={optionKey(option)}>
            {option.name} · {option.version}
          </option>
        ))}
      </select>
    </label>
  );

  return (
    <form onSubmit={(event) => void submit(event)} className="rounded-xl border border-border bg-surface p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="font-semibold">Design a personal comparison</h3>
          <p className="mt-1 text-sm text-muted">Review once. Submission freezes the protocol.</p>
        </div>
        <span className="rounded-full border border-border px-3 py-1 text-xs text-muted">
          General self-tracking only
        </span>
      </div>

      {error && <p role="alert" className="mt-4 text-sm text-red-400">{error}</p>}
      <div className="mt-5 grid gap-4 sm:grid-cols-2">
        <label className="grid gap-1 text-sm sm:col-span-2">
          <span className="text-muted">Study name</span>
          <input required value={title} onChange={(event) => setTitle(event.target.value)} className="min-h-11 rounded-lg border border-border bg-surface px-3" />
        </label>
        <label className="grid gap-1 text-sm sm:col-span-2">
          <span className="text-muted">Comparison</span>
          <select value={blinded ? "blinded" : "open"} onChange={(event) => setBlinded(event.target.value === "blinded")} className="min-h-11 rounded-lg border border-border bg-surface px-3">
            <option value="open" disabled={!programmesReady}>Two programmes, open label</option>
            <option value="blinded">Binaural beat versus matched sham, double-blind</option>
          </select>
        </label>
        {blinded ? (
          <>
            {[
              ["Carrier (Hz)", carrierHz, setCarrierHz, 100, 1000, 0.5],
              ["Binaural beat (Hz)", beatHz, setBeatHz, 1, 30, 0.5],
              ["Session minutes", sessionMinutes, setSessionMinutes, 5, 60, 1],
            ].map(([label, value, setter, min, max, step]) => (
              <label key={String(label)} className="grid gap-1 text-sm">
                <span className="text-muted">{String(label)}</span>
                <input type="number" min={Number(min)} max={Number(max)} step={Number(step)} value={Number(value)} onChange={(event) => (setter as (next: number) => void)(Number(event.target.value))} className="min-h-11 rounded-lg border border-border bg-surface px-3" />
              </label>
            ))}
          </>
        ) : (
          <>
            {programmeSelect("Programme A", programmeA, setProgrammeA)}
            {programmeSelect("Programme B", programmeB, setProgrammeB)}
          </>
        )}
        <label className="grid gap-1 text-sm sm:col-span-2">
          <span className="text-muted">Prespecified primary outcome</span>
          <select value={outcomeValue} onChange={(event) => setOutcome(event.target.value)} className="min-h-11 rounded-lg border border-border bg-surface px-3">
            {outcomes.map((item) => <option key={item.key} value={item.key}>{item.label} · {item.unit}</option>)}
          </select>
        </label>
        {[
          ["Baseline days", baselineDays, setBaselineDays, 1, 30],
          ["Days per programme period", periodDays, setPeriodDays, 2, 30],
          ["Washout days", washoutDays, setWashoutDays, 0, 14],
          ["Early days excluded", exclusionDays, setExclusionDays, 0, 14],
          ["A/B cycles", cycles, setCycles, 2, 8],
        ].map(([label, value, setter, min, max]) => (
          <label key={String(label)} className="grid gap-1 text-sm">
            <span className="text-muted">{String(label)}</span>
            <input type="number" min={Number(min)} max={Number(max)} value={Number(value)} onChange={(event) => (setter as (next: number) => void)(Number(event.target.value))} className="min-h-11 rounded-lg border border-border bg-surface px-3" />
          </label>
        ))}
      </div>
      <label className="mt-5 flex gap-3 text-sm">
        <input type="checkbox" required checked={acknowledged} onChange={(event) => setAcknowledged(event.target.checked)} className="mt-1 h-4 w-4 accent-current" />
        <span>
          {blinded
            ? "I understand this is a double-blind, within-person descriptive comparison of a binaural beat with a matched sham; the arms are revealed when the study ends."
            : "I understand this is an open-label, within-person descriptive comparison."}{" "}
          It does not establish causality, efficacy, diagnosis, or treatment benefit.
        </span>
      </label>
      <button disabled={saving || !acknowledged} className="mt-5 min-h-11 rounded-lg bg-accent px-5 font-medium text-white disabled:opacity-50">
        {saving ? "Freezing protocol…" : "Freeze and create study"}
      </button>
    </form>
  );
}
