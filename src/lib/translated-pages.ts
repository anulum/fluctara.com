// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Which pages follow the interface language

/** Pages whose text follows the interface language. Every other page exists in English only. */
const TRANSLATED_PAGES = new Set([
  "/arsis", "/calibration", "/cymatics", "/evidence/findings", "/language", "/neuron-model", "/progress",
  "/session/together", "/sleep", "/ssgf",
]);

/**
 * Say whether the text of a page follows the interface language.
 *
 * @param pathname Path of the page, with or without a slash at the end.
 * @returns True for a page with translations, false for one that is always English.
 */
export function isTranslatedPage(pathname: string | null): boolean {
  return TRANSLATED_PAGES.has((pathname ?? "").replace(/\/+$/, ""));
}
