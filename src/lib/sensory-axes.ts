// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Non-visual output axes read from the document root.

/**
 * Whether tactile output is allowed in `doc`.
 *
 * Only an explicit `data-tactile-output="off"` (written by the accessibility preferences)
 * forbids it; reduced motion does not. Kept apart from `accessibility.ts` so the audio
 * modules that read it do not bundle the preference store.
 */
export function isTactileOutputAllowed(doc: Document): boolean {
  return doc.documentElement.dataset.tactileOutput !== "off";
}

/**
 * Whether vibration cues are allowed in `doc`.
 *
 * Only an explicit `data-haptic-cues="off"` (written by the accessibility preferences)
 * forbids them; reduced motion does not.
 */
export function isHapticCuesAllowed(doc: Document): boolean {
  return doc.documentElement.dataset.hapticCues !== "off";
}
