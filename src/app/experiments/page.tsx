// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Personal N-of-1 Experiment Studio
"use client";

import { failureText } from "@/lib/failure-text";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AppHeader } from "@/components/AppHeader";
import { StudyBuilder } from "@/components/experiment-studio/StudyBuilder";
import { StudyWorkspace } from "@/components/experiment-studio/StudyWorkspace";
import { useAuth } from "@/lib/auth";
import {
  armNames,
  experimentStudioApi,
  type ExperimentPrerequisites,
  type StudySnapshot,
} from "@/lib/experiment-studio-api";

/** Authenticated personal evidence workspace for frozen N-of-1 comparisons. */
export default function ExperimentsPage() {
  const { user, hydrated } = useAuth();
  const router = useRouter();
  useEffect(() => {
    if (hydrated && !user) router.replace("/login");
  }, [hydrated, user, router]);

  if (!hydrated || !user) {
    return <div className="flex flex-1 items-center justify-center text-muted">Loading…</div>;
  }

  return <AccountStudies key={user.id} />;
}

/** Keep active work on profile refresh and discard it synchronously when the owner changes. */
function AccountStudies() {
  const [prerequisites, setPrerequisites] = useState<ExperimentPrerequisites | null>(null);
  const [studies, setStudies] = useState<StudySnapshot[] | null>(null);
  const [selected, setSelected] = useState<StudySnapshot | null>(null);
  const [error, setError] = useState<string | null>(null);
  const loadEpochRef = useRef(0);

  const load = useCallback(async () => {
    const epoch = ++loadEpochRef.current;
    try {
      const [requirements, existing] = await Promise.all([
        experimentStudioApi.prerequisites(),
        experimentStudioApi.listStudies(),
      ]);
      if (loadEpochRef.current !== epoch) return;
      setPrerequisites(requirements);
      setStudies(existing);
      setError(null);
    } catch (cause) {
      if (loadEpochRef.current !== epoch) return;
      setError(failureText(cause, "Could not load Experiment Studio"));
    }
  }, []);

  useEffect(() => {
    loadEpochRef.current += 1;
    const timer = window.setTimeout(() => {
      void load();
    }, 0);
    return () => {
      window.clearTimeout(timer);
      loadEpochRef.current += 1;
    };
  }, [load]);

  const upsert = (study: StudySnapshot) => {
    setStudies((current) => [
      study,
      ...current!.filter((item) => item.protocol.study_id !== study.protocol.study_id),
    ]);
    setSelected(study);
  };

  return (
    <div className="flex-1">
      <AppHeader />
      <main className="mx-auto max-w-5xl px-5 py-8 sm:px-6">
        {selected ? (
          <StudyWorkspace
            study={selected}
            onUpdated={upsert}
            onBack={() => setSelected(null)}
          />
        ) : (
          <div className="space-y-8">
            <header className="max-w-3xl">
              <p className="text-xs font-medium uppercase tracking-[0.2em] text-accent">Personal evidence workspace</p>
              <h1 className="mt-3 text-3xl font-semibold tracking-tight sm:text-4xl">N-of-1 Experiment Studio</h1>
              <p className="mt-4 text-base leading-7 text-muted">
                Compare two qualified Fluctara programmes with a frozen outcome, balanced random assignment, washout, adherence, missingness, adverse-event capture, and readable limits.
              </p>
              <div className="mt-5 flex flex-wrap gap-2 text-xs text-muted">
                {[
                  "Protocol frozen before period one",
                  "Current safety veto",
                  "No post-hoc outcome switching",
                  "Descriptive, not causal",
                ].map((item) => <span key={item} className="rounded-full border border-border bg-surface px-3 py-1.5">{item}</span>)}
              </div>
            </header>

            <section className="rounded-xl border border-border bg-surface p-5">
              <h2 className="font-semibold">What this can and cannot tell you</h2>
              <div className="mt-4 grid gap-5 text-sm text-muted sm:grid-cols-2">
                <p><span className="font-medium text-foreground">Can:</span> keep one comparison honest, reproducible, and visible when data are missing or safety state changes.</p>
                <p><span className="font-medium text-foreground">Cannot:</span> diagnose, prove efficacy, remove expectancy effects, or generalise one person’s result to anyone else.</p>
              </div>
            </section>

            {error && (
              <section className="rounded-xl border border-red-500/30 bg-red-500/10 p-5">
                <p role="alert" className="text-sm text-red-400">{error}</p>
                <button onClick={() => void load()} className="mt-3 min-h-11 rounded-lg border border-border px-4 text-sm">Try again</button>
              </section>
            )}

            {prerequisites ? <StudyBuilder prerequisites={prerequisites} onCreated={upsert} /> : !error ? <p className="text-sm text-muted">Loading qualified programmes and outcomes…</p> : null}

            <section>
              <div className="flex items-end justify-between gap-3">
                <div><h2 className="text-xl font-semibold">Your studies</h2><p className="mt-1 text-sm text-muted">Owner-scoped frozen records, newest first.</p></div>
                <span className="text-sm text-muted">{studies?.length ?? 0}</span>
              </div>
              {studies && studies.length > 0 ? (
                <div className="mt-4 grid gap-3 sm:grid-cols-2">
                  {studies.map((study) => (
                    <button key={study.protocol.study_id} onClick={() => setSelected(study)} className="min-h-32 rounded-xl border border-border bg-surface p-4 text-left transition-colors hover:border-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
                      <span className="text-xs uppercase tracking-wide text-muted">{study.status}</span>
                      <strong className="mt-2 block">{study.protocol.title}</strong>
                      <span className="mt-2 block text-sm text-muted">{armNames(study.protocol).a} vs {armNames(study.protocol).b}</span>
                    </button>
                  ))}
                </div>
              ) : studies ? <p className="mt-4 rounded-xl border border-dashed border-border p-5 text-sm text-muted">No studies yet. Freeze a design above when the prerequisites are ready.</p> : null}
            </section>
          </div>
        )}
      </main>
    </div>
  );
}
