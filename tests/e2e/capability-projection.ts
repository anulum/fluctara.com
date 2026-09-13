// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Fresh caller capability projections for browser transport fixtures
import { readFileSync } from "node:fs";

/** Server catalogue exported from the backend capability policy; see tests/fixtures/STUDIO.md. */
const catalogue = JSON.parse(readFileSync("tests/fixtures/capability-catalogue.json", "utf8")) as {
  catalogue_aliases: Record<string, string>;
  minimum_tiers: Record<string, string>;
};
const tiers = ["FREE", "PREMIUM", "PRO", "ENTERPRISE"];

/** Listening rights as the server resolves them for one caller. */
export interface ProjectedListening {
  tier: string;
  max_duration_s: number;
  sessions_per_week: number | null;
  offline_allowed: boolean;
  valid_until: string | null;
}

/**
 * Build the `GET /api/v1/membership/capabilities` body the server would send now.
 *
 * The client refuses a projection verified in the future or older than its sixty-second
 * refresh bound, so each response is stamped when the route is fulfilled.
 */
export function capabilityProjection(userId: string, listening: ProjectedListening) {
  const now = Date.now();
  const rank = tiers.indexOf(listening.tier);
  const decisions = Object.fromEntries(
    Object.values(catalogue.catalogue_aliases).map((capability) => {
      const minimum = catalogue.minimum_tiers[capability];
      const allowed = rank >= tiers.indexOf(minimum);
      return [capability, {
        capability, effect: allowed ? "allow" : "deny", reason: allowed ? "catalogue_eligible" : "membership_required",
        scope: "catalogue", minimum_tier: minimum, requirements: [],
      }];
    }),
  );
  return {
    schema_version: "capability-projection.v1", user_id: userId,
    rollout: { mode: "baseline", policy_version: "legacy-rights.v1", rights_version: "legacy-rights.v1", effective_at: null },
    listening, verified_at: new Date(now).toISOString(), refresh_after: new Date(now + 55_000).toISOString(),
    catalogue_aliases: catalogue.catalogue_aliases, decisions,
  };
}
