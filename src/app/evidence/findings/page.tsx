// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Authenticated source-bound evidence findings workspace
"use client";
import Link from "next/link";
import { useSyncExternalStore } from "react";
import { AppHeader } from "@/components/AppHeader";
import { Workspace } from "@/components/evidence-findings/Workspace";
import { useAuth } from "@/lib/auth";
import { useInterfaceLanguage } from "@/lib/i18n";
import { findingSessionGeneration } from "@/lib/evidence-findings/client";
import { findingMessages } from "@/lib/evidence-findings/messages";
import { subscribeSessionChanges } from "@/lib/session-transition";

function serverGeneration() { return "initial"; }

/** Discover the entire reported-finding lifecycle; account transitions discard all private state. */
export default function EvidenceFindingsPage() {
  const { user, hydrated } = useAuth(), language = useInterfaceLanguage(), m = findingMessages(language);
  const generation = useSyncExternalStore(subscribeSessionChanges, findingSessionGeneration, serverGeneration);
  return <div className="flex-1"><AppHeader /><main className="mx-auto max-w-5xl space-y-6 px-5 py-8 sm:px-6">
    <header><h1 className="text-3xl font-semibold">{m.title}</h1><p className="mt-3 text-muted">{m.intro}</p><p lang="en" translate="no" className="mt-3 rounded-lg border border-border p-4 text-sm">{m.limits}</p></header>
    {!hydrated ? <p role="status">{m.checking}</p> : user ? <Workspace key={user.id + ":" + generation} account={user.id} generation={generation} messages={m} language={language} /> : <Link className="inline-flex min-h-11 items-center text-accent underline" href="/login">{m.signIn}</Link>}
    <nav className="flex flex-wrap gap-5" aria-label={m.title}><Link className="min-h-11 text-accent underline" href="/maps">{m.evidenceLink}</Link><Link className="min-h-11 text-accent underline" href="/evidence/claims">{m.claimsLink}</Link></nav>
  </main></div>;
}
