// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Gamma (GENUS): the 40 Hz gamma-entrainment protocol specification,
// its safety contraindications, the peer-reviewed research it rests on, and the
// cognitive test battery used to measure its effect.
"use client";

import { failureText } from "@/lib/failure-text";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth";
import { AppHeader } from "@/components/AppHeader";
import { CognitiveBatteryRunner } from "@/components/gamma/CognitiveBatteryRunner";
import { api, type GenusProtocol } from "@/lib/api";

function titleCase(s: string): string {
  return s
    .split("_")
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

function GammaContent() {
  const [protocol, setProtocol] = useState<GenusProtocol | null>(null);
  const [tests, setTests] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const loadEpochRef = useRef(0);

  const load = useCallback(() => {
    const epoch = ++loadEpochRef.current;
    Promise.all([api.genusProtocol(), api.genusTests()])
      .then(([p, t]) => {
        if (epoch !== loadEpochRef.current) return;
        setProtocol(p);
        setTests(t.tests);
        setError(null);
      })
      .catch((e) => {
        if (epoch !== loadEpochRef.current) return;
        setError(failureText(e, "Could not load the protocol"));
      });
  }, []);

  useEffect(() => {
    load();
    return () => {
      loadEpochRef.current += 1;
    };
  }, [load]);

  return (
    <div className="flex-1">
      <AppHeader />
      <main className="mx-auto max-w-2xl px-6 py-8">
        <h2 className="text-xl font-semibold">Gamma (GENUS)</h2>
        <p className="mt-1 text-sm text-muted">
          40 Hz gamma entrainment using sensory stimulation. Wellness, not medical
          treatment — review the contraindications first.
        </p>

        {error && (
          <p role="alert" className="mt-4 rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-2 text-sm text-red-400">
            {error}
          </p>
        )}

        {protocol && (
          <>
            <section className="mt-6 rounded-xl border border-border bg-surface p-6">
              <div className="flex items-baseline justify-between">
                <p className="font-medium">{protocol.name}</p>
                <p className="font-mono text-2xl">{protocol.frequency_hz} Hz</p>
              </div>
              <p className="mt-1 font-mono text-xs uppercase tracking-wide text-muted">
                {protocol.duration_min} min · {protocol.modality.replace(/_/g, " + ")}
              </p>
              <p className="mt-3 text-sm text-muted">{protocol.description}</p>
              <Link href="/protocol-audio#gamma" className="mt-3 inline-block text-sm font-medium underline">
                Render 40 Hz gamma audio
              </Link>
            </section>

            {protocol.contraindications.length > 0 && (
              <section lang="en" translate="no" className="mt-4 rounded-xl border border-amber-500/30 bg-amber-500/10 p-4">
                <p className="text-sm font-medium text-amber-400">Do not use if you have</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {protocol.contraindications.map((c) => (
                    <span
                      key={c}
                      className="rounded-full border border-amber-500/40 px-3 py-1 text-xs text-amber-400"
                    >
                      {titleCase(c)}
                    </span>
                  ))}
                </div>
              </section>
            )}

            <section className="mt-6">
              <h3 className="text-sm font-semibold uppercase tracking-wide text-muted">
                Cognitive battery
              </h3>
              <p className="mt-1 text-xs text-muted">
                Assessments used to measure the protocol&apos;s effect over time.
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                {tests.map((t) => (
                  <span
                    key={t}
                    className="rounded-full border border-border bg-surface px-3 py-1 text-xs"
                  >
                    {titleCase(t)}
                  </span>
                ))}
              </div>
            </section>

            <div className="mt-6">
              <CognitiveBatteryRunner />
            </div>

            {protocol.research_refs.length > 0 && (
              <section className="mt-6">
                <h3 className="text-sm font-semibold uppercase tracking-wide text-muted">
                  Research
                </h3>
                <ul className="mt-3 space-y-1 text-sm text-muted">
                  {protocol.research_refs.map((r) => (
                    <li key={r}>• {r}</li>
                  ))}
                </ul>
              </section>
            )}
          </>
        )}
      </main>
    </div>
  );
}

/**
 * Render the 40 Hz gamma (GENUS) protocol, contraindications and the interactive cognitive tasks.
 *
 * @returns The authenticated gamma specification view keyed per user account, or a loading placeholder while redirecting.
 */
export default function GammaPage() {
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

  return <GammaContent key={user.id} />;
}
