// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Forwards a routed browser request to the real backend

import type { APIResponse, Route } from "@playwright/test";

/**
 * Send a routed request to the owned backend and return its actual response.
 *
 * Every request gets a connection of its own. The backend closes a connection after five idle
 * seconds; a request that reuses one in that moment fails with ECONNRESET although both sides
 * work. A retry would hide the failure and could send a write twice.
 */
export function forwardToBackend(route: Route, origin = "http://127.0.0.1:8767"): Promise<APIResponse> {
  const { pathname, search } = new URL(route.request().url());
  return route.fetch({
    url: `${origin}${pathname}${search}`,
    headers: { ...route.request().headers(), connection: "close" },
  });
}
