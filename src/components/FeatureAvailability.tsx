// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Shared feature status for discovery and direct destinations
"use client";

import type { Feature } from "@/lib/features";
import { useMembershipAccess } from "./MembershipAccessProvider";

/** Explain maturity and declared membership separately, without selling unavailable tools. */
export function FeatureAvailability({ feature }: { feature: Feature }) {
  const { value } = useMembershipAccess();
  const decision = feature.membershipFeature ? value?.features[feature.membershipFeature] : undefined;
  if (feature.status === "available" && !feature.membershipFeature) return null;
  return <div className="mt-2 text-xs text-muted" data-feature-status={feature.status}>
    {feature.status === "lab" && <p>Lab · experimental workspace. Check its input and setup requirements.</p>}
    {feature.status === "preview" && <p>Preview · runtime availability still needs verification.</p>}
    {feature.membershipFeature && <p>{decision
      ? `${decision.minimum_tier} plan feature · ${decision.eligible ? "included in your membership" : "outside your current membership"}. Workspace previews remain accessible; setup is separate.`
      : "Membership eligibility not verified."}</p>}
  </div>;
}
