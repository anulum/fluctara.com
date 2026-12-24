// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Therapy: crisis contacts first, then the guided exercise library by
// category (expand an exercise to see its steps) and the standardised
// questionnaires with whether Fluctara may offer them.
"use client";

import { failureText } from "@/lib/failure-text";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth";
import { AppHeader } from "@/components/AppHeader";
import {
  api,
  type AssessmentMeasure,
  type CrisisContact,
  type CrisisSupport,
  type TherapyExercise,
} from "@/lib/api";

// Shown when the crisis contacts cannot be loaded, so the page never leaves someone
// without emergency guidance. The wording is the owner's approved text (2026-12-03).
const CRISIS_FALLBACK =
  "Crisis contacts could not be loaded right now. If you are in immediate danger, call 112 (EU) " +
  "or your local emergency number. If you are thinking about harming yourself, contact a crisis " +
  "line in your country or someone you trust now.";
const CRISIS_LOAD_FAILED = "Could not load crisis contacts";
const CRISIS_INCOMPLETE = "The crisis contacts response was incomplete.";

// One state for the crisis box, so a page can never show the contacts and the fallback at once.
type CrisisState =
  | { kind: "loading" }
  | { kind: "ready"; support: CrisisSupport }
  | { kind: "failed"; detail: string };

// ISO 3166-1 alpha-2 (EU included) or UN M49 digits: the forms Intl.DisplayNames accepts.
const REGION_CODE = /^(?:[A-Z]{2}|[0-9]{3})$/;

function isText(value: unknown): value is string {
  return typeof value === "string" && value.trim() !== "";
}

function isCrisisContact(value: unknown): value is CrisisContact {
  if (typeof value !== "object" || value === null) return false;
  const contact = value as Record<string, unknown>;
  return (
    isText(contact.region) &&
    REGION_CODE.test(contact.region) &&
    isText(contact.name) &&
    isText(contact.contact) &&
    isText(contact.hours)
  );
}

/**
 * Whether a crisis-resources response carries every field this page renders and at least
 * one contact, so a malformed or empty answer falls back to the static guidance instead
 * of rendering nothing or throwing.
 */
function isUsableCrisisSupport(value: unknown): value is CrisisSupport {
  if (typeof value !== "object" || value === null) return false;
  const support = value as Record<string, unknown>;
  const { emergency, helplines, directory } = support;
  if (!Array.isArray(emergency) || !Array.isArray(helplines)) return false;
  if (emergency.length + helplines.length === 0) return false;
  if (!emergency.every(isCrisisContact) || !helplines.every(isCrisisContact)) return false;
  if (typeof directory !== "object" || directory === null) return false;
  const listing = directory as Record<string, unknown>;
  return (
    isText(listing.name) &&
    isText(listing.url) &&
    listing.url.startsWith("https://") &&
    isText(listing.description) &&
    isText(support.verified_on) &&
    isText(support.note)
  );
}

// With the default "code" fallback an unknown region is shown as its code.
const regionNames = new Intl.DisplayNames(["en"], { type: "region" });

function contactLine(contact: CrisisContact): string {
  const region = String(regionNames.of(contact.region));
  return `${region} · ${contact.name}: ${contact.contact} (${contact.hours})`;
}

