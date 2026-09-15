// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Session history page
"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { AppHeader } from "@/components/AppHeader";
import { SessionHistoryPanel } from "@/components/SessionHistoryPanel";
import { useAuth } from "@/lib/auth";

/** Present owner-only history, correction, comparison and recovery controls. */
export default function HistoryPage() {
  const { user, hydrated } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (hydrated && !user) router.replace("/login");
  }, [hydrated, router, user]);

  if (!hydrated || !user) {
    return <div className="flex-1 p-8 text-muted">Loading…</div>;
  }

  return (
    <div className="flex-1">
      <AppHeader />
      <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
        <h1 className="text-2xl font-semibold">Session history and recovery</h1>
        <p className="mt-2 max-w-3xl text-sm text-muted">
          Review original compiled setups, delivery receipts and your observations. Reconstruction rechecks current availability and safety and never starts playback automatically.
        </p>
        <div className="mt-8">
          <SessionHistoryPanel ownerId={user.id} />
        </div>
      </main>
    </div>
  );
}
