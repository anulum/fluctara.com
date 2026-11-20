// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Ordered breathing phase projection.
import type { BreathPattern } from "./api";

/** What the breath does during a phase. */
export type BreathPhaseKind = "inhale" | "hold" | "exhale";

interface Phase {
  label: string;
  secs: number;
  /** Circle target at the end of this phase: 1 = fully expanded, 0 = contracted. */
  target: number;
  /** What the breath does during this phase. */
  kind: BreathPhaseKind;
}

/** Expand a pattern into its ordered non-zero phases. */
export function phasesOf(p: BreathPattern): Phase[] {
  const phases: Phase[] = [];
  if (p.inhale > 0) phases.push({ label: "Breathe in", secs: p.inhale, target: 1, kind: "inhale" });
  if (p.hold_in > 0) phases.push({ label: "Hold", secs: p.hold_in, target: 1, kind: "hold" });
  if (p.exhale > 0) phases.push({ label: "Breathe out", secs: p.exhale, target: 0, kind: "exhale" });
  if (p.hold_out > 0) phases.push({ label: "Hold", secs: p.hold_out, target: 0, kind: "hold" });
  return phases;
}

