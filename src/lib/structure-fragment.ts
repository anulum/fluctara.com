// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Atlas links across sign-in

/** Keep only the atlas fragment. Both routes are fixed by the application. */
export function structureFragment(hash: string): string {
  return /^#structure\/(female|male)\/[a-z]+$/.test(hash) ? hash : "";
}
