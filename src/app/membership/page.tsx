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

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth";
import { AppHeader } from "@/components/AppHeader";
import {
  api,
  streamSrc,
  type Invoice,
  type MembershipTier,
  type Subscription,
} from "@/lib/api";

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

export default function MembershipPage() {
  const { user, hydrated } = useAuth();
  const router = useRouter();

  const [tiers, setTiers] = useState<MembershipTier[]>([]);
  const [subscription, setSubscription] = useState<Subscription | null>(null);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [live, setLive] = useState(false);
  const [provider, setProvider] = useState("demo");
  const [interval, setInterval] = useState<"monthly" | "yearly">("monthly");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (hydrated && !user) router.replace("/login");
  }, [hydrated, user, router]);

  const refresh = useCallback(() => {
    return Promise.all([api.billingSubscription(), api.billingInvoices()])
      .then(([s, inv]) => {
        setSubscription(s);
        setInvoices(inv.invoices);
      })
      .catch(() => {});
  }, []);

  const load = useCallback(() => {
    Promise.all([api.membershipTiers(), api.billingMode()])
      .then(([t, m]) => {
        setTiers(t.tiers);
        setLive(m.live);
        setProvider(m.provider ?? m.mode);
        return refresh();
      })
      .catch((e) => setError(e instanceof Error ? e.message : "Could not load plans"));
  }, [refresh]);

  useEffect(() => {
    if (user) load();
  }, [user, load]);

  const currentTier = (subscription?.tier ?? "FREE").toLowerCase();
  const isActive = subscription?.status === "active";
  const isGrantedAccess = subscription?.source === "granted_access";

  const upgrade = useCallback(
    async (tierName: string) => {
      setError(null);
      setBusy(tierName);
      try {
        const session = await api.createCheckout(tierName.toUpperCase(), interval);
        if (live) {
          window.location.href = streamSrc(session.url);
          return;
        }
        await api.completeCheckout(session.session_id);
        await refresh();
      } catch (e) {
        setError(e instanceof Error ? e.message : "Could not start checkout");
      } finally {
        setBusy(null);
      }
    },
    [interval, live, refresh],
  );

  const cancel = useCallback(async () => {
    setError(null);
    setBusy("cancel");
    try {
      await api.cancelSubscription();
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not cancel");
    } finally {
      setBusy(null);
    }
  }, [refresh]);

  if (!hydrated || !user) {
    return (
      <div className="flex-1 flex items-center justify-center text-muted">Loading…</div>
    );
  }

  return (
    <div className="flex-1">
      <AppHeader />
      <main className="mx-auto max-w-4xl px-6 py-8">
        <div className="flex items-center justify-between">
          <h2 className="text-xl font-semibold">Membership</h2>
          <span className="rounded-full border border-border px-3 py-1 text-xs text-muted">
            {live ? `Live ${provider} billing` : "Demo billing"}
          </span>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-surface p-4">
          <div>
            <p className="text-sm text-muted">Current plan</p>
            <p className="font-mono text-lg uppercase">
              {currentTier}
              {isGrantedAccess
                ? " · granted access"
                : isActive && subscription?.current_period_end
                ? ` · renews ${subscription.current_period_end.slice(0, 10)}`
                : ""}
            </p>
          </div>
          {isActive && !isGrantedAccess && (
            <button
              onClick={() => void cancel()}
              disabled={busy === "cancel"}
              className="rounded-full border border-border px-4 py-1.5 text-sm text-muted hover:text-foreground disabled:opacity-50"
            >
              {busy === "cancel" ? "Cancelling…" : "Cancel subscription"}
            </button>
          )}
        </div>

        {error && (
          <p className="mt-4 rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-2 text-sm text-red-400">
            {error}
          </p>
        )}

        <div className="mt-6 inline-flex rounded-full border border-border p-1 text-sm">
          {(["monthly", "yearly"] as const).map((iv) => (
            <button
              key={iv}
              onClick={() => setInterval(iv)}
              aria-pressed={interval === iv}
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
                <ul className="mt-3 space-y-1 text-xs text-muted">
                  <li>{limit(t.limits.sessions_per_week)} sessions/week</li>
                  <li>{t.limits.max_duration_min} min max</li>
                  <li>{limit(t.limits.device_integrations)} devices</li>
                  <li>
                    {t.limits.history_days === null
                      ? "Unlimited history"
                      : `${limit(t.limits.history_days)} days history`}
                  </li>
                  <li>{t.limits.expert_mode ? "Expert mode" : "Guided only"}</li>
                </ul>
                {isCurrent ? (
                  <p className="mt-4 text-center text-xs font-medium text-accent">
                    Current plan
                  </p>
                ) : (
                  paid && (
                    <button
                      onClick={() => void upgrade(t.tier)}
                      disabled={busy === t.tier || price(t, interval) === "Price unavailable"}
                      className="mt-4 w-full rounded-full bg-gradient-to-r from-accent to-accent-2 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
                    >
                      {busy === t.tier ? "Starting…" : `Upgrade to ${t.tier}`}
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
                    {inv.period_end.slice(0, 10)}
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
      </main>
    </div>
  );
}
