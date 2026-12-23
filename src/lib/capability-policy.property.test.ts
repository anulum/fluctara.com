// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Catalogue access after a membership change
import * as fc from "fast-check";
import { expect, it } from "vitest";
import { parseCapabilityProjection } from "./capability-policy";

const tiers = ["FREE", "PREMIUM", "PRO", "ENTERPRISE"] as const;
const tierIndex = fc.integer({ min: 0, max: tiers.length - 1 });

it("tracks each upgrade and downgrade and rejects decisions left over from the previous tier", () => {
  return fc.assert(fc.property(tierIndex, fc.array(tierIndex, { minLength: 2, maxLength: 10 }), (minimum, changes) => {
    const capability = "catalogue.expert-mode";
    const now = Date.now();
    const projection = {
      schema_version: "capability-projection.v1", user_id: "listener",
      rollout: { mode: "baseline", policy_version: "legacy-rights.v1", rights_version: "legacy-rights.v1", effective_at: null },
      verified_at: new Date(now).toISOString(), refresh_after: new Date(now + 30000).toISOString(),
      catalogue_aliases: { expert_mode: capability },
    };
    for (const current of changes) {
      const listening = { tier: tiers[current], max_duration_s: 7200, sessions_per_week: null, offline_allowed: true, valid_until: null };
      const read = (allow: boolean) => parseCapabilityProjection({
        ...projection, listening,
        decisions: { [capability]: {
          capability, scope: "catalogue", minimum_tier: tiers[minimum], requirements: [],
          effect: allow ? "allow" : "deny", reason: allow ? "catalogue_eligible" : "membership_required",
        } },
      });
      const eligible = current >= minimum;
      expect(read(eligible).features.expert_mode.eligible).toBe(eligible);
      expect(() => read(!eligible)).toThrow(/Membership could not be verified/);
    }
  }));
});
