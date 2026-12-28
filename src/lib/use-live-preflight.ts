// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Refresh session eligibility when evidence expires
"use client";

import { useEffect, useState } from "react";
import { assessPreflight, type PreflightAssessment } from "@/lib/session-projection";

type Evidence = Omit<Parameters<typeof assessPreflight>[0], "now">;

function earliestExpiry({ readiness, qualification }: Evidence): number {
  const claim = qualification?.expires_at;
  let deadline = claim ? Date.parse(claim) : Infinity;
  for (const field of readiness?.fields ?? []) {
    deadline = Math.min(deadline, Date.parse(field.expires_at));
  }
  return deadline;
}

/** The verdict on the present evidence, and the one way to compile with it. */
export interface LivePreflight {
  /** Verdict on the evidence at the last render or expiry. */
  preflight: PreflightAssessment;
  /** Start the compilation only when the evidence still allows it now. */
  compileIfCurrent: (compile: () => Promise<void>) => void;
}

/** Refresh the visible verdict at expiry and recheck before invoking the compile action. */
export function useLivePreflight(evidence: Evidence): LivePreflight {
  const [, refresh] = useState(0);
  const preflight = assessPreflight(evidence);
  const expiry = earliestExpiry(evidence);
  const deadline = preflight.canCompile ? expiry : Infinity;

  useEffect(() => {
    if (!Number.isFinite(deadline)) return;
    let timer: number | undefined;
    const check = () => {
      window.clearTimeout(timer);
      const remaining = deadline - Date.now();
      if (remaining <= 0) {
        refresh((revision) => revision + 1);
        return;
      }
      // Browser timers use a signed 32-bit delay. Recheck long-lived evidence in chunks.
      timer = window.setTimeout(check, Math.min(remaining, 2_147_483_647));
    };
    check();
    window.addEventListener("pageshow", check);
    document.addEventListener("visibilitychange", check);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("pageshow", check);
      document.removeEventListener("visibilitychange", check);
    };
  }, [deadline]);

  function compileIfCurrent(compile: () => Promise<void>) {
    if (!assessPreflight(evidence).canCompile) {
      refresh((revision) => revision + 1);
      return;
    }
    void compile();
  }

  return { preflight, compileIfCurrent };
}
