// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2027 Miroslav Šotek. All rights reserved.
// © Code 2020–2027 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Subscription details and actions on the membership page
import type { Subscription } from "./api-client/membership";

/** Billing controls are independent of the plan supplied by the server's access policy. */
export interface BillingSummary {
  /** The subscription or grant shown below the effective plan, if any. */
  description: string | null;
  /** Open the existing subscription at Polar for a plan change. */
  usePortal: boolean;
  /** The provider accepts a cancellation request for this record. */
  canCancel: boolean;
}

/** A local YYYY-MM-DD for a zoned billing timestamp. Browsers can silently roll 30 February into March. */
export function localDay(instant: string, unavailable = "Date unavailable"): string {
  const zoned = /^(\d{4}-\d{2}-\d{2})T(?:[01]\d|2[0-3]):\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})$/;
  const date = zoned.exec(instant);
  if (!date || date[1].startsWith("0000")) return unavailable;
  const at = new Date(instant);
  if (!Number.isFinite(at.getTime()) || new Date(date[1]).toISOString().slice(0, 10) !== date[1]) {
    return unavailable;
  }
  const two = (part: number) => String(part).padStart(2, "0");
  return `${at.getFullYear()}-${two(at.getMonth() + 1)}-${two(at.getDate())}`;
}

const INACTIVE_BILLING: BillingSummary = {
  description: null,
  usePortal: false,
  canCancel: false,
};

function activePeriodLabel(subscription: Subscription, day: string, ended: boolean): string {
  const trial = subscription.status === "trialing";
  if (ended) return trial ? `ended ${day}` : `period ended ${day}`;
  if (!trial && subscription.status !== "active") return `period ends ${day}`;
  if (subscription.canceled_at) return `cancelled, access until ${day}`;
  return trial ? `ends ${day}` : `renews ${day}`;
}

function periodText(subscription: Subscription, ended: boolean): string {
  const end = subscription.current_period_end;
  if (!end && subscription.status !== "trialing") return "";
  const day = localDay(end ?? "", "");
  if (!day) return " · end date unavailable";
  return ` · ${activePeriodLabel(subscription, day, ended)}`;
}

function staticBillingSummary(subscription: Subscription | null): BillingSummary | null {
  if (!subscription || subscription.status === "none") return INACTIVE_BILLING;
  if (subscription.source === "granted_access") {
    return { ...INACTIVE_BILLING, description: "Operator granted access" };
  }
  if (subscription.status === "trial_ended") {
    return { ...INACTIVE_BILLING, description: `${subscription.tier} trial · ended` };
  }
  return null;
}

function canCancelSubscription(
  subscription: Subscription,
  usePortal: boolean,
  periodEnded: boolean,
): boolean {
  if (subscription.canceled_at) return false;
  return subscription.status === "active" || (usePortal && !periodEnded);
}

/** Describe the billing record and choose how to manage it without assigning a tier. */
export function membershipBilling(
  subscription: Subscription | null,
  provider: string,
  periodEnded: boolean,
): BillingSummary {
  const fixed = staticBillingSummary(subscription);
  if (fixed) return fixed;
  const active = subscription!;
  const { status, tier } = active;
  const trial = status === "trialing";
  const usePortal = provider === "polar" && (status === "active" || trial);
  const name = trial ? `${tier} trial` : `Paid subscription: ${tier} · ${status}`;
  return {
    description: name + periodText(active, periodEnded),
    // Polar blocks a second checkout while it still lists the subscription.
    usePortal,
    // The local cancellation endpoint accepts only active records outside Polar.
    canCancel: canCancelSubscription(active, usePortal, periodEnded),
  };
}
