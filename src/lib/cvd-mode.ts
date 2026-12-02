// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Colour-vision deficiency mode shared by the shell and the cymatics palettes.

/**
 * Supported dichromatic colour-vision deficiency profiles.
 *
 * This module stays free of palette tables: the application shell reads the mode on every
 * page, and importing the cymatics palette module there would add its chunk to every route.
 */
export type CvdDeficiency = "protanopia" | "deuteranopia" | "tritanopia";

/** Read the active colour-vision deficiency mode from a document root, or null when unset/`"none"`. */
export function readDocumentCvdPalette(
  doc: Pick<Document, "documentElement"> | undefined =
    typeof document !== "undefined" ? document : undefined,
): CvdDeficiency | null {
  const mode = doc?.documentElement?.dataset.cvdPalette;
  return mode === "protanopia" || mode === "deuteranopia" || mode === "tritanopia" ? mode : null;
}
