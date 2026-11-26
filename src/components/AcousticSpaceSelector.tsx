// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Archaeoacoustic Space & Microtonal Tuning Selector

"use client";

import React from "react";

/** Epistemic classification aligned with the shared Cosmos/claims evidence vocabulary. */
export type AcousticEvidenceTier = "mathematics" | "cultural_tradition";

/** Deterministic synthetic modal room preset metadata (never archival field recordings). */
export interface AcousticSpacePreset {
  id: string;
  label: string;
  rt60Seconds: number;
  fieldRecording: false;
  evidenceTier: AcousticEvidenceTier;
}

/** Microtonal or historical tuning lattice metadata. */
export interface MicrotonalLatticeOption {
  id: string;
  label: string;
  degreeCount: number;
  periodRatio: 2 | 3;
  evidenceTier: AcousticEvidenceTier;
}

/** Canonical synthetic modal room presets (all fieldRecording: false). */
export const SYNTHETIC_ACOUSTIC_SPACES: readonly AcousticSpacePreset[] = [
  { id: "hypogeum_modal", label: "Limestone Chamber (Synthetic Modal)", rt60Seconds: 2.4, fieldRecording: false, evidenceTier: "cultural_tradition" },
  { id: "stone_dome_modal", label: "Stone Dome (Synthetic Modal)", rt60Seconds: 1.8, fieldRecording: false, evidenceTier: "cultural_tradition" },
  { id: "timber_hall_modal", label: "Timber Hall (Synthetic Modal)", rt60Seconds: 1.1, fieldRecording: false, evidenceTier: "cultural_tradition" },
  { id: "intimate_chamber_modal", label: "Intimate Chamber (Synthetic Modal)", rt60Seconds: 0.45, fieldRecording: false, evidenceTier: "mathematics" },
];

/** Canonical microtonal and historical tuning lattices. */
export const MICROTONAL_LATTICE_OPTIONS: readonly MicrotonalLatticeOption[] = [
  { id: "five_limit_just", label: "5-Limit Just Intonation (12)", degreeCount: 12, periodRatio: 2, evidenceTier: "mathematics" },
  { id: "pythagorean", label: "Pythagorean (12)", degreeCount: 12, periodRatio: 2, evidenceTier: "mathematics" },
  { id: "shruti_22", label: "22-Shruti Indian Classical", degreeCount: 22, periodRatio: 2, evidenceTier: "cultural_tradition" },
  { id: "maqam_rast", label: "Maqam Rast (Quarter-Tone)", degreeCount: 7, periodRatio: 2, evidenceTier: "cultural_tradition" },
  { id: "maqam_hijaz", label: "Maqam Hijaz", degreeCount: 7, periodRatio: 2, evidenceTier: "cultural_tradition" },
  { id: "maqam_bayati", label: "Maqam Bayati (Quarter-Tone)", degreeCount: 7, periodRatio: 2, evidenceTier: "cultural_tradition" },
  { id: "pelog", label: "Javanese Pelog (7)", degreeCount: 7, periodRatio: 2, evidenceTier: "cultural_tradition" },
  { id: "slendro", label: "Javanese Slendro (5)", degreeCount: 5, periodRatio: 2, evidenceTier: "cultural_tradition" },
  { id: "bohlen_pierce", label: "Bohlen-Pierce Tritave (13, 3:1)", degreeCount: 13, periodRatio: 3, evidenceTier: "mathematics" },
];

/** Props for {@link AcousticSpaceSelector}. */
export interface AcousticSpaceSelectorProps {
  selectedSpaceId: string;
  selectedLatticeId: string;
  wetMix: number;
  onSpaceChange: (spaceId: string) => void;
  onLatticeChange: (latticeId: string) => void;
  onWetMixChange: (wetMix: number) => void;
}

/** Accessible selector for synthetic modal room convolution and microtonal tuning lattices. */
export function AcousticSpaceSelector({
  selectedSpaceId,
  selectedLatticeId,
  wetMix,
  onSpaceChange,
  onLatticeChange,
  onWetMixChange,
}: AcousticSpaceSelectorProps): React.ReactElement {
  const activeSpace = SYNTHETIC_ACOUSTIC_SPACES.find((s) => s.id === selectedSpaceId) ?? SYNTHETIC_ACOUSTIC_SPACES[0];
  const activeLattice = MICROTONAL_LATTICE_OPTIONS.find((l) => l.id === selectedLatticeId) ?? MICROTONAL_LATTICE_OPTIONS[0];
  const clampedWet = Math.min(1, Math.max(0, Number.isFinite(wetMix) ? wetMix : 0));

  return (
    <section aria-label="Acoustic space and microtonal tuning selector" className="space-y-3 rounded-lg border border-slate-700 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label htmlFor="acoustic-space-select" className="text-sm font-medium">
          Synthetic Acoustic Chamber
        </label>
        <span data-testid="space-evidence-badge" className="rounded bg-slate-800 px-2 py-0.5 text-xs">
          {activeSpace.evidenceTier === "cultural_tradition" ? "Cultural tradition" : "Mathematics"} · Synthetic modal (not field recording)
        </span>
      </div>
      <select
        id="acoustic-space-select"
        value={activeSpace.id}
        onChange={(e) => onSpaceChange(e.target.value)}
        className="w-full rounded border border-slate-600 bg-slate-900 px-2 py-1 text-sm"
      >
        {SYNTHETIC_ACOUSTIC_SPACES.map((space) => (
          <option key={space.id} value={space.id}>
            {space.label} (RT60 {space.rt60Seconds.toFixed(2)} s)
          </option>
        ))}
      </select>

      <div className="flex items-center justify-between gap-2">
        <label htmlFor="acoustic-wet-mix" className="text-sm font-medium">
          Loudness-Compensated Wet Mix ({Math.round(clampedWet * 100)}%)
        </label>
        <input
          id="acoustic-wet-mix"
          type="range"
          min={0}
          max={1}
          step={0.05}
          value={clampedWet}
          onChange={(e) => onWetMixChange(Number(e.target.value))}
        />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <label htmlFor="microtonal-lattice-select" className="text-sm font-medium">
          Tuning Lattice
        </label>
        <span data-testid="lattice-evidence-badge" className="rounded bg-slate-800 px-2 py-0.5 text-xs">
          {activeLattice.evidenceTier === "cultural_tradition" ? "Cultural tradition" : "Mathematics"} · {activeLattice.degreeCount} steps
        </span>
      </div>
      <select
        id="microtonal-lattice-select"
        value={activeLattice.id}
        onChange={(e) => onLatticeChange(e.target.value)}
        className="w-full rounded border border-slate-600 bg-slate-900 px-2 py-1 text-sm"
      >
        {MICROTONAL_LATTICE_OPTIONS.map((lattice) => (
          <option key={lattice.id} value={lattice.id}>
            {lattice.label}
          </option>
        ))}
      </select>
    </section>
  );
}
