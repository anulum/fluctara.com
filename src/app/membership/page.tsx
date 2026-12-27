// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Membership & billing: compare tiers, upgrade (demo mode completes
// the checkout directly; live mode redirects to the payment provider), cancel, and see
// past invoices. This is the revenue surface the session limits depend on.
"use client";

import { failureText } from "@/lib/failure-text";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth";
import { AppHeader } from "@/components/AppHeader";
import { useMembershipAccess } from "@/components/MembershipAccessProvider";
import { RefusedRequestError } from "@/lib/api-client/transport";
import {
  api,
  type Invoice,
  type MembershipTier,
  type Subscription,
  streamSrc,
} from "@/lib/api";

const POLAR_ORIGINS = new Set(["https://polar.sh", "https://sandbox.polar.sh"]);
const POLAR_CHECKOUT = /^\/checkout\/polar_c_/;
const POLAR_PORTAL = /^\/[^/]+\/portal$/;
/** Name of the button beside the present plan while its request runs; the cards use the tier. */
const PORTAL_BUTTON = "portal";

/** Return the address of a Polar page of the expected kind, or refuse to leave the application. */
function polarPage(url: string, kind: RegExp): string {
  const page = new URL(url);
  if (!POLAR_ORIGINS.has(page.origin) || !kind.test(page.pathname) || page.username || page.password) {
    throw new Error("The payment provider returned an unexpected address");
  }
  return page.href;
}

function limit(n: number | null): string {
  if (n === null) return "Unlimited";
  return typeof n === "number" && Number.isSafeInteger(n) && n >= 0
    ? String(n)
    : "Unavailable";
}

function price(tier: MembershipTier, interval: "monthly" | "yearly"): string {
  const amount = interval === "monthly" ? tier.monthly : tier.yearly;
  // A zero price on a higher tier (enterprise) means bespoke pricing, not free.
  if (amount === 0) return tier.level === 0 ? "Free" : "Custom";
  if (!tier.currency || !/^[a-z]{3}$/i.test(tier.currency)) return "Price unavailable";
  return `${tier.currency.toUpperCase()} ${amount.toFixed(2)}/${interval === "monthly" ? "mo" : "yr"}`;
}

/** Whether the account pays for a running membership, unlike an operator grant or an ended one. */
function isPaidMembership(subscription: Subscription | null): boolean {
  return subscription?.status === "active" && subscription.source !== "granted_access";
}

/**
 * The page at Polar where the choice of a plan goes on: the member's own page, or a new order.
 * The demonstration completes the order here and has no such page.
 */
async function paymentPage(
  order: { member: boolean; live: boolean; tier: string; interval: "monthly" | "yearly" },
  stillHere: () => boolean,
): Promise<string | null> {
  if (order.member) return polarPage((await api.membershipPortal()).url, POLAR_PORTAL);
  const session = await api.createCheckout(order.tier.toUpperCase(), order.interval);
  if (order.live) return polarPage(session.url, POLAR_CHECKOUT);
  if (stillHere()) await api.completeCheckout(session.session_id);
  return null;
}

/** The account became a member or lost its membership meanwhile. */
function membershipChanged(refusal: unknown): boolean {
  return refusal instanceof RefusedRequestError && (refusal.status === 409 || refusal.status === 404);
}

/** The day of an instant where the reader is, as `YYYY-MM-DD`; a server names it in UTC. */
function localDay(instant: string): string {
  const at = new Date(instant);
  const two = (part: number) => String(part).padStart(2, "0");
  return `${at.getFullYear()}-${two(at.getMonth() + 1)}-${two(at.getDate())}`;
}

/** Say what happens at the end of the paid period. */
function periodText(subscription: Subscription, periodEnded: boolean): string {
  if (!subscription.current_period_end) return "";
  const day = localDay(subscription.current_period_end);
  if (periodEnded) return ` · period ended ${day}`;
  if (subscription.status !== "active") return ` · period ends ${day}`;
  return subscription.canceled_at ? ` · cancelled, access until ${day}` : ` · renews ${day}`;
}

