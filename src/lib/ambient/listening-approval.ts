// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Which ambient source versions a listener may hear

import type { AmbientSource } from "./contracts";

/**
 * Exact `source_id@source_version` keys approved for listening in the application.
 *
 * A source version is approved only after it has been heard in context and accepted.
 * The procedural textures (`1.0.0`, `1.1.0`) were judged unsuitable for listening and
 * stay unapproved, so the set is empty until a recorded source version is accepted.
 * A version that is not listed here cannot be selected, restored from a saved
 * preference, or played from a plan, whatever the server catalogue reports.
 */
export const LISTENING_APPROVED_SOURCE_KEYS: ReadonlySet<string> = new Set<string>();

/** Message reported when a background that is not approved for listening is refused. */
export const AMBIENT_NOT_APPROVED_MESSAGE = "This background is not available for listening.";

/** The exact catalogue key of one source version. */
export function ambientSourceKey(source: Pick<AmbientSource, "source_id" | "source_version">): string {
  return `${source.source_id}@${source.source_version}`;
}

/** Whether this exact source version has been approved for listening. */
export function isApprovedForListening(
  source: Pick<AmbientSource, "source_id" | "source_version">,
): boolean {
  return LISTENING_APPROVED_SOURCE_KEYS.has(ambientSourceKey(source));
}
