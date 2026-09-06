// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Which carriers a bed may be qualified against
//
// A bed is only admissible where the carrier underneath it can be qualified,
// and qualification needs a probe: known oscillator rates to measure the
// reconstruction against. The card is explicit that an unsupported scene type
// disables the bed rather than borrowing a probe that does not describe it.

import type { SceneBody, SessionPlan } from "../session-plans";

/**
 * Scene bodies a bed may play under.
 *
 * Binaural and isochronic are the card's named starting scope. Solfeggio joins
 * them not by extending that scope but because the engine has no pure-tone
 * route and renders it as a binaural pair at a 0.1 Hz beat, so it already *is*
 * one of the two — the probe derived for it describes what is actually played.
 *
 * Noise has no oscillator rates at all. Carrying the previous tonal scene's
 * rates through it would be exactly the fake probe the card forbids: a claim
 * about frequencies that are not sounding.
 */
export const BED_QUALIFIABLE_TYPES = ["binaural", "isochronic", "solfeggio"] as const;

/** True when a bed can be qualified against this scene's carrier. */
export function isBedQualifiable(body: SceneBody): boolean {
  return (BED_QUALIFIABLE_TYPES as readonly string[]).includes(body.type);
}

/**
 * Scene ids in this plan that no bed can be qualified under.
 *
 * Returned whole rather than as a boolean so a refusal can name the scenes
 * responsible instead of asserting that something, somewhere, is unsupported.
 */
export function unqualifiableScenes(plan: SessionPlan): string[] {
  return plan.scenes.filter((scene) => !isBedQualifiable(scene.body)).map((scene) => scene.id);
}