/** What a plan includes: its limits and what it adds, or where its terms are agreed. */
function PlanItems({ plan }: { plan: MembershipTier }) {
  if (plan.contact) {
    return (
      <p className="mt-3 text-xs text-muted">
        Price and limits are agreed with you:{" "}
        <a href={`mailto:${plan.contact}`} className="break-all underline">{plan.contact}</a>
      </p>
    );
  }
  const { sessions_per_week, max_duration_min, device_integrations, history_days } = plan.limits;
  return (
    <ul className="mt-3 space-y-1 text-xs text-muted">
      <li>{limit(sessions_per_week)} sessions/week</li>
      <li>{max_duration_min === null ? "Unlimited session length" : `${limit(max_duration_min)} min max`}</li>
      <li>{limit(device_integrations)} devices</li>
      <li>{history_days === null ? "Unlimited history" : `${limit(history_days)} days history`}</li>
      {plan.features?.map((item) => <li key={item.feature}>{item.title}</li>)}
    </ul>
  );
}

/** The present plan, its period and the button that cancels a running membership. */
function CurrentPlan({ tier, subscription, periodEnded, busy, onCancel }: {
  tier: string;
  subscription: Subscription | null;
  periodEnded: boolean;
  busy: string | null;
  onCancel: () => void;
}) {
  return (
    <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-surface p-4">
      <div>
        <p className="text-sm text-muted">Current plan</p>
        <p className="font-mono text-lg uppercase">{tier}</p>
        {subscription && subscription.status !== "none" && (
          <p className="mt-1 text-sm text-muted">
            {subscription.source === "granted_access"
              ? "Operator granted access"
              : `Paid subscription: ${subscription.tier} · ${subscription.status}${periodText(subscription, periodEnded)}`}
          </p>
        )}
      </div>
      {isPaidMembership(subscription) && !subscription?.canceled_at && (
        <button
          onClick={onCancel}
          disabled={busy !== null}
          className="rounded-full border border-border px-4 py-1.5 text-sm text-muted hover:text-foreground disabled:opacity-50"
        >
          {busy === "cancel" ? "Cancelling…" : "Cancel subscription"}
        </button>
      )}
    </div>
  );
}

/** What a consumer needs about the contract; none of these pages asks for an account. */
function ContractLinks() {
  const pages = [
    ["Terms of sale", "https://fluctara.com/terms-of-sale/"],
    ["Statutory rights", "https://fluctara.com/statutory-rights/"],
    ["Withdraw from contract here", streamSrc("/api/v1/public-purchases/withdraw")],
  ];
  return (
    <nav aria-label="Contract" className="mt-8 flex flex-wrap gap-x-5 gap-y-2 text-sm text-muted">
      {pages.map(([label, href]) => (
        <a key={label} href={href} className="underline hover:text-foreground">{label}</a>
      ))}
    </nav>
  );
}

/** Where a member changes the plan. The highest plan has no card to choose, so the button is always here. */
function PlanChange({ busy, onOpen }: { busy: string | null; onOpen: () => void }) {
  return (
    <div className="mt-3 flex flex-wrap items-center justify-between gap-3 text-sm text-muted">
      <p>
        You change your plan on your own page at Polar. It shows the exact amount before you confirm, and the new plan
        replaces the present one.
      </p>
      <button
        onClick={onOpen}
        disabled={busy !== null}
        className="rounded-full border border-border px-4 py-1.5 text-sm text-muted hover:text-foreground disabled:opacity-50"
      >
        {busy === PORTAL_BUTTON ? "Opening…" : "Open your page at Polar"}
      </button>
    </div>
  );
}

/** Membership plans, billing status, checkout, and invoice history. */
export default function MembershipPage() {
  const { user, hydrated } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (hydrated && !user) router.replace("/login");
  }, [hydrated, user, router]);

  if (!hydrated || !user) {
    return (
      <div className="flex-1 flex items-center justify-center text-muted">Loading…</div>
    );
  }
  return <MembershipContent key={user.id} />;
}

