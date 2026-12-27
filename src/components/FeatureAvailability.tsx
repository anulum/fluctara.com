// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Shared feature status for discovery and direct destinations
"use client";

import Link from "next/link";
import type { Feature } from "@/lib/features";
import type { FeatureEligibility } from "@/lib/membership-access";
import { useMembershipAccess } from "./MembershipAccessProvider";

/** Name the plan of a feature and what an account without it keeps. */
function MembershipNote({ decision, linkPlans }: { decision: FeatureEligibility | undefined; linkPlans: boolean }) {
  if (!decision) return <p>Membership eligibility not verified.</p>;
  if (decision.eligible) return <p>{decision.minimum_tier} plan feature · included in your membership. Setup is separate.</p>;
  return <p>
    {decision.minimum_tier} plan feature · outside your current membership. What you have stored stays yours to read, export and delete.
    {linkPlans && <>{" "}<Link href="/membership" prefetch={false} className="underline">Compare the plans</Link></>}
  </p>;
}

/**
 * Explain maturity and declared membership separately, without selling unavailable tools.
 *
 * `linkPlans` adds the way to the plans for an account without the feature. A caller that
 * already is a link leaves it out.
 */
export function FeatureAvailability({ feature, linkPlans = false }: { feature: Feature; linkPlans?: boolean }) {
  const { value } = useMembershipAccess();
  const decision = feature.membershipFeature ? value?.features[feature.membershipFeature] : undefined;
  if (feature.status === "available" && !feature.membershipFeature) return null;
  return <div lang="en" className="mt-2 text-xs text-muted" data-feature-status={feature.status}>
    {feature.status === "lab" && <p>Lab · experimental workspace. Check its input and setup requirements.</p>}
    {feature.status === "preview" && <p>Preview · runtime availability still needs verification.</p>}
    {feature.membershipFeature && <MembershipNote decision={decision} linkPlans={linkPlans} />}
  </div>;
}
