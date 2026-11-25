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

/** Circle size after the first of two inhales, so the second visibly tops it up. */
const FIRST_OF_TWO_INHALES_TARGET = 0.8;

/**
 * Expand a pattern into its ordered non-zero phases.
 *
 * A pattern with `inhale2` (cyclic sighing) breathes in twice before the exhale: the first
 * inhale fills the circle most of the way and the second tops it up.
 */
export function phasesOf(p: BreathPattern): Phase[] {
  const phases: Phase[] = [];
  const topUp = p.inhale2 ?? 0;
  if (p.inhale > 0) {
    const target = topUp > 0 ? FIRST_OF_TWO_INHALES_TARGET : 1;
    phases.push({ label: "Breathe in", secs: p.inhale, target, kind: "inhale" });
  }
  if (topUp > 0) phases.push({ label: "Breathe in again", secs: topUp, target: 1, kind: "inhale" });
  if (p.hold_in > 0) phases.push({ label: "Hold", secs: p.hold_in, target: 1, kind: "hold" });
  if (p.exhale > 0) phases.push({ label: "Breathe out", secs: p.exhale, target: 0, kind: "exhale" });
  if (p.hold_out > 0) phases.push({ label: "Hold", secs: p.hold_out, target: 0, kind: "hold" });
  return phases;
}

