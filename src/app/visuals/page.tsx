// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Authenticated visual capability gallery
"use client";

import { failureText } from "@/lib/failure-text";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { AppHeader } from "@/components/AppHeader";
import { VisualGallery } from "@/components/visuals/VisualGallery";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import type { VisualCatalogue } from "@/lib/visual-catalogue";

/** Load only the read-only catalogue; a failed request never starts a renderer. */
export default function VisualsPage() {
  const { user, hydrated } = useAuth();
  const router = useRouter();
  const [catalogue, setCatalogue] = useState<VisualCatalogue | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    if (hydrated && !user) router.replace("/login");
  }, [hydrated, user, router]);

  useEffect(() => {
    if (!hydrated || !user) return;
    let current = true;
    api.visualCatalogue()
      .then((value) => {
        if (current) {
          setCatalogue(value);
          setError(null);
        }
      })
      .catch((reason: unknown) => {
        if (current) setError(failureText(reason, "Visual definitions could not be loaded"));
      })
      .finally(() => {
        if (current) setLoading(false);
      });
    return () => { current = false; };
  }, [hydrated, user, reload]);

  const retry = useCallback(() => {
    setLoading(true);
    setError(null);
    setReload((value) => value + 1);
  }, []);

  if (!hydrated || !user) return <div className="flex-1 p-6 text-muted">Loading…</div>;

  return (
    <div className="flex-1">
      <AppHeader />
      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
        <h1 className="text-2xl font-semibold">Visual gallery</h1>
        {loading ? <p className="mt-5 text-muted" role="status">Loading visual definitions…</p> : null}
        {error ? (
          <div role="alert" className="mt-5 rounded-xl border border-amber-500/40 p-4">
            <p>Visual definitions are unavailable: {error}</p>
            <button type="button" onClick={retry} className="mt-3 min-h-11 rounded-lg border border-border px-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
              Retry loading
            </button>
          </div>
        ) : null}
        {!loading && !error && catalogue ? <VisualGallery catalogue={catalogue} /> : null}
      </main>
    </div>
  );
}
