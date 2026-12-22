// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — The router that Next provides around a page, keeping the addresses a test may read
import type { AppRouterInstance } from "next/dist/shared/lib/app-router-context.shared-runtime";

/** A router for one test file and the addresses that its pages asked for, in order. */
export function recordingRouter(): { router: AppRouterInstance; visited: string[] } {
  const visited: string[] = [];
  const visit = (address: string) => { visited.push(address); };
  const router: AppRouterInstance = {
    bfcacheId: "0", back: () => visit("back"), forward: () => visit("forward"), refresh: () => visit("refresh"),
    push: visit, replace: visit, prefetch: () => undefined,
  };
  return { router, visited };
}
