// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Membership wire validation tests
import { describe, expect, it } from "vitest";
import { validateMembershipAccess, type MembershipAccess } from "./membership-access";

/** A valid indefinite grant response with explicit catalogue eligibility. */
const valid: MembershipAccess = {
  schema_version: "membership-access.v1", user_id: "owner", tier: "PRO",
  listening: { tier: "PRO", max_duration_s: 7200, sessions_per_week: null, offline_allowed: true, valid_until: null },
  features: { expert_mode: { feature: "expert_mode", minimum_tier: "PREMIUM", eligible: true } },
};

describe("membership access wire boundary", () => {
  it("accepts indefinite grants and future paid expiry without fabricating rights", () => {
    expect(validateMembershipAccess(valid, "owner")).toBe(valid);
    const paid = structuredClone(valid);
    paid.listening.valid_until = "2999-01-01T00:00:00Z";
    expect(validateMembershipAccess(paid, "owner")).toBe(paid);
  });
  it.each([
    { refresh_after: "invalid" }, { refresh_after: "2000-01-01T00:00:00Z" },
    { listening: { ...valid.listening, max_duration_s: -1 } },
    { listening: { ...valid.listening, max_duration_s: "7200" } },
    { listening: { ...valid.listening, sessions_per_week: -1 } },
    { listening: { ...valid.listening, sessions_per_week: 1.5 } },
    { listening: { ...valid.listening, offline_allowed: "true" } },
    { features: { expert_mode: { feature: "expert_mode", minimum_tier: "ENTERPRISE", eligible: true } } },
    { schema_version: "unknown" }, { user_id: "other" }, { tier: "GOLD" },
    { listening: { ...valid.listening, tier: "FREE" } },
    { listening: { ...valid.listening, valid_until: "2000-01-01T00:00:00Z" } },
    { listening: { ...valid.listening, valid_until: "invalid" } },
    { features: null }, { features: [] }, { features: { expert_mode: null } },
    { features: { expert_mode: { feature: "other", minimum_tier: "PRO", eligible: true } } },
    { features: { expert_mode: { feature: "expert_mode", minimum_tier: "GOLD", eligible: true } } },
    { features: { expert_mode: { feature: "expert_mode", minimum_tier: "PRO", eligible: "yes" } } },
  ])("rejects incompatible account or policy data: %j", (update) => {
    const wire = { ...valid, ...update } as MembershipAccess;
    expect(() => validateMembershipAccess(wire, "owner")).toThrow("Membership could not be verified");
  });
});
