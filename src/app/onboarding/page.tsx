// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — First-run onboarding: collect goals, experience and safety
// contraindications, then show the engine's personalised preset + warnings.
"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth";
import { AppHeader } from "@/components/AppHeader";
import { api, type OnboardingResult } from "@/lib/api";

const EXPERIENCE_HELP: Record<string, string> = {
  beginner: "New to entrainment — gentler ramps and shorter sessions.",
  intermediate: "Comfortable with binaural/isochronic audio.",
  advanced: "Wants the full protocol range, including gamma.",
};

/** Title-case a snake_case catalogue key for display. */
function humanize(key: string): string {
  const s = key.replace(/_/g, " ");
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function toggle(list: string[], value: string): string[] {
  return list.includes(value)
    ? list.filter((v) => v !== value)
    : [...list, value];
}

export default function OnboardingPage() {
  const { user, hydrated } = useAuth();
  const router = useRouter();

  const [goals, setGoals] = useState<Record<string, string>>({});
  const [levels, setLevels] = useState<string[]>([]);
  const [contraindications, setContraindications] = useState<string[]>([]);

  const [selectedGoals, setSelectedGoals] = useState<string[]>([]);
  const [experience, setExperience] = useState("beginner");
  const [flags, setFlags] = useState<string[]>([]);
  const [usesHeadphones, setUsesHeadphones] = useState(true);
  const [age, setAge] = useState("");
  const [acceptsTerms, setAcceptsTerms] = useState(false);

  const [result, setResult] = useState<OnboardingResult | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (hydrated && !user) router.replace("/login");
  }, [hydrated, user, router]);

  const load = useCallback(() => {
    Promise.all([
      api.onboardingGoals(),
      api.onboardingExperienceLevels(),
      api.onboardingContraindications(),
    ])
      .then(([g, l, c]) => {
        setGoals(g.goals);
        setLevels(l.levels);
        setContraindications(c.contraindications);
      })
      .catch((e) =>
        setError(e instanceof Error ? e.message : "Could not load onboarding"),
      );
  }, []);

  useEffect(() => {
    if (user) load();
  }, [user, load]);

  const submit = useCallback(async () => {
    setError(null);
    setSubmitting(true);
    try {
      const res = await api.submitOnboarding({
        goals: selectedGoals,
        experience,
        contraindications: flags,
        uses_headphones: usesHeadphones,
        accepts_terms: acceptsTerms,
        age: age ? Number(age) : null,
      });
      setResult(res);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not complete onboarding");
    } finally {
      setSubmitting(false);
    }
  }, [selectedGoals, experience, flags, usesHeadphones, acceptsTerms, age]);

  if (!hydrated || !user) {
    return (
      <div className="flex-1 flex items-center justify-center text-muted">Loading…</div>
    );
  }

  return (
    <div className="flex-1">
      <AppHeader />
      <main className="mx-auto max-w-2xl px-6 py-8">
        <h2 className="text-xl font-semibold">Welcome to Fluctara</h2>
        <p className="mt-1 text-sm text-muted">
          Tell us what you want and we&apos;ll recommend a starting protocol —
          and flag anything to avoid for your safety.
        </p>

        {error && (
          <p className="mt-4 rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-2 text-sm text-red-400">
            {error}
          </p>
        )}

        {result ? (
          <section className="mt-6 rounded-xl border border-border bg-surface p-6">
            <h3 className="text-sm font-semibold uppercase tracking-wide text-muted">
              Your recommendation
            </h3>
            <p className="mt-2 font-mono text-2xl">
              {humanize(result.recommended_preset)}
            </p>
            {result.warnings.length > 0 && (
              <ul className="mt-4 space-y-2" aria-label="Safety warnings">
                {result.warnings.map((w) => (
                  <li
                    key={w}
                    className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-sm text-amber-400"
                  >
                    {w}
                  </li>
                ))}
              </ul>
            )}
            <div className="mt-6 flex gap-3">
              <Link
                href="/session"
                className="rounded-full bg-gradient-to-r from-accent to-accent-2 px-6 py-2.5 text-sm font-medium text-white"
              >
                Start a session
              </Link>
              <button
                onClick={() => setResult(null)}
                className="rounded-full border border-border px-6 py-2.5 text-sm text-muted hover:text-foreground"
              >
                Adjust answers
              </button>
            </div>
          </section>
        ) : (
          <div className="mt-6 space-y-6">
            <fieldset className="rounded-xl border border-border bg-surface p-5">
              <legend className="px-2 text-sm font-medium text-muted">Goals</legend>
              <div className="flex flex-wrap gap-2">
                {Object.keys(goals).map((g) => {
                  const on = selectedGoals.includes(g);
                  return (
                    <button
                      key={g}
                      type="button"
                      aria-pressed={on}
                      onClick={() => setSelectedGoals((s) => toggle(s, g))}
                      className={`rounded-full px-4 py-1.5 text-sm transition-colors ${
                        on
                          ? "bg-accent text-white"
                          : "border border-border text-muted hover:text-foreground"
                      }`}
                    >
                      {humanize(g)}
                    </button>
                  );
                })}
              </div>
            </fieldset>

            <fieldset className="rounded-xl border border-border bg-surface p-5">
              <legend className="px-2 text-sm font-medium text-muted">Experience</legend>
              <label className="block text-sm text-muted">
                <select
                  value={experience}
                  onChange={(e) => setExperience(e.target.value)}
                  aria-label="Experience"
                  className="w-full rounded-lg border border-border bg-surface-2 px-3 py-2 text-foreground"
                >
                  {levels.map((l) => (
                    <option key={l} value={l}>
                      {humanize(l)}
                    </option>
                  ))}
                </select>
                <span className="mt-2 block text-xs">{EXPERIENCE_HELP[experience]}</span>
              </label>
            </fieldset>

            <fieldset className="rounded-xl border border-border bg-surface p-5">
              <legend className="px-2 text-sm font-medium text-muted">
                Health flags (for your safety)
              </legend>
              <div className="space-y-2">
                {contraindications.map((c) => (
                  <label key={c} className="flex items-center gap-3 text-sm">
                    <input
                      type="checkbox"
                      checked={flags.includes(c)}
                      onChange={() => setFlags((f) => toggle(f, c))}
                      className="accent-accent"
                    />
                    <span>{humanize(c)}</span>
                  </label>
                ))}
              </div>
            </fieldset>

            <fieldset className="rounded-xl border border-border bg-surface p-5">
              <legend className="px-2 text-sm font-medium text-muted">About you</legend>
              <label className="flex items-center justify-between gap-3 text-sm text-muted">
                <span>I listen with headphones</span>
                <input
                  type="checkbox"
                  checked={usesHeadphones}
                  onChange={(e) => setUsesHeadphones(e.target.checked)}
                  aria-label="Uses headphones"
                  className="accent-accent"
                />
              </label>
              <label className="mt-3 flex items-center justify-between gap-3 text-sm text-muted">
                <span>Age (optional)</span>
                <input
                  type="number"
                  min={0}
                  max={120}
                  value={age}
                  onChange={(e) => setAge(e.target.value)}
                  aria-label="Age"
                  className="w-24 rounded-lg border border-border bg-surface-2 px-3 py-1.5 text-right font-mono text-foreground"
                />
              </label>
            </fieldset>

            <label className="flex items-center gap-3 text-sm text-muted">
              <input
                type="checkbox"
                checked={acceptsTerms}
                onChange={(e) => setAcceptsTerms(e.target.checked)}
                aria-label="Accept terms"
                className="accent-accent"
              />
              <span>
                I understand entrainment audio is wellness, not medical advice, and
                accept the terms.
              </span>
            </label>

            <button
              onClick={() => void submit()}
              disabled={!acceptsTerms || submitting}
              className="rounded-full bg-gradient-to-r from-accent to-accent-2 px-6 py-2.5 text-sm font-medium text-white disabled:opacity-50"
            >
              {submitting ? "Personalising…" : "Get my recommendation"}
            </button>
          </div>
        )}
      </main>
    </div>
  );
}