function titleCase(s: string): string {
  return s
    .split("_")
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

/**
 * Render the authenticated therapy library with crisis helplines loaded
 * independently from exercises, category filters, and standardised measures.
 */
export default function TherapyPage() {
  const { user, hydrated } = useAuth();
  const router = useRouter();

  const [exercises, setExercises] = useState<TherapyExercise[]>([]);
  const [categories, setCategories] = useState<string[]>([]);
  const [measures, setMeasures] = useState<AssessmentMeasure[]>([]);
  const [crisis, setCrisis] = useState<CrisisState>({ kind: "loading" });
  const [category, setCategory] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const loadEpochRef = useRef(0);

  useEffect(() => {
    if (hydrated && !user) router.replace("/login");
  }, [hydrated, user, router]);

  const load = useCallback(() => {
    const epoch = ++loadEpochRef.current;
    api
      .therapyCrisisResources()
      .then((support: unknown) => {
        if (loadEpochRef.current !== epoch) return;
        setCrisis(
          isUsableCrisisSupport(support)
            ? { kind: "ready", support }
            : { kind: "failed", detail: CRISIS_INCOMPLETE },
        );
      })
      .catch((err: unknown) => {
        if (loadEpochRef.current !== epoch) return;
        const detail = err instanceof Error && isText(err.message) ? err.message : CRISIS_LOAD_FAILED;
        setCrisis({ kind: "failed", detail });
      });
    Promise.all([
      api.therapyExercises(),
      api.therapyCategories(),
      api.therapyAssessments(),
    ])
      .then(([e, c, a]) => {
        if (loadEpochRef.current !== epoch) return;
        setError(null);
        setExercises(e.exercises);
        setCategories(c.categories);
        setMeasures(a.measures);
      })
      .catch((err) => {
        if (loadEpochRef.current !== epoch) return;
        setError(failureText(err, "Could not load therapy library"));
      });
  }, []);

  useEffect(() => {
    if (!user) return;
    load();
    return () => {
      loadEpochRef.current += 1;
    };
  }, [user, load]);

  if (!hydrated || !user) {
    return (
      <div className="flex-1 flex items-center justify-center text-muted">Loading…</div>
    );
  }

  const shown = category
    ? exercises.filter((e) => e.category === category)
    : exercises;

  return (
    <div className="flex-1">
      <AppHeader />
      <main className="mx-auto max-w-3xl px-6 py-8">
        <h2 className="text-xl font-semibold">Therapy</h2>
        <p className="mt-1 text-sm text-muted">
          Exercises drawn from CBT, DBT, ACT and related approaches to pair with your sessions.
          Not a substitute for professional care.
        </p>

        {crisis.kind === "ready" && (
          <section
            aria-labelledby="crisis-heading"
            className="mt-6 rounded-xl border border-amber-500/40 bg-amber-500/10 p-5 text-sm"
          >
            <h3 id="crisis-heading" className="font-semibold">
              Need help now?
            </h3>
            <p className="mt-1">{crisis.support.note}</p>
            <ul className="mt-3 space-y-1">
              {[...crisis.support.emergency, ...crisis.support.helplines].map((c) => (
                <li key={`${c.region}-${c.name}`}>{contactLine(c)}</li>
              ))}
            </ul>
            <p className="mt-3">
              Other countries:{" "}
              <a className="text-accent hover:underline" href={crisis.support.directory.url} rel="noopener noreferrer" target="_blank">
                {crisis.support.directory.name}
              </a>{" "}
              — {crisis.support.directory.description.toLowerCase()}. Checked {crisis.support.verified_on}.
            </p>
          </section>
        )}

        {crisis.kind === "failed" && (
          <section
            role="alert"
            aria-labelledby="crisis-fallback-heading"
            className="mt-6 rounded-xl border border-amber-500/40 bg-amber-500/10 p-5 text-sm"
          >
            <h3 id="crisis-fallback-heading" className="font-semibold">
              Need help now?
            </h3>
            <p className="mt-1">{CRISIS_FALLBACK}</p>
            <p className="mt-2 text-xs text-muted">{crisis.detail}</p>
          </section>
        )}

        {error && (
          <p role="alert" className="mt-4 rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-2 text-sm text-red-400">
            {error}
          </p>
        )}

        <div className="mt-6 flex flex-wrap gap-2">
          <button
            type="button"
            aria-pressed={category === null}
            onClick={() => setCategory(null)}
            className={`rounded-full px-3 py-1 text-sm transition-colors ${
              category === null ? "bg-accent text-white" : "border border-border text-muted hover:text-foreground"
            }`}
          >
            All
          </button>
          {categories.map((c) => (
            <button
              key={c}
              type="button"
              aria-pressed={category === c}
              onClick={() => setCategory(c)}
              className={`rounded-full px-3 py-1 text-sm transition-colors ${
                category === c ? "bg-accent text-white" : "border border-border text-muted hover:text-foreground"
              }`}
            >
              {titleCase(c)}
            </button>
          ))}
        </div>

        <ul className="mt-4 space-y-3">
          {shown.map((ex) => {
            const open = expanded === ex.id;
            return (
              <li key={ex.id} className="rounded-xl border border-border bg-surface p-5">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="font-medium">{ex.name}</p>
                    <p className="mt-1 text-xs uppercase tracking-wide text-muted">
                      {ex.framework} · {titleCase(ex.category)} · {ex.duration_minutes} min
                    </p>
                  </div>
                </div>
                <p className="mt-2 text-sm text-muted">{ex.description}</p>
                <button
                  type="button"
                  aria-expanded={open}
                  onClick={() => setExpanded(open ? null : ex.id)}
                  className="mt-3 text-sm text-accent hover:underline"
                >
                  {open ? "Hide steps" : `Show ${ex.steps.length} steps`}
                </button>
                {open && (
                  <ol className="mt-3 list-decimal space-y-1 pl-5 text-sm text-muted">
                    {ex.steps.map((s, i) => (
                      <li key={i}>{s}</li>
                    ))}
                  </ol>
                )}
              </li>
            );
          })}
        </ul>

        {measures.length > 0 && (
          <section className="mt-8">
            <h3 className="text-sm font-semibold uppercase tracking-wide text-muted">
              Standardised questionnaires
            </h3>
            <ul className="mt-3 grid gap-2 sm:grid-cols-2">
              {measures.map((m) => (
                <li
                  key={m.id}
                  className="rounded-lg border border-border bg-surface px-4 py-2 text-sm"
                >
                  <span className="font-medium">{m.name}</span>{" "}
                  <span className="text-muted">— {m.full_name}</span>
                  <span className="mt-1 block font-mono text-xs text-muted">
                    range {m.min}–{m.max}
                  </span>
                  {!m.available && (
                    <span className="mt-1 block text-xs text-muted">
                      Not offered: {m.unavailable_reason}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          </section>
        )}
      </main>
    </div>
  );
}
