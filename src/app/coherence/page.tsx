// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Coherence page
"use client";

import Link from "next/link";
import { AppHeader } from "@/components/AppHeader";
import { CoherenceWorkspace } from "@/components/coherence/CoherenceWorkspace";
import { useAuth } from "@/lib/auth";

/** Account-bound Coherence simulator page with explicit PUR-BIOMETRIC and provenance boundaries. */
export default function CoherencePage() {
  const { user, hydrated } = useAuth();
  return (
    <div className="flex-1">
      <AppHeader />
      <main className="mx-auto max-w-4xl space-y-6 px-5 py-8 sm:px-6">
        <header>
          <h1 className="text-3xl font-semibold">Coherence simulator</h1>
          <p className="mt-2 text-muted">
            Explore a sixteen-layer Kuramoto simulation. Optional manual input needs your biometric
            privacy choice. This page does not read a sensor.
          </p>
        </header>
        {!hydrated ? (
          <p role="status">Checking session…</p>
        ) : user ? (
          <CoherenceWorkspace key={user.id} />
        ) : (
          <Link href="/login" className="inline-flex min-h-11 items-center text-accent underline">
            Sign in to open the Coherence simulator
          </Link>
        )}
      </main>
    </div>
  );
}
