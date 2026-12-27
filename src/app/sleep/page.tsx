// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Reported journal
"use client";
import Link from "next/link";
import { AppHeader } from "@/components/AppHeader";
import { Workspace } from "@/components/sleep/Workspace";
import { useAuth } from "@/lib/auth";
import { useInterfaceLanguage } from "@/lib/i18n";
import { sleepMessages } from "@/lib/sleep/messages";

/** Account-bound journal page with explicit pending and anonymous boundaries. */
export default function SleepPage() {
  const { user, hydrated } = useAuth(), m = sleepMessages(useInterfaceLanguage());
  return <div className="flex-1"><AppHeader /><main className="mx-auto max-w-4xl space-y-6 px-5 py-8 sm:px-6">
    <header><h1 className="text-3xl font-semibold">{m.title}</h1><p className="mt-3 text-muted">{m.intro}</p>
      <p lang="en" translate="no" className="mt-3 rounded-lg border border-border p-4 text-sm">{m.limits}</p></header>
    {!hydrated ? <p role="status">{m.checking}</p> : user ? <Workspace key={user.id} account={user.id} m={m} /> : <Link href="/login" className="inline-flex min-h-11 items-center text-accent underline">{m.signIn}</Link>}
  </main></div>;
}
