// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Reachable local experience file workspace
"use client";
import { AppHeader } from "@/components/AppHeader";
import { ExperienceBundleWorkspace } from "@/components/studio/ExperienceBundleWorkspace";
import { useAuth } from "@/lib/auth";
/** Retain a reachable offline file workspace without an authentication redirect or autosave. */
export default function ExperiencePage() {
  const { user } = useAuth();
  return <div className="flex-1"><AppHeader/><main className="mx-auto max-w-3xl px-4 py-8"><ExperienceBundleWorkspace key={user?.id ?? "offline-local-file"} owner={user?.id ?? null}/></main></div>;
}
