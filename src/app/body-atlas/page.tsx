// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Living Somatic Body Atlas page
"use client";

import Link from "next/link";
import { AppHeader } from "@/components/AppHeader";
import { BodyAtlasWorkspace } from "@/components/body-atlas/BodyAtlasWorkspace";
import { useAuth } from "@/lib/auth";
import { accountTimeZone, browserTimeZone } from "@/lib/account-time-zone";

/** Account-bound Living Somatic Body Atlas page with explicit cultural/esoteric epistemic badges. */
export default function BodyAtlasPage() {
  const { user, hydrated } = useAuth();
  return (
    <div className="flex-1">
      <AppHeader />
      <main className="mx-auto max-w-4xl space-y-6 px-5 py-8 sm:px-6">
        <header>
          <h1 className="text-3xl font-semibold">Living somatic body atlas</h1>
          <p className="mt-2 text-muted">
            Contemplative symbolic correspondences across seven chakra traditions, twelve local-time
            TCM meridians, and sixteen SCPN layers.
          </p>
        </header>
        {!hydrated ? (
          <p role="status">Checking session…</p>
        ) : user ? (
          <BodyAtlasWorkspace key={user.id} zone={accountTimeZone(user) ?? browserTimeZone()} />
        ) : (
          <Link href="/login" className="inline-flex min-h-11 items-center text-accent underline">
            Sign in to open the Living Somatic Body Atlas
          </Link>
        )}
      </main>
    </div>
  );
}
