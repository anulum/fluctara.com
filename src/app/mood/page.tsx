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

import { failureText } from "@/lib/failure-text";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { onWithdrawal, refusedForChoice } from "@/lib/privacy-choice";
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

/** Render the signed-in user's mood check-in form, rolling weekly summary, and history. */
export default function MoodPage() {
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

  return <Journal key={user.id} />;
}

const INITIAL = { score: 6, energy: 6, anxiety: 4, sleep_hours: 7.5 };

/** Discard the entire form and its requests on an account change. */
function Journal() {
  const [access, setAccess] = useState<"checking" | "allowed" | "denied" | "offline">("checking");
  const [entries, setEntries] = useState<MoodEntry[]>([]);
  const [summary, setSummary] = useState<MoodSummary | null>(null);
  const [draft, setDraft] = useState(INITIAL);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const refreshEpochRef = useRef(0);

  const clear = useCallback((reason: "denied" | "offline") => {
    refreshEpochRef.current += 1;
    setEntries([]);
    setSummary(null);
    setDraft(INITIAL);
    setBusy(false);
    setError(null);
    setAccess(reason);
  }, []);

  const permitted = useCallback(async (epoch: number) => {
    try {
      const decision = await api.checkBiometricCollection();
      if (epoch !== refreshEpochRef.current) return false;
      if (decision.allowed === true) return true;
      clear("denied");
    } catch {
      if (epoch === refreshEpochRef.current) clear("offline");
    }
    return false;
  }, [clear]);

  const refresh = useCallback(async () => {
    const epoch = ++refreshEpochRef.current;
    if (!(await permitted(epoch)) || refreshEpochRef.current !== epoch) return;
    setAccess("allowed");
    return Promise.all([api.moodEntries(30), api.moodSummary(7)])
      .then(([e, s]) => {
        if (refreshEpochRef.current !== epoch) return;
        setEntries(e.entries);
        setSummary(s);
        setError(null);
      })
      .catch((err) => {
        if (refreshEpochRef.current !== epoch) return;
        if (refusedForChoice(err, "PUR-BIOMETRIC")) return clear("denied");
        setError(failureText(err, "Could not load mood"));
      });
  }, [clear, permitted]);

  useEffect(() => {
    const stop = onWithdrawal("PUR-BIOMETRIC", () => clear("denied"));
    void refresh();
    return () => {
      stop();
      refreshEpochRef.current += 1;
    };
  }, [clear, refresh]);

  const logMood = useCallback(async () => {
    const epoch = ++refreshEpochRef.current;
    setError(null);
    setBusy(true);
    try {
      if (!(await permitted(epoch)) || refreshEpochRef.current !== epoch) return;
      await api.logMood(draft);
      if (refreshEpochRef.current !== epoch) return;
      await refresh();
    } catch (e) {
      if (refreshEpochRef.current === epoch) {
        if (refusedForChoice(e, "PUR-BIOMETRIC")) return clear("denied");
        setError(failureText(e, "Could not log mood"));
      }
    } finally {
      setBusy(false);
    }
  }, [clear, draft, permitted, refresh]);

  if (access !== "allowed") {
    return (
      <div className="flex-1">
        <AppHeader />
        <main className="mx-auto max-w-2xl px-6 py-8">
          <h2 className="text-xl font-semibold">Mood journal</h2>
          <p role="status" className="mt-2 text-muted">
            {access === "checking" && "Checking your privacy choice…"}
            {access === "offline" && "Could not check your privacy choice. Try again to see your journal."}
            {access === "denied" && (
              <>To use your journal, allow biometric processing in{" "}
                <Link className="underline" href="/privacy">Privacy</Link>.
                Withdrawing consent deletes saved mood entries and questionnaire results.</>
            )}
          </p>
          {access !== "checking" && (
            <button className="mt-4 underline" onClick={() => void refresh()}>Check again</button>
          )}
        </main>
      </div>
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
          <p role="alert" className="mt-4 rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-2 text-sm text-red-400">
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

        {summary && "avg_score" in summary && (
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
