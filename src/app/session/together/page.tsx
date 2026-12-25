// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Authenticated /session/together collective listening page
"use client";

import Link from "next/link";
import { AppHeader } from "@/components/AppHeader";
import { TogetherWorkspace } from "@/components/together/Workspace";
import { useAuth } from "@/lib/auth";
import { useInterfaceLanguage } from "@/lib/i18n";
import { togetherMessages } from "@/lib/together/messages";

/** Discoverable account-owned collective listening room; a new account remounts all room state. */
export default function TogetherSessionPage() {
  const { user, hydrated } = useAuth();
  const m = togetherMessages(useInterfaceLanguage());

  return (
    <div className="flex-1">
      <AppHeader />
      <main className="mx-auto max-w-4xl space-y-6 px-5 py-8 sm:px-6">
        <header>
          <h1 className="text-3xl font-semibold">{m.title}</h1>
          <p className="mt-3 text-muted">{m.intro}</p>
          <p lang="en" translate="no" className="mt-3 rounded-lg border border-border p-4 text-sm">{m.privacyNotice}</p>
        </header>

        {!hydrated ? (
          <p role="status">{m.checking}</p>
        ) : user ? (
          <TogetherWorkspace
            key={user.id}
            account={user.id}
            defaultDisplayName={user.display_name || user.email}
            messages={m}
          />
        ) : (
          <Link className="inline-flex min-h-11 items-center text-accent underline" href="/login">
            {m.signIn}
          </Link>
        )}

        <nav className="flex flex-wrap gap-5" aria-label={m.title}>
          <Link className="inline-flex min-h-11 items-center text-accent underline" href="/session">
            {m.soloSessionLink}
          </Link>
        </nav>
      </main>
    </div>
  );
}
