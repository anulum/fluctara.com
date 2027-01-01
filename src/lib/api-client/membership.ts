// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2027 Miroslav Šotek. All rights reserved.
// © Code 2020–2027 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Backend client: membership plans, capabilities and billing

/**
 * Types and client methods for `/api/v1/membership` and `/api/v1/billing`: the plan
 * catalogue, the caller's catalogue eligibility, the billing mode, the caller's
 * subscription, checkout, cancellation and invoices.
 *
 * @module
 */
import { parseCapabilityProjection } from "../capability-policy";
import { request } from "./transport";

/** Declared allowances of a plan; `null` means no commercial cap. */
export interface MembershipLimits {
  /** Null means no commercial cap; missing data is not unlimited. */
  sessions_per_week: number | null;
  /** Longest allowed session in minutes, or `null` when it is agreed case by case. */
  max_duration_min: number | null;
  /** Number of device integrations allowed, or `null` for no cap. */
  device_integrations: number | null;
  /** Visible history window, not a data-retention or deletion policy. */
  history_days: number | null;
}

/** One item that a plan adds to the plan below it. */
export interface MembershipFeature {
  /** Stable catalogue identifier. */
  feature: string;
  /** Name for a person. */
  title: string;
}

/** A membership tier with its price points and per-tier limits. */
export interface MembershipTier {
  /** Lower-case tier name: `free`, `premium`, `pro` or `enterprise`. */
  tier: string;
  /** Access level, 0 to 3; a higher tier includes every lower one. */
  level: number;
  /** Monthly price in major currency units. */
  monthly: number;
  /** Yearly price in major currency units. */
  yearly: number;
  /** ISO 4217 currency for both major-unit prices; absent on older servers. */
  currency?: string;
  /** The plan's declared allowances; catalogue presence does not prove enforcement. */
  limits: MembershipLimits;
  /** What the plan adds to the plan below it; absent on older servers. */
  features?: MembershipFeature[];
  /** Address where a plan without a listed price is agreed, otherwise `null`. */
  contact?: string | null;
}

/** The plan catalogue. */
export interface MembershipTierList {
  /** Plans in ascending order of access level. */
  tiers: MembershipTier[];
}

/** Whether billing reaches a live payment provider. */
export interface BillingMode {
  /** Whether a live payment provider is configured. */
  live: boolean;
  /** `live` with a live provider, otherwise `demo`. */
  mode: string;
  /** Name of the configured payment provider. */
  provider?: string;
  /** Whether any operator access grants exist. */
  granted_access_enabled?: boolean;
}

/** The caller's current subscription. */
export interface Subscription {
  /** Plan named by billing. The access policy decides the effective tier. */
  tier: string;
  /** Billing state such as `active`, `trialing` or `canceled`. Without a subscription this is `none`. */
  status: string;
  /** Billing interval: `monthly`, `yearly`, or `granted` for an operator access grant. */
  interval?: string;
  /** End of the trial, paid period or grant as an ISO 8601 timestamp with offset, or `null`. */
  current_period_end?: string | null;
  /** When a cancellation was requested, as an ISO 8601 timestamp; access lasts until the period ends. */
  canceled_at?: string | null;
  /** Subscription record identifier; operator grants start with `grant_`. */
  subscription_id?: string;
  /** `granted_access` when the access comes from an operator grant rather than payment. */
  source?: string;
  /** Provider-specific details, when the provider supplies them. */
  metadata?: Record<string, unknown>;
}

/** A checkout session opened for an upgrade (demo mode returns a local success URL). */
export interface CheckoutSession {
  /** Checkout session identifier, used to complete it. */
  session_id: string;
  /** Page to send the browser to: the provider's checkout or, in demo mode, a local URL. */
  url: string;
  /** Price in minor currency units. */
  amount_cents: number;
  /** ISO 4217 currency code of the amount. */
  currency?: string;
  /** Tier being bought. */
  tier: string;
  /** Billing interval being bought: `monthly` or `yearly`. */
  interval: string;
}

/** The outcome of a cancellation request. */
export interface SubscriptionCancellation {
  /**
   * Whether a subscription will end. Paid access lasts until the end of the paid period; read
   * the subscription again for the resulting state.
   */
  ok: boolean;
}

/** The member's own page at the payment provider. */
export interface MembershipPortal {
  /** Address that opens the member's account there. It lives briefly and is never stored. */
  url: string;
}

/** A past invoice. */
export interface Invoice {
  /** Invoice identifier. */
  invoice_id: string;
  /** Amount in minor currency units. */
  amount_cents: number;
  /** ISO 4217 currency code of the amount. */
  currency: string;
  /** Payment state, for example `paid`. */
  status: string;
  /** End of the billed period, as an ISO 8601 timestamp. */
  period_end: string;
}

/** The caller's invoices. */
export interface InvoiceList {
  /** The newest invoices, at most 20. */
  invoices: Invoice[];
}

/** Client methods for the membership and billing routes, merged into the shared `api` object. */
export const membershipApi = {
  /** The membership tier catalogue with prices and limits. */
  membershipTiers: () =>
    request<MembershipTierList>("/api/v1/membership/tiers", {}, true),

  /** Whether billing is wired to a live payment provider or running in demo mode. */
  billingMode: () =>
    request<BillingMode>(
      "/api/v1/billing/mode",
      {},
      true,
    ),

  /** Resolve the authenticated caller's current membership catalogue eligibility. */
  membershipAccess: () =>
    request<unknown>("/api/v1/membership/capabilities", { cache: "no-store" }, true).then(parseCapabilityProjection),
  /** The caller's current subscription record, which may differ from effective grant rights. */
  billingSubscription: () =>
    request<Subscription>("/api/v1/billing/subscription", {}, true),

  /** Open a checkout session for an upgrade. */
  createCheckout: (tier: string, interval: string) =>
    request<CheckoutSession>(
      "/api/v1/billing/checkout/session",
      { method: "POST", body: JSON.stringify({ tier, interval }) },
      true,
    ),

  /** Complete a checkout session (demo mode activates the subscription directly). */
  completeCheckout: (sessionId: string) =>
    request<Subscription>(
      `/api/v1/billing/checkout/complete/${encodeURIComponent(sessionId)}`,
      { method: "POST" },
      true,
    ),

  /** Open the caller's own page at the payment provider, where a paid plan is changed. */
  membershipPortal: () =>
    request<MembershipPortal>(
      "/api/v1/billing/portal",
      { method: "POST", cache: "no-store" },
      true,
    ),

  /** Cancel the caller's active subscription at the end of the paid period. */
  cancelSubscription: () =>
    request<SubscriptionCancellation>(
      "/api/v1/billing/subscription/cancel",
      { method: "POST" },
      true,
    ),

  /** The caller's past invoices. */
  billingInvoices: () =>
    request<InvoiceList>("/api/v1/billing/invoices", {}, true),
};
