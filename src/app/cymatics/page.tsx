// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Authenticated cymatics creation page
"use client";
import Link from "next/link";
import { AppHeader } from "@/components/AppHeader";
import { Workspace } from "@/components/cymatics/Workspace";
import { useAuth } from "@/lib/auth";
import { useInterfaceLanguage } from "@/lib/i18n";
import { cymaticsMessages } from "@/lib/cymatics/messages";

/** Reach the complete mathematical workspace; an account transition destroys private local state. */
export default function CymaticsPage() {
  const { user, hydrated } = useAuth();
  const m = cymaticsMessages(useInterfaceLanguage());
  return <div className="flex-1"><AppHeader /><main className="mx-auto max-w-5xl space-y-6 px-5 py-8 sm:px-6">
    <header className="max-w-3xl"><h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">{m.title}</h1>
      <p className="mt-4 leading-7 text-muted">{m.intro}</p><p lang="en" translate="no" className="mt-3 rounded-lg border border-border bg-surface p-4 text-sm leading-6 text-muted">{m.limits}</p>
    </header>
    {!hydrated ? <p role="status">{m.loading}</p> : user ? <Workspace key={user.id} m={m} /> : <Link href="/login" className="inline-flex min-h-11 items-center rounded-lg bg-accent px-4 font-medium text-background">{m.signIn}</Link>}
  </main></div>;
}
