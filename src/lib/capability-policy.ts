// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Versioned caller capability projection client
import { validateMembershipAccess, type MembershipAccess, type MembershipName } from "./membership-access";

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Capability policy could not be verified.");
  return value as Record<string, unknown>;
}

function instant(value: unknown): number {
  if (typeof value !== "string" || !/(?:Z|[+-]\d{2}:\d{2})$/.test(value) || !Number.isFinite(Date.parse(value))) {
    throw new Error("Capability policy time could not be verified.");
  }
  return Date.parse(value);
}

/** Reject unknown versions and stale policy before adapting catalogue eligibility for existing UI. */
export function parseCapabilityProjection(input: unknown): MembershipAccess {
  const value = record(input);
  const rollout = record(value.rollout);
  const listening = record(value.listening);
  const decisions = record(value.decisions);
  const aliases = record(value.catalogue_aliases);
  const verified = instant(value.verified_at);
  const refresh = instant(value.refresh_after);
  const now = Date.now();
  if (value.schema_version !== "capability-projection.v1" || typeof value.user_id !== "string" || !value.user_id ||
      !["legacy-rights.v1", "current-rights.v1"].includes(String(rollout.policy_version)) ||
      rollout.rights_version !== "legacy-rights.v1" || !["baseline", "current"].includes(String(rollout.mode)) ||
      verified > now + 5_000 || refresh <= now || refresh <= verified || refresh - verified > 60_000) {
    throw new Error("Capability policy is incompatible or stale.");
  }
  const effective = rollout.effective_at === null ? null : instant(rollout.effective_at);
  const expectedVersion = rollout.mode === "current" && effective !== null && verified >= effective
    ? "current-rights.v1" : "legacy-rights.v1";
  if ((rollout.mode === "current" && effective === null) || rollout.policy_version !== expectedVersion ||
      (effective !== null && effective > verified && refresh > effective)) {
    throw new Error("Capability policy activation could not be verified.");
  }
  const features: MembershipAccess["features"] = Object.create(null);
  for (const [legacy, canonical] of Object.entries(aliases)) {
    if (typeof canonical !== "string" || canonical !== "catalogue." + legacy.replaceAll(":", ".").replaceAll("_", "-")) throw new Error("Unknown catalogue alias.");
    const decision = record(decisions[canonical]);
    if (decision.capability !== canonical || decision.scope !== "catalogue" ||
        !["allow", "deny"].includes(String(decision.effect)) ||
        decision.reason !== (decision.effect === "allow" ? "catalogue_eligible" : "membership_required")) {
      throw new Error("Catalogue eligibility could not be verified.");
    }
    features[legacy] = { feature: legacy, minimum_tier: decision.minimum_tier as MembershipName, eligible: decision.effect === "allow" };
  }
  if (!Object.keys(features).length) throw new Error("Capability catalogue is empty.");
  const membership: MembershipAccess = {
    schema_version: "membership-access.v1", user_id: value.user_id,
    tier: listening.tier as MembershipName, listening: listening as unknown as MembershipAccess["listening"],
    features, refresh_after: new Date(refresh).toISOString(),
  };
  return validateMembershipAccess(membership, value.user_id);
}
