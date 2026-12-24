// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Interactive GENUS cognitive tasks
"use client";

import { failureText } from "@/lib/failure-text";
import { useCallback, useMemo, useState } from "react";
import Link from "next/link";
import { api, type GenusResult, type GenusTask } from "@/lib/api";
import { refusedForChoice } from "@/lib/privacy-choice";
import { NBackTask } from "./NBackTask";
import { StroopTask } from "./StroopTask";
import { TrailMakingTask } from "./TrailMakingTask";
import { freshSeed, seededRandom } from "./tasks";

const TASKS: { id: GenusTask; label: string }[] = [
  { id: "n-back", label: "2-back memory" },
  { id: "stroop", label: "Stroop colours" },
  { id: "trail-making", label: "Trail making A" },
];

interface Props {
  /** Fixed seed for replayable task material; a fresh cryptographic seed per run otherwise. */
  seed?: number;
}

/**
 * Run one browser-timed GENUS task and score it on the server.
 *
 * The server keeps a result only under the ``PUR-COGNITIVE`` choice; without it the task's result
 * is refused and the runner points to Privacy. Results describe personal changes over time and
 * are not a diagnosis or a screening.
 */
export function CognitiveBatteryRunner({ seed }: Props) {
  const [task, setTask] = useState<GenusTask | null>(null);
  const [run, setRun] = useState(0);
  const [result, setResult] = useState<GenusResult | null>(null);
  const [choiceNeeded, setChoiceNeeded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const random = useMemo(() => seededRandom((seed ?? freshSeed()) + run), [seed, run]);

  const start = (next: GenusTask) => {
    setResult(null);
    setError(null);
    setChoiceNeeded(false);
    setRun((count) => count + 1);
    setTask(next);
  };

  const finish = useCallback(
    (outcome: object) => {
      const finished = task as GenusTask;
      setTask(null);
      setSaving(true);
      api
        .genusScore(finished, outcome as Record<string, number | string>)
        .then(setResult)
        .catch((cause: unknown) => {
          if (refusedForChoice(cause, "PUR-COGNITIVE")) setChoiceNeeded(true);
          else setError(failureText(cause, "Could not keep the result"));
        })
        .finally(() => setSaving(false));
    },
    [task],
  );

  return (
    <section className="rounded-xl border border-border bg-surface p-5" aria-label="Cognitive tasks">
      <h3 className="text-sm font-semibold uppercase tracking-wide text-muted">Cognitive tasks</h3>
      <p className="mt-1 text-sm text-muted">
        Short tasks to follow your own changes over time. They are not a diagnosis or a screening.
      </p>
      {task === null && (
        <div className="mt-4 flex flex-wrap gap-2">
          {TASKS.map((item) => (
            <button key={item.id} type="button" disabled={saving} onClick={() => start(item.id)} className="min-h-11 rounded-lg border border-border px-4 disabled:opacity-50">
              {item.label}
            </button>
          ))}
        </div>
      )}
      <div className="mt-4">
        {task === "n-back" && <NBackTask random={random} onDone={finish} />}
        {task === "stroop" && <StroopTask random={random} onDone={finish} />}
        {task === "trail-making" && <TrailMakingTask random={random} onDone={finish} />}
      </div>
      {saving && <p className="mt-3 text-sm text-muted">Keeping the result…</p>}
      {choiceNeeded && (
        <p role="status" className="mt-3 rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-300">
          To keep cognitive results, allow them in <Link className="underline" href="/privacy">Privacy</Link>. Nothing was kept.
        </p>
      )}
      {error && <p role="alert" className="mt-3 text-sm text-red-400">{error}</p>}
      {result && (
        <dl className="mt-4 grid grid-cols-2 gap-2 text-sm" aria-label="Result">
          <dt className="text-muted">Score</dt>
          <dd>{result.normalized_score.toFixed(1)}</dd>
          <dt className="text-muted">Change from your first result</dt>
          <dd>{result.change_pct === null ? "First result" : `${result.change_pct.toFixed(1)} %`}</dd>
          <dt className="text-muted">Note</dt>
          <dd>{result.interpretation}</dd>
        </dl>
      )}
    </section>
  );
}
