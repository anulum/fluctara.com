// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Authenticated experimental geometry page
"use client";

import Link from "next/link";
import { AppHeader } from "@/components/AppHeader";
import { Workspace } from "@/components/ssgf/Workspace";
import { useAuth } from "@/lib/auth";
import { useInterfaceLanguage } from "@/lib/i18n";
import { ssgfMessages } from "@/lib/ssgf/messages";

/** Mount an isolated workbench for the current account, with English and Slovak text. */
export default function SsgfPage() {
  const { user, hydrated } = useAuth();
  const messages = ssgfMessages(useInterfaceLanguage());
  return <div className="flex-1">
    <AppHeader />
    <main className="mx-auto max-w-5xl space-y-6 px-5 py-8 sm:px-6">
      <header>
        <p className="text-xs font-medium uppercase tracking-[0.2em] text-accent">{messages.lab}</p>
        <h1 className="mt-3 text-3xl font-semibold tracking-tight">{messages.title}</h1>
        <p className="mt-4 max-w-3xl leading-7 text-muted">{messages.intro}</p>
        <p lang="en" translate="no" className="mt-3 rounded-lg border border-border bg-surface p-4 text-sm leading-6 text-muted">{messages.limits}</p>
      </header>
      {!hydrated ? <p role="status">{messages.waitAuth}</p> : user ? <Workspace key={user.id} messages={messages} /> :
        <Link href="/login" className="inline-flex min-h-11 items-center rounded-lg bg-accent px-4 font-medium text-background">{messages.signIn}</Link>}
    </main>
  </div>;
}
