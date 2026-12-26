// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Sacred Geometry engine page
"use client";

import Link from "next/link";
import { AppHeader } from "@/components/AppHeader";
import { SacredGeometryWorkspace } from "@/components/sacred-geometry/SacredGeometryWorkspace";
import { useAuth } from "@/lib/auth";

/** Account-bound isoluminant Sacred Geometry and 13-petal visualiser page. */
export default function SacredGeometryPage() {
  const { user, hydrated } = useAuth();
  return (
    <div className="flex-1">
      <AppHeader />
      <main className="mx-auto max-w-4xl space-y-6 px-5 py-8 sm:px-6">
        <header>
          <h1 className="text-3xl font-semibold">Sacred geometry visualiser</h1>
          <p className="mt-2 text-muted">
            Isoluminant sacred-geometry patterns and 13-petal polar array paired with verified
            audible carriers (&gt;= 20 Hz).
          </p>
        </header>
        {!hydrated ? (
          <p role="status">Checking session…</p>
        ) : user ? (
          <SacredGeometryWorkspace key={user.id} />
        ) : (
          <Link href="/login" className="inline-flex min-h-11 items-center text-accent underline">
            Sign in to open the Sacred Geometry workspace
          </Link>
        )}
      </main>
    </div>
  );
}
