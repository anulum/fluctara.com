// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tuning a plan's alpha scenes to the passport's alpha frequency
import type { CalibrationPassport, IafProvenance } from "@/lib/calibration-passport-contracts";
import type { SessionPlan } from "@/lib/session-plans";

/** Lowest binaural beat or isochronic pulse, in Hz, of a scene treated as alpha. */
export const ALPHA_LOW_HZ = 8;
/** Highest binaural beat or isochronic pulse, in Hz, of a scene treated as alpha. */
export const ALPHA_HIGH_HZ = 13;

/** The passport's alpha frequency and how it was obtained. */
export interface IafAnchor {
  /** Alpha frequency in Hz. */ hz: number;
  /** How the value was obtained. */ provenance: IafProvenance;
}

/**
 * The alpha frequency a plan may be tuned to: one measured from EEG or entered by the user.
 * A population estimate is the default every listener already gets, so it is not offered.
 */
export function iafAnchor(passport: CalibrationPassport | null): IafAnchor | null {
  const iaf = passport?.components.iaf ?? null;
  if (iaf === null || iaf.provenance === "population_estimate") return null;
  return { hz: iaf.iaf_hz, provenance: iaf.provenance };
}

function inAlpha(hz: number): boolean {
  return hz >= ALPHA_LOW_HZ && hz <= ALPHA_HIGH_HZ;
}

/** How many scenes of ``plan`` beat or pulse in the alpha band. */
export function alphaSceneCount(plan: SessionPlan): number {
  return plan.scenes.filter(({ body }) =>
    (body.type === "binaural" && inAlpha(body.beatHz)) || (body.type === "isochronic" && inAlpha(body.pulseHz)),
  ).length;
}

/**
 * A copy of ``plan`` whose alpha scenes beat or pulse at ``iafHz``; every other scene, the
 * carriers, amplitudes and timing stay as authored.
 */
export function withIafAlpha(plan: SessionPlan, iafHz: number): SessionPlan {
  const hz = Math.round(iafHz * 100) / 100;
  return {
    ...plan,
    scenes: plan.scenes.map((scene) => {
      const { body } = scene;
      if (body.type === "binaural" && inAlpha(body.beatHz)) return { ...scene, body: { ...body, beatHz: hz } };
      if (body.type === "isochronic" && inAlpha(body.pulseHz)) return { ...scene, body: { ...body, pulseHz: hz } };
      return scene;
    }),
  };
}

/** The studio parameter an alpha frequency can fill: a binaural beat or an isochronic pulse. */
export function iafRateField(generatorId: string): "beat_hz" | "pulse_hz" | null {
  if (generatorId === "binaural") return "beat_hz";
  if (generatorId === "isochronic") return "pulse_hz";
  return null;
}

/** ``hz`` on the studio fields' 0.1 Hz step. */
export function iafStudioValue(hz: number): number {
  return Math.round(hz * 10) / 10;
}
