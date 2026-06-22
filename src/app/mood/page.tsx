// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Mood journal: log how you feel (mood, energy, anxiety and sleep),
// see a rolling weekly summary and your recent history. Pairs with the therapy
// library to track whether the practice is helping over time.
"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth";
import { AppHeader } from "@/components/AppHeader";
import {
  api,
  type MoodEntry,
  type MoodSummary,
} from "@/lib/api";

const SLIDERS: { key: "score" | "energy" | "anxiety"; label: string }[] = [
  { key: "score", label: "Mood" },
  { key: "energy", label: "Energy" },
  { key: "anxiety", label: "Anxiety" },
];

export default function MoodPage() {
  const { user, hydrated } = useAuth();
  const router = useRouter();

  const [entries, setEntries] = useState<MoodEntry[]>([]);
  const [summary, setSummary] = useState<MoodSummary | null>(null);
  const [draft, setDraft] = useState({ score: 6, energy: 6, anxiety: 4, sleep_hours: 7.5 });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (hydrated && !user) router.replace("/login");
  }, [hydrated, user, router]);

  const refresh = useCallback(() => {
    return Promise.all([api.moodEntries(30), api.moodSummary(7)])
      .then(([e, s]) => {
        setEntries(e.entries);
        setSummary(s);
      })
      .catch((err) => setError(err instanceof Error ? err.message : "Could not load mood"));
  }, []);

  useEffect(() => {
    if (user) void refresh();
  }, [user, refresh]);

  const logMood = useCallback(async () => {
    setError(null);
    setBusy(true);
    try {
      await api.logMood(draft);
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not log mood");
    } finally {
      setBusy(false);
    }
  }, [draft, refresh]);

  if (!hydrated || !user) {
    return (
      <div className="flex-1 flex items-center justify-center text-muted">Loading…</div>
    );
  }

  return (
    <div className="flex-1">
      <AppHeader />
      <main className="mx-auto max-w-2xl px-6 py-8">
        <h2 className="text-xl font-semibold">Mood journal</h2>
        <p className="mt-1 text-sm text-muted">
          A quick check-in after a session helps you see what is working.
        </p>

        {error && (
          <p className="mt-4 rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-2 text-sm text-red-400">
            {error}
          </p>
        )}

        <section className="mt-6 rounded-xl border border-border bg-surface p-5">
          {SLIDERS.map((s) => (
            <label key={s.key} className="mb-4 block text-sm">
              <span className="flex justify-between text-muted">
                <span>{s.label}</span>
                <span className="font-mono text-foreground">{draft[s.key]}</span>
              </span>
              <input
                type="range"
                min={1}
                max={10}
                value={draft[s.key]}
                onChange={(e) => setDraft((d) => ({ ...d, [s.key]: Number(e.target.value) }))}
                aria-label={s.label}
                className="mt-1 w-full accent-accent"
              />
            </label>
          ))}
          <label className="flex items-center justify-between gap-3 text-sm text-muted">
            <span>Sleep last night (hours)</span>
            <input
              type="number"
              min={0}
              max={24}
              step={0.5}
              value={draft.sleep_hours}
              onChange={(e) =>
                setDraft((d) => ({ ...d, sleep_hours: Number(e.target.value) }))
              }
              aria-label="Sleep hours"
              className="w-24 rounded-lg border border-border bg-surface-2 px-3 py-1.5 text-right font-mono text-foreground"
            />
          </label>
          <button
            onClick={() => void logMood()}
            disabled={busy}
            className="mt-5 rounded-full bg-gradient-to-r from-accent to-accent-2 px-6 py-2.5 text-sm font-medium text-white disabled:opacity-50"
          >
            {busy ? "Saving…" : "Log mood"}
          </button>
        </section>

        {summary && summary.entries > 0 && (
          <section className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[
              { label: "Mood", value: summary.avg_score },
              { label: "Energy", value: summary.avg_energy },
              { label: "Anxiety", value: summary.avg_anxiety },
              { label: "Sleep", value: summary.avg_sleep_hours },
            ].map((m) => (
              <div key={m.label} className="rounded-xl border border-border bg-surface p-4 text-center">
                <p className="font-mono text-2xl">{Math.round(m.value * 10) / 10}</p>
                <p className="mt-1 text-xs text-muted">{m.label} · {summary.period_days}d avg</p>
              </div>
            ))}
          </section>
        )}

        {entries.length > 0 && (
          <section className="mt-8">
            <h3 className="text-sm font-semibold uppercase tracking-wide text-muted">
              History
            </h3>
            <ul className="mt-3 space-y-2">
              {entries.map((e) => (
                <li
                  key={e.id}
                  className="flex items-center justify-between rounded-lg border border-border bg-surface px-4 py-2 text-sm"
                >
                  <span className="font-mono text-xs text-muted">
                    {e.timestamp.slice(0, 16).replace("T", " ")}
                  </span>
                  <span className="font-mono text-xs">
                    mood {e.score} · energy {e.energy} · anxiety {e.anxiety} · {e.sleep_hours}h
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}
      </main>
    </div>
  );
}
