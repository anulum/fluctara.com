// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Sharing scopes for a participant's responses in a room

/** Consent-first sharing scopes for a participant's responses in a room. */
export const SHARE_SCOPES = ["none", "aggregate", "host", "room"] as const;

/** Wire values accepted for participant response sharing (`none` by default). */
export type ShareScope = (typeof SHARE_SCOPES)[number];
