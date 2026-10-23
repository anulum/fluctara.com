// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Audio studio: configure and render any engine generator
"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth";
import { AppHeader } from "@/components/AppHeader";
import { AudioResources } from "@/components/AudioResources";
import { StudioProjectLibrary } from "@/components/studio/StudioProjectLibrary";
import { StudioWorkspace } from "@/components/studio/StudioWorkspace";

/** Keep each authenticated account's ephemeral Studio state in its own mounted workspace. */
export default function StudioPage() {
  const { user, hydrated } = useAuth();
  const router = useRouter();
  const [projects, setProjects] = useState(false);
  const [projectDirty, setProjectDirty] = useState(false);
  useEffect(() => { if (hydrated && !user) router.replace("/login"); }, [hydrated, user, router]);
  if (!hydrated || !user) return <div className="flex-1 flex items-center justify-center text-muted">Loading…</div>;
  return <div className="flex-1">
    <AppHeader />
    <main className="mx-auto max-w-3xl px-6 py-8">
      <h2 className="text-xl font-semibold">Audio studio</h2>
      <p className="mt-2"><Link href="/studio/experience" className="underline">Open a portable experience file</Link></p>
      <AudioResources key={`resources:${user.id}`} owner={user.id}/>
      <p className="mt-1 text-sm text-muted">Configure a supported generator and render raw audio. Your completed result keeps its original settings when you edit the next sound.</p>
      <div className="mt-4 flex gap-4" role="group" aria-label="Studio workspace">
        <button type="button" aria-pressed={!projects} onClick={()=>{if(!projectDirty||window.confirm("Discard unsaved changes in this page?"))setProjects(false);}} className="underline">Quick render</button>
        <button type="button" aria-pressed={projects} onClick={()=>setProjects(true)} className="underline">Saved projects</button>
      </div>
      {projects ? <StudioProjectLibrary owner={user.id} key={`projects:${user.id}`} onDirty={setProjectDirty}/> : <StudioWorkspace owner={user.id} key={`workspace:${user.id}`} />}
    </main>
  </div>;
}
