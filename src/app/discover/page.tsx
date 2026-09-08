// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Discover shared destinations and explicit availability states
"use client";

import { useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth";
import { FeatureAvailability } from "@/components/FeatureAvailability";
import { AppHeader } from "@/components/AppHeader";
import {
  UNAVAILABLE_COUNT,
  featuresByCategory,
  type Feature,
} from "@/lib/features";

function LiveCard({ f }: { f: Feature }) {
  return (
    <Link
      href={f.href ?? "#"}
      className="block rounded-xl border border-border bg-surface p-4 transition-colors hover:border-accent/60"
    >
      <div className="flex items-center justify-between">
        <p className="font-medium">{f.label}</p>
        <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide text-emerald-400">
          {f.status === "lab" ? "Lab · setup required" : f.status === "preview" ? "Preview" : "Available"}
        </span>
      </div>
      <p className="mt-1 text-xs text-muted">{f.description}</p>
      <FeatureAvailability feature={f} />
    </Link>
  );
}

function LockedCard({ f }: { f: Feature }) {
  return (
    <div
      aria-disabled="true"
      className="rounded-xl border border-dashed border-border bg-surface/50 p-4 opacity-80"
    >
      <div className="flex items-center justify-between">
        <p className="font-medium text-muted">{f.label}</p>
        <span className="inline-flex items-center gap-1 rounded-full border border-border px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide text-muted">
          <svg width="9" height="9" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path
              d="M6 10V8a6 6 0 1 1 12 0v2m-9 0h6a3 3 0 0 1 3 3v5a3 3 0 0 1-3 3H9a3 3 0 0 1-3-3v-5a3 3 0 0 1 3-3Z"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
          Unavailable
        </span>
      </div>
      <p className="mt-1 text-xs text-muted">{f.description}</p>
      {f.blockedOn && (
        <p className="mt-2 text-[11px] text-muted/70">Needs: {f.blockedOn}</p>
      )}
    </div>
  );
}

export default function DiscoverPage() {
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

  const groups = featuresByCategory();

  return (
    <div className="flex-1">
      <AppHeader />
      <main className="mx-auto max-w-4xl px-6 py-8">
        <h2 className="text-xl font-semibold">Discover</h2>
        <p className="mt-1 text-sm text-muted">
          Listening, account tools and experimental workspaces. Preview and lab labels
          describe the tool, independently of your membership. {UNAVAILABLE_COUNT} planned
          capabilities are unavailable; upgrading does not activate them.
        </p>

        <div className="mt-6 space-y-8">
          {groups.map((g) => (
            <section key={g.category}>
              <h3 className="text-sm font-semibold uppercase tracking-wide text-muted">
                {g.category}
              </h3>
              <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {g.items.map((f) =>
                  f.status !== "unavailable" ? (
                    <LiveCard key={f.key} f={f} />
                  ) : (
                    <LockedCard key={f.key} f={f} />
                  ),
                )}
              </div>
            </section>
          ))}
        </div>
      </main>
    </div>
  );
}