function MembershipContent() {
  const plan = useMembershipAccess();
  const { refresh: rereadPlan, rereads } = plan;
  const seenRereadsRef = useRef(rereads);
  const [tiers, setTiers] = useState<MembershipTier[]>([]);
  const [subscription, setSubscription] = useState<Subscription | null>(null);
  const [periodEnded, setPeriodEnded] = useState(false);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [live, setLive] = useState(false);
  const [provider, setProvider] = useState("demo");
  const [interval, setInterval] = useState<"monthly" | "yearly">("monthly");
  const operationRef = useRef(false);
  const activeRef = useRef(false);
  const loadEpochRef = useRef(0);
  const refreshEpochRef = useRef(0);
  // The reading of the plan that the payment on the page belongs to. An earlier payment stays while it is read again.
  const [paidFor, setPaidFor] = useState(-1);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Why the membership could not be read, beside the failure of a button.
  const [unread, setUnread] = useState<string | null>(null);

  const forget = useCallback((failure: unknown) => {
    setPaidFor(-1);
    setSubscription(null);
    setUnread(failureText(failure, "Could not load membership"));
  }, []);

  const refresh = useCallback(() => {
    const epoch = ++refreshEpochRef.current;
    const reading = seenRereadsRef.current;
    return Promise.all([api.billingSubscription(), api.billingInvoices()])
      .then(([s, inv]) => {
        if (refreshEpochRef.current !== epoch) return;
        setSubscription(s);
        setPeriodEnded(Boolean(s.current_period_end && Date.parse(s.current_period_end) <= Date.now()));
        setInvoices(inv.invoices);
        setUnread(null);
        setPaidFor(reading);
      })
      .catch((failure) => {
        if (refreshEpochRef.current === epoch) forget(failure);
      });
  }, [forget]);

  const load = useCallback(() => {
    const epoch = ++loadEpochRef.current;
    Promise.all([api.membershipTiers(), api.billingMode()])
      .then(([t, m]) => {
        if (loadEpochRef.current !== epoch) return;
        setTiers(t.tiers);
        setLive(m.live);
        setProvider(m.provider ?? m.mode);
        return refresh();
      })
      .catch((failure) => {
        if (loadEpochRef.current === epoch) forget(failure);
      });
  }, [refresh, forget]);

  useEffect(() => {
    activeRef.current = true;
    load();
    return () => {
      activeRef.current = false;
      loadEpochRef.current += 1;
      refreshEpochRef.current += 1;
    };
  }, [load]);

  // An action of the page reads the payment itself, so the reading of the plan that it asks for counts as seen.
  const access = useMemo(() => ({
    refresh: () => {
      if (!rereadPlan) return;
      seenRereadsRef.current += 1;
      rereadPlan();
    },
  }), [rereadPlan]);

  useEffect(() => {
    // Focus, a connection that returns and the end of a minute read the plan again, and the payment with it.
    if (rereads <= seenRereadsRef.current) return;
    seenRereadsRef.current = rereads;
    if (tiers.length) void refresh();
    else load();
  }, [rereads, tiers, refresh, load]);

  useEffect(() => {
    // Back from Polar can bring the page as it was left, with its buttons still busy.
    const back = (event: PageTransitionEvent) => {
      if (!event.persisted) return;
      operationRef.current = false;
      setBusy(null);
      load();
      access.refresh();
    };
    window.addEventListener("pageshow", back);
    return () => window.removeEventListener("pageshow", back);
  }, [load, access]);

  const currentTier = plan.status === "ready" ? plan.value?.tier.toLowerCase() : null;
  const canPurchase = paidFor >= rereads && plan.status === "ready" && provider !== "stripe";
  const currentLevel = tiers.find((tier) => tier.tier.toLowerCase() === currentTier)?.level;
  const isMember = provider === "polar" && isPaidMembership(subscription);
  const upgradeVerb = isMember ? "Change" : "Upgrade";

  const upgrade = useCallback(
    async (tierName: string) => {
      // A member changes the plan at Polar, which needs nothing but the membership itself.
      if (operationRef.current || !(isMember || canPurchase)) return;
      operationRef.current = true;
      let redirecting = false;
      setError(null);
      setBusy(tierName);
      try {
        const order = { member: isMember, live, tier: tierName, interval };
        const page = await paymentPage(order, () => activeRef.current);
        if (!activeRef.current) return;
        if (page !== null) {
          window.location.href = page;
          redirecting = true;
          return;
        }
        access.refresh?.();
        await refresh();
      } catch (e) {
        if (!activeRef.current) return;
        setError(failureText(e, isMember ? "Could not open your page at Polar" : "Could not start checkout"));
        // Show what the account has now.
        if (membershipChanged(e)) {
          access.refresh?.();
          await refresh().catch(() => undefined);
        }
      } finally {
        if (!redirecting && activeRef.current) {
          operationRef.current = false;
          setBusy(null);
        }
      }
    },
    [interval, live, refresh, canPurchase, access, isMember],
  );

  const cancel = useCallback(async () => {
    if (operationRef.current) return;
    operationRef.current = true;
    setError(null);
    setBusy("cancel");
    try {
      await api.cancelSubscription();
      if (activeRef.current) { access.refresh(); await refresh(); }
    } catch (e) {
      if (!activeRef.current) return;
      setError(failureText(e, "Could not cancel"));
    } finally {
      if (activeRef.current) {
        operationRef.current = false;
        setBusy(null);
      }
    }
  }, [refresh, access]);

  return (
    <div className="flex-1">
      <AppHeader />
      <main className="mx-auto max-w-4xl px-6 py-8">
        <div className="flex items-center justify-between">
          <h2 className="text-xl font-semibold">Membership</h2>
          <span className="rounded-full border border-border px-3 py-1 text-xs text-muted">
            {provider === "stripe" ? "New checkout unavailable" : live ? `Live ${provider} billing` : "Demo billing"}
          </span>
        </div>

        {provider === "stripe" && (
          <p className="mt-4 text-sm text-muted">
            New memberships require Polar checkout. Stripe checkout is not available yet.
          </p>
        )}

        <CurrentPlan
          tier={currentTier ?? (plan.status === "loading" ? "Checking membership…" : "Membership unavailable")}
          subscription={subscription}
          periodEnded={periodEnded}
          busy={busy}
          onCancel={() => void cancel()}
        />

        {isMember && <PlanChange busy={busy} onOpen={() => void upgrade(PORTAL_BUTTON)} />}

        {(error ?? unread) && (
          <p role="alert" className="mt-4 rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-2 text-sm text-red-400">
            {error ?? unread}
          </p>
        )}

        {(unread !== null || plan.status === "error") && (
          <button
            onClick={() => { access.refresh(); setError(null); setUnread(null); load(); }}
            disabled={busy !== null}
            className="mt-3 rounded-full border border-border px-4 py-2 text-sm"
          >
            Retry
          </button>
        )}

        <div className="mt-6 inline-flex rounded-full border border-border p-1 text-sm">
          {(["monthly", "yearly"] as const).map((iv) => (
            <button
              key={iv}
              onClick={() => setInterval(iv)}
              aria-pressed={interval === iv}
              disabled={busy !== null}
              className={`rounded-full px-4 py-1 capitalize transition-colors ${
                interval === iv ? "bg-accent text-white" : "text-muted hover:text-foreground"
              }`}
            >
              {iv}
            </button>
          ))}
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {tiers.map((t) => {
            const isCurrent = t.tier.toLowerCase() === currentTier;
            const paid = t.monthly > 0;
            return (
              <div
                key={t.tier}
                className={`rounded-xl border p-4 ${
                  isCurrent ? "border-accent bg-surface-2" : "border-border bg-surface"
                }`}
              >
                <p className="font-medium capitalize">{t.tier}</p>
                <p className="mt-1 font-mono text-lg">{price(t, interval)}</p>
                <PlanItems plan={t} />
                {isCurrent ? (
                  <p className="mt-4 text-center text-xs font-medium text-accent">
                    Current plan
                  </p>
                ) : (
                  paid && (currentLevel === undefined || t.level > currentLevel) && (
                    <button
                      onClick={() => void upgrade(t.tier)}
                      disabled={!canPurchase || busy !== null || price(t, interval) === "Price unavailable"}
                      className="mt-4 w-full rounded-full bg-gradient-to-r from-accent to-accent-2 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
                    >
                      {busy === t.tier ? "Starting…" : `${upgradeVerb} to ${t.tier}`}
                    </button>
                  )
                )}
              </div>
            );
          })}
        </div>

        {invoices.length > 0 && (
          <section className="mt-8">
            <h3 className="text-sm font-semibold uppercase tracking-wide text-muted">
              Invoices
            </h3>
            <ul className="mt-3 space-y-2">
              {invoices.map((inv) => (
                <li
                  key={inv.invoice_id}
                  className="flex items-center justify-between rounded-lg border border-border bg-surface px-4 py-2 text-sm"
                >
                  <span className="font-mono text-xs text-muted">
                    {localDay(inv.period_end)}
                  </span>
                  <span>
                    {inv.currency.toUpperCase()} {(inv.amount_cents / 100).toFixed(2)}
                  </span>
                  <span className="capitalize text-muted">{inv.status}</span>
                </li>
              ))}
            </ul>
          </section>
        )}

        <ContractLinks />
      </main>
    </div>
  );
}
