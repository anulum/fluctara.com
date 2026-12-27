// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Authenticated progress overview page
"use client";
import Link from "next/link";
import { AppHeader } from "@/components/AppHeader";
import { Workspace } from "@/components/progress/Workspace";
import { DiscoveryIntelligencePanel } from "@/components/discovery/DiscoveryIntelligencePanel";
import { useAuth } from "@/lib/auth";
import { useInterfaceLanguage } from "@/lib/i18n";
import { progressMessages } from "@/lib/progress/messages";

/** Discoverable account-owned progress; a new account remounts all personal read state. */
export default function ProgressPage() {
  const { user, hydrated } = useAuth(), m = progressMessages(useInterfaceLanguage());
  return <div className="flex-1"><AppHeader /><main className="mx-auto max-w-4xl space-y-6 px-5 py-8 sm:px-6">
    <header><h1 className="text-3xl font-semibold">{m.title}</h1><p className="mt-3 text-muted">{m.intro}</p><p lang="en" translate="no" className="mt-3 rounded-lg border border-border p-4 text-sm">{m.limits}</p></header>
    {!hydrated ? <p role="status">{m.checking}</p> : user ? <><Workspace key={user.id} account={user.id} messages={m} /><DiscoveryIntelligencePanel key={`discovery-${user.id}`} account={user.id} /></> : <Link className="inline-flex min-h-11 items-center text-accent underline" href="/login">{m.signIn}</Link>}
    <nav className="flex flex-wrap gap-5" aria-label={m.title}><Link className="min-h-11 text-accent underline" href="/rewards">{m.rewardsLink}</Link><Link className="min-h-11 text-accent underline" href="/analytics">{m.analyticsLink}</Link></nav>
  </main></div>;
}
