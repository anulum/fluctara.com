// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Authenticated calibration passport page
"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { AppHeader } from "@/components/AppHeader";
import { Workspace } from "@/components/calibration/Workspace";
import { useAuth } from "@/lib/auth";
import { calibrationMessages } from "@/lib/calibration-messages";
import { useInterfaceLanguage } from "@/lib/i18n";
import { onWithdrawal } from "@/lib/privacy-choice";

/** Retire the passport, unsaved checks and active probes when the account or its choices change. */
export default function CalibrationPage() {
  const { user, hydrated } = useAuth();
  const messages = calibrationMessages(useInterfaceLanguage());
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    // Remount before fetching again so even a failed read cannot expose the old revision.
    const reset = () => setRevision((current) => current + 1);
    const stopBiometric = onWithdrawal("PUR-BIOMETRIC", reset);
    const stopPersonalisation = onWithdrawal("PUR-PERSONALISE", reset);
    return () => { stopBiometric(); stopPersonalisation(); };
  }, []);
  return (
    <div className="flex-1">
      <AppHeader />
      <main className="mx-auto max-w-4xl space-y-6 px-5 py-8 sm:px-6">
        <header className="max-w-3xl">
          <p className="text-xs font-medium uppercase tracking-[0.2em] text-accent">{messages.kicker}</p>
          <h1 className="mt-3 text-3xl font-semibold tracking-tight sm:text-4xl">{messages.title}</h1>
          <p className="mt-4 leading-7 text-muted">{messages.intro}</p>
          <p lang="en" translate="no" className="mt-3 rounded-lg border border-border bg-surface p-4 text-sm leading-6 text-muted">{messages.limits}</p>
        </header>
        {!hydrated ? <p role="status">{messages.waitAuth}</p> : user ? (
          <Workspace key={`${user.id}:${revision}`} messages={messages} />
        ) : <Link href="/login" className="inline-flex min-h-11 items-center rounded-lg bg-accent px-4 font-medium text-background">{messages.signIn}</Link>}
      </main>
    </div>
  );
}
