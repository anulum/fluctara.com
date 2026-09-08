// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Caller membership projection contract

/** Canonical effective membership names returned by the server. */
export type MembershipName = "FREE" | "PREMIUM" | "PRO" | "ENTERPRISE";

/** Catalogue eligibility is independent of runtime setup and qualification. */
export interface FeatureEligibility {
  /** Existing catalogue identifier. */
  feature: string;
  /** Minimum declared membership. */
  minimum_tier: MembershipName;
  /** Caller meets the catalogue minimum; not execution admission. */
  eligible: boolean;
}

/** Account-specific response; never persist it as an offline authorization. */
export interface MembershipAccess {
  /** Wire contract version, rejected if unknown. */
  schema_version: "membership-access.v1";
  /** Authenticated subject to reject late cross-account responses. */
  user_id: string;
  /** Effective membership after paid expiry and independent grant resolution. */
  tier: MembershipName;
  /** The same limits enforced by listening admission. */
  listening: {
    /** Effective listening tier. */
    tier: MembershipName;
    /** Maximum single admitted session length, in seconds. */
    max_duration_s: number;
    /** Weekly start cap; null means no commercial cap. */
    sessions_per_week: number | null;
    /** Whether policy permits qualified offline listening. */
    offline_allowed: boolean;
    /** UTC membership boundary; null for an indefinite grant or free policy. */
    valid_until: string | null;
  };
  /** Server-bounded display freshness, independent of subscription expiry. */
  refresh_after?: string;
  /** Known catalogue identifiers only; a missing entry is unknown. */
  features: Record<string, FeatureEligibility>;
}

/** Reject incompatible or cross-account responses before showing membership. */
export function validateMembershipAccess(value: MembershipAccess, userId: string): MembershipAccess {
  const tiers: readonly string[] = ["FREE", "PREMIUM", "PRO", "ENTERPRISE"];
  if (value.schema_version !== "membership-access.v1" || value.user_id !== userId ||
      !tiers.includes(value.tier) || value.listening?.tier !== value.tier ||
      !Number.isFinite(value.listening.max_duration_s) || value.listening.max_duration_s <= 0 ||
      (value.listening.sessions_per_week !== null && (!Number.isSafeInteger(value.listening.sessions_per_week) || value.listening.sessions_per_week < 0)) ||
      typeof value.listening.offline_allowed !== "boolean" ||
      !value.features || typeof value.features !== "object" || Array.isArray(value.features) ||
      (value.refresh_after !== undefined && (!Number.isFinite(Date.parse(value.refresh_after)) || Date.parse(value.refresh_after) <= Date.now())) ||
      (value.listening.valid_until !== null && (!Number.isFinite(Date.parse(value.listening.valid_until)) || Date.parse(value.listening.valid_until) <= Date.now())) ||
      Object.entries(value.features).some(([key, decision]) => !decision || decision.feature !== key ||
        !tiers.includes(decision.minimum_tier) || typeof decision.eligible !== "boolean" ||
        decision.eligible !== (tiers.indexOf(value.tier) >= tiers.indexOf(decision.minimum_tier)))) {
    throw new Error("Membership could not be verified.");
  }
  return value;
}
