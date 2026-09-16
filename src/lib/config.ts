// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — API configuration

/**
 * Origin the API is called on, empty for the same origin as the app.
 *
 * The app and the API are served by one host, so every request goes out relative and the
 * browser treats it as first-party: the session and CSRF cookies are readable, and no CORS
 * exchange is involved. A development build that talks to a separate backend sets
 * `NEXT_PUBLIC_API_BASE` to that origin; anything else, including an unset variable, means
 * same origin.
 */
export const API_BASE = (process.env.NEXT_PUBLIC_API_BASE ?? "").replace(/\/$/, "");
