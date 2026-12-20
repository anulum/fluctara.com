// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Audio studio: configure and render any engine generator
"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { onWithdrawal } from "@/lib/privacy-choice";
import { useAuth } from "@/lib/auth";
import { AppHeader } from "@/components/AppHeader";
import { AudioResources } from "@/components/AudioResources";
import { CalibrationStatus } from "@/components/calibration/CalibrationStatus";
import { iafAnchor } from "@/lib/calibration-iaf";
import type { CalibrationPassport } from "@/lib/calibration-passport-contracts";
import { FunctionalCarrierPanel } from "@/components/FunctionalCarrierPanel";
import { StudioProjectLibrary } from "@/components/studio/StudioProjectLibrary";
import { StudioWorkspace } from "@/components/studio/StudioWorkspace";

/** Keep each authenticated account's ephemeral Studio state in its own mounted workspace. */
export default function StudioPage() {
  const { user, hydrated } = useAuth();
  const router = useRouter();
  useEffect(() => { if (hydrated && !user) router.replace("/login"); }, [hydrated, user, router]);
  if (!hydrated || !user) return <div className="flex-1 flex items-center justify-center text-muted">Loading…</div>;
  return <AccountStudio key={user.id} owner={user.id} />;
}

/** Scope the calibration and every workspace to a single verified account. */
function AccountStudio({ owner }: { owner: string }) {
  const [view, setView] = useState<"quick" | "projects" | "functional">("quick");
  const [projectDirty, setProjectDirty] = useState(false);
  const [passport, setPassport] = useState<CalibrationPassport | null>(null);
  const iaf = useMemo(() => iafAnchor(passport), [passport]);
  const [calibrationRevision, setCalibrationRevision] = useState(0);
  const [renderRevision, setRenderRevision] = useState(0);
  const applied = useRef(false);
  useEffect(() => {
    const forget = () => {
      setPassport(null);
      setCalibrationRevision((revision) => revision + 1);
      if (applied.current) {
        setRenderRevision((revision) => revision + 1);
        applied.current = false;
      }
    };
    const stopBiometric = onWithdrawal("PUR-BIOMETRIC", forget);
    const stopPersonalisation = onWithdrawal("PUR-PERSONALISE", forget);
    return () => { stopBiometric(); stopPersonalisation(); };
  }, []);
  const switchFromProjects = (target: "quick" | "functional") => {
    if (view === target) return;
    if (view !== "projects" || !projectDirty || window.confirm("Discard unsaved changes in this page?")) {
      applied.current = false;
      setView(target);
    }
  };
  return <div className="flex-1">
    <AppHeader />
    <main className="mx-auto max-w-3xl px-6 py-8">
      <h2 className="text-xl font-semibold">Audio studio</h2>
      <p className="mt-2"><Link href="/studio/experience" className="underline">Open a portable experience file</Link></p>
      <AudioResources owner={owner}/>
      <CalibrationStatus key={`calibration:${calibrationRevision}`} onPassport={setPassport} />
      <p className="mt-1 text-sm text-muted">Configure a supported generator and render raw audio. Your completed result keeps its original settings when you edit the next sound.</p>
      <div className="mt-4 flex flex-wrap gap-4" role="group" aria-label="Studio workspace">
        <button type="button" aria-pressed={view === "quick"} onClick={() => switchFromProjects("quick")} className="underline">Quick render</button>
        <button type="button" aria-pressed={view === "projects"} onClick={() => { applied.current = false; setView("projects"); }} className="underline">Saved projects</button>
        <button type="button" aria-pressed={view === "functional"} onClick={() => switchFromProjects("functional")} className="underline">Functional carriers</button>
      </div>
      {view === "projects"
        ? <StudioProjectLibrary owner={owner} onDirty={setProjectDirty}/>
        : view === "functional"
          ? <FunctionalCarrierPanel accountId={owner}/>
          : <StudioWorkspace key={`workspace:${renderRevision}`} owner={owner} iaf={iaf} onApplyIaf={() => { applied.current = true; }} />}
    </main>
  </div>;
}
