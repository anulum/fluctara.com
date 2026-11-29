// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Instant-switching Dual Presentation Lens toggle
"use client";

import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import {
  selectPresentationLensForAccount,
  usePresentationLens,
  usePresentationLensSyncState,
  type PresentationLens,
} from "@/lib/presentation-lens";

const LENS_OPTIONS: ReadonlyArray<{
  id: PresentationLens;
  label: string;
  description: string;
}> = [
  {
    id: "contemplative",
    label: "Contemplative",
    description: "Symbolic titles with explicit evidence disclosure",
  },
  {
    id: "instrumentation",
    label: "Instrumentation",
    description: "Lab parameters (Hz, LAeq, latency, coherence, quality, evidence graphs)",
  },
];

/** Switch between Contemplative / Symbolic and Instrumentation / Lab presentation lenses. */
export function DualLensToggle() {
  const { user } = useAuth();
  const lens = usePresentationLens();
  const syncState = usePresentationLensSyncState();

  function select(next: PresentationLens): void {
    if (next === lens) return;
    selectPresentationLensForAccount(
      user?.id ?? null,
      next,
      user ? (target) => api.setPreferenceProfile({ presentation_lens: target }) : undefined,
    );
  }

  return (
    <div className="inline-flex flex-wrap items-center gap-2">
      <div
        role="radiogroup"
        aria-label="Presentation lens"
        className="inline-flex items-center rounded-full border border-border bg-surface-2 p-0.5 text-xs"
      >
        {LENS_OPTIONS.map((opt) => {
          const active = lens === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              role="radio"
              aria-checked={active}
              title={opt.description}
              data-lens={opt.id}
              onClick={() => select(opt.id)}
              className={`min-h-11 rounded-full px-3.5 py-1.5 font-medium transition ${
                active
                  ? "bg-accent/20 text-foreground border border-accent/60"
                  : "border border-transparent text-muted hover:text-foreground"
              }`}
            >
              {opt.label}
            </button>
          );
        })}
      </div>
      {syncState === "pending" && (
        <span role="status" className="text-xs text-muted">
          Saved locally; account sync pending.
        </span>
      )}
    </div>
  );
}
