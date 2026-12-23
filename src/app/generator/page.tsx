// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Protocol generator: pick a goal and duration and the engine builds
// a staged entrainment blueprint (warm-up → entrainment → deepening → plateau →
// emergence) with the target frequency, intensity and carrier for each stage.
"use client";

import { failureText } from "@/lib/failure-text";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth";
import { AppHeader } from "@/components/AppHeader";
import { api, type Blueprint, type ProtocolGoal } from "@/lib/api";

const DURATIONS = [10, 20, 30, 45];

function titleCase(s: string): string {
  return s
    .split("_")
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

function mmss(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return s === 0 ? `${m}m` : `${m}m ${s}s`;
}

function GeneratorContent() {
  const [goals, setGoals] = useState<ProtocolGoal[]>([]);
  const [goal, setGoal] = useState<string | null>(null);
  const [minutes, setMinutes] = useState(20);
  const [blueprint, setBlueprint] = useState<Blueprint | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const loadEpochRef = useRef(0);
  const generateEpochRef = useRef(0);

  const load = useCallback(() => {
    const epoch = ++loadEpochRef.current;
    api
      .protocolGoals()
      .then((d) => {
        if (epoch !== loadEpochRef.current) return;
        const usable = d.goals.filter((g) => g.stages > 0);
        setGoals(usable);
        setGoal(usable[0]?.goal ?? null);
        setError(null);
      })
      .catch((e) => {
        if (epoch !== loadEpochRef.current) return;
        setError(failureText(e, "Could not load goals"));
      });
  }, []);

  useEffect(() => {
    load();
    return () => {
      loadEpochRef.current += 1;
      generateEpochRef.current += 1;
    };
  }, [load]);

  const generate = useCallback(async () => {
    if (!goal) return;
    const epoch = ++generateEpochRef.current;
    setError(null);
    setBusy(true);
    try {
      const bp = await api.generateBlueprint(goal, minutes * 60);
      if (epoch !== generateEpochRef.current) return;
      setBlueprint(bp);
    } catch (e) {
      if (epoch !== generateEpochRef.current) return;
      setError(failureText(e, "Could not generate"));
    } finally {
      if (epoch === generateEpochRef.current) {
        setBusy(false);
      }
    }
  }, [goal, minutes]);

  const totalSeconds = blueprint
    ? blueprint.stages.reduce((sum, s) => sum + s.duration_seconds, 0)
    : 0;

  return (
    <div className="flex-1">
      <AppHeader />
      <main className="mx-auto max-w-2xl px-6 py-8">
        <h2 className="text-xl font-semibold">Protocol generator</h2>
        <p className="mt-1 text-sm text-muted">
          Build a staged entrainment protocol for a goal — the engine ramps the
          target frequency across the session.
        </p>

        {error && (
          <p role="alert" className="mt-4 rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-2 text-sm text-red-400">
            {error}
          </p>
        )}

        <fieldset className="mt-6">
          <legend className="text-sm font-medium text-muted">Goal</legend>
          <div className="mt-2 flex flex-wrap gap-2">
            {goals.map((g) => (
              <button
                key={g.goal}
                type="button"
                aria-pressed={g.goal === goal}
                onClick={() => setGoal(g.goal)}
                className={`rounded-full px-4 py-1.5 text-sm transition-colors ${
                  g.goal === goal
                    ? "bg-accent text-white"
                    : "border border-border text-muted hover:text-foreground"
                }`}
              >
                {titleCase(g.goal)}
              </button>
            ))}
          </div>
        </fieldset>

        <fieldset className="mt-5">
          <legend className="text-sm font-medium text-muted">Duration</legend>
          <div className="mt-2 flex flex-wrap gap-2">
            {DURATIONS.map((d) => (
              <button
                key={d}
                type="button"
                aria-pressed={d === minutes}
                onClick={() => setMinutes(d)}
                className={`rounded-full px-4 py-1.5 text-sm transition-colors ${
                  d === minutes
                    ? "bg-accent text-white"
                    : "border border-border text-muted hover:text-foreground"
                }`}
              >
                {d} min
              </button>
            ))}
          </div>
        </fieldset>

        <button
          onClick={() => void generate()}
          disabled={busy || !goal}
          className="mt-6 rounded-full bg-gradient-to-r from-accent to-accent-2 px-6 py-2.5 text-sm font-medium text-white disabled:opacity-50"
        >
          {busy ? "Generating…" : "Generate protocol"}
        </button>

        {blueprint && (
          <section className="mt-8">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold uppercase tracking-wide text-muted">
                {titleCase(blueprint.goal)} protocol
              </h3>
              <span className="text-xs text-muted">{mmss(totalSeconds)} total</span>
            </div>
            <ol className="mt-3 space-y-2">
              {blueprint.stages.map((s, i) => (
                <li
                  key={`${s.stage}-${i}`}
                  className="rounded-xl border border-border bg-surface p-4"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-medium capitalize">{titleCase(s.stage)}</span>
                    <span className="font-mono text-sm">{s.target_hz} Hz</span>
                  </div>
                  <p className="mt-1 font-mono text-xs text-muted">
                    {mmss(s.duration_seconds)} · carrier {s.carrier_hz} Hz · {s.modulation}
                  </p>
                  <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-surface-2">
                    <div
                      className="h-full bg-gradient-to-r from-accent to-accent-2"
                      style={{ width: `${Math.round(s.intensity * 100)}%` }}
                      aria-label="Intensity"
                    />
                  </div>
                </li>
              ))}
            </ol>
          </section>
        )}
      </main>
    </div>
  );
}

/**
 * Render the staged entrainment protocol generator screen for the active account.
 *
 * @returns The authenticated generator workspace keyed per user account, or a loading placeholder while redirecting.
 */
export default function GeneratorPage() {
  const { user, hydrated } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (hydrated && !user) router.replace("/login");
  }, [hydrated, user, router]);

  if (!hydrated || !user) {
    return (
      <div className="flex-1 flex items-center justify-center text-muted">Loading…</div>
    );
  }

  return <GeneratorContent key={user.id} />;
}
