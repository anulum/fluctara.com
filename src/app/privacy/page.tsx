// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Privacy choices and browser-data controls
"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { AppHeader } from "@/components/AppHeader";
import { api, type PrivacyDecision, type PrivacyRegion, type PrivacyRegistry } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import {
  clearAllBrowserData,
  clearFunctionalBrowserData,
  globalPrivacyControlEnabled,
} from "@/lib/privacy-controls";

const GPC_PURPOSES = new Set(["PUR-ANALYTICS", "PUR-TELEMETRY"]);
const MAIL_PURPOSE = "PUR-MAIL-OPTIONAL";

const REGIONS: Array<{ value: PrivacyRegion; label: string }> = [
  { value: "unknown", label: "Not specified" },
  { value: "ch", label: "Switzerland" },
  { value: "eea", label: "European Economic Area" },
  { value: "uk", label: "United Kingdom" },
  { value: "us-ca", label: "California" },
  { value: "other", label: "Other region" },
];

function decisionLabel(decision: PrivacyDecision | undefined): string {
  if (!decision) return "No choice recorded";
  if (decision.state === "expired") return "Expired — choice required again";
  return decision.granted ? "Allowed" : "Not allowed";
}

export default function PrivacyPage() {
  const { user, hydrated, logout } = useAuth();
  const router = useRouter();
  const [registry, setRegistry] = useState<PrivacyRegistry | null>(null);
  const [decisions, setDecisions] = useState<PrivacyDecision[]>([]);
  const [region, setRegion] = useState<PrivacyRegion>("unknown");
  const [busyPurpose, setBusyPurpose] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const gpc = globalPrivacyControlEnabled();

  useEffect(() => {
    if (hydrated && !user) router.replace("/login");
  }, [hydrated, user, router]);

  const fetchPrivacyState = useCallback(async () => {
    if (!user) return null;
    const [nextRegistry, current] = await Promise.all([
      api.privacyRegistry(),
      api.privacyConsents(),
    ]);
    let nextDecisions = current;
    if (gpc) {
      const byPurpose = new Map(current.map((decision) => [decision.purpose_id, decision]));
      const updates = await Promise.all(
        [...GPC_PURPOSES]
          .filter((purpose) => {
            const decision = byPurpose.get(purpose);
            return !(
              decision?.notice_version === nextRegistry.purpose_registry_version &&
              decision.decision_source === "browser.gpc" &&
              decision.state === "withdrawn"
            );
          })
          .map((purpose) =>
            api.recordPrivacyConsent({
              purpose,
              granted: false,
              notice_version: nextRegistry.purpose_registry_version,
              policy_region: region,
              source: "browser.gpc",
            }),
          ),
      );
      if (updates.length > 0) {
        const updated = new Map(current.map((decision) => [decision.purpose_id, decision]));
        updates.forEach((decision) => updated.set(decision.purpose_id, decision));
        nextDecisions = [...updated.values()];
      }
    }
    return { registry: nextRegistry, decisions: nextDecisions };
  }, [gpc, region, user]);

  const load = useCallback(async () => {
    try {
      const nextState = await fetchPrivacyState();
      if (!nextState) return;
      setError(null);
      setRegistry(nextState.registry);
      setDecisions(nextState.decisions);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not load privacy controls");
    }
  }, [fetchPrivacyState]);

  useEffect(() => {
    let cancelled = false;
    void fetchPrivacyState()
      .then((nextState) => {
        if (cancelled || !nextState) return;
        setError(null);
        setRegistry(nextState.registry);
        setDecisions(nextState.decisions);
      })
      .catch((caught: unknown) => {
        if (!cancelled) {
          setError(caught instanceof Error ? caught.message : "Could not load privacy controls");
        }
      });
    return () => {
      cancelled = true;
    };
  }, [fetchPrivacyState]);

  const decisionsByPurpose = useMemo(
    () => new Map(decisions.map((decision) => [decision.purpose_id, decision])),
    [decisions],
  );
  const retentionById = useMemo(
    () => new Map((registry?.retention_profiles ?? []).map((profile) => [profile.id, profile])),
    [registry],
  );

  const saveChoice = async (purpose: string, granted: boolean) => {
    if (!registry) return;
    setBusyPurpose(purpose);
    setError(null);
    setMessage(null);
    try {
      const current = decisionsByPurpose.get(purpose);
      if (!granted && current?.state === "granted") {
        await api.withdrawPrivacyConsent(purpose);
      } else {
        await api.recordPrivacyConsent({
          purpose,
          granted,
          notice_version: registry.purpose_registry_version,
          policy_region: region,
        });
      }
      await load();
      setMessage(granted ? "Choice saved." : "Choice declined or withdrawn.");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not save privacy choice");
    } finally {
      setBusyPurpose(null);
    }
  };

  const clearFunctional = async () => {
    setError(null);
    try {
      const result = await clearFunctionalBrowserData();
      setMessage(
        `Cleared ${result.storageKeys.length} local keys, ${result.caches.length} caches and ${result.serviceWorkers} service workers.`,
      );
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not clear browser data");
    }
  };

  const clearAndSignOut = async () => {
    logout();
    await clearAllBrowserData();
    router.replace("/login");
  };

  if (!hydrated || !user) {
    return <div className="flex-1 flex items-center justify-center text-muted">Loading…</div>;
  }

  return (
    <div className="flex-1">
      <AppHeader />
      <main className="mx-auto max-w-3xl px-6 py-8">
        <h1 className="text-2xl font-semibold">Privacy &amp; data</h1>
        <p className="mt-2 text-sm text-muted">
          Manage optional processing and clear first-party browser data. Fluctara does not load
          browser analytics, advertising, replay, tracking pixels, or remote fonts, so no tracking
          banner is shown.
        </p>

        {gpc && (
          <p className="mt-4 rounded-lg border border-accent/30 bg-accent/10 px-4 py-3 text-sm">
            Global Privacy Control is active. Product analytics and external telemetry are recorded
            as denied; no browser vendor loads in either state.
          </p>
        )}
        {message && <p className="mt-4 text-sm text-emerald-400">{message}</p>}
        {error && <p className="mt-4 text-sm text-red-400">{error}</p>}

        <section className="mt-6 rounded-xl border border-border bg-surface p-5">
          <label className="text-sm font-semibold" htmlFor="privacy-region">
            Policy region recorded with new choices
          </label>
          <select
            id="privacy-region"
            value={region}
            onChange={(event) => setRegion(event.target.value as PrivacyRegion)}
            className="mt-3 w-full rounded-lg border border-border bg-surface-2 px-3 py-2 text-sm"
          >
            {REGIONS.map((option) => (
              <option key={option.value} value={option.value}>{option.label}</option>
            ))}
          </select>
          <p className="mt-2 text-xs text-muted">
            This is a user-selected policy context, not inferred location. Notice version: {registry?.purpose_registry_version ?? "loading"}.
          </p>
        </section>

        <section className="mt-6 space-y-3" aria-labelledby="optional-purposes">
          <h2 id="optional-purposes" className="text-lg font-semibold">Optional purposes</h2>
          {(registry?.purposes.filter((purpose) => purpose.optional) ?? []).map((purpose) => {
            const decision = decisionsByPurpose.get(purpose.id);
            const retention = retentionById.get(purpose.retention_profile);
            const available = retention?.approved === true;
            const gpcLocked = gpc && GPC_PURPOSES.has(purpose.id);
            const busy = busyPurpose === purpose.id;
            return (
              <article key={purpose.id} className="rounded-xl border border-border bg-surface p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h3 className="font-semibold">{purpose.label}</h3>
                    <p className="mt-1 text-xs text-muted">Recipients: {purpose.recipients.join(", ")}</p>
                  </div>
                  <span className="rounded-full bg-surface-2 px-3 py-1 text-xs">
                    {decisionLabel(decision)}
                  </span>
                </div>
                <p className="mt-3 text-sm text-muted">Withdrawal effect: {purpose.withdrawal_effect.replaceAll("_", " ")}.</p>
                {!available && (
                  <p className="mt-2 text-xs text-amber-400">
                    Not activatable: the retention profile still requires an owner decision.
                  </p>
                )}
                {purpose.id === MAIL_PURPOSE ? (
                  <Link className="mt-4 inline-block text-sm text-accent" href="/mail/preferences">
                    Manage digest, research and marketing mail choices
                  </Link>
                ) : (
                  <div className="mt-4 flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={!available || gpcLocked || busy}
                      onClick={() => void saveChoice(purpose.id, true)}
                      className="rounded-full bg-accent px-4 py-2 text-sm text-white disabled:opacity-40"
                    >
                      Allow
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void saveChoice(purpose.id, false)}
                      className="rounded-full border border-border px-4 py-2 text-sm disabled:opacity-40"
                    >
                      {decision?.state === "granted" ? "Withdraw" : "Do not allow"}
                    </button>
                  </div>
                )}
                {decision && (
                  <p className="mt-3 text-xs text-muted">
                    Region {decision.policy_region}; source {decision.decision_source}; expires {decision.expires_at ? new Date(decision.expires_at).toLocaleDateString() : "with the notice version"}.
                  </p>
                )}
              </article>
            );
          })}
        </section>

        <section className="mt-6 rounded-xl border border-border bg-surface p-5">
          <h2 className="text-lg font-semibold">Browser storage</h2>
          <ul className="mt-3 space-y-2 text-sm text-muted">
            <li>Secure httpOnly access and refresh cookies carry the authenticated session.</li>
            <li>A readable CSRF cookie/local fallback protects state-changing requests.</li>
            <li>Account-shell, theme and language values are first-party functional storage.</li>
            <li>The service worker keeps a versioned first-party offline shell.</li>
            <li>The mounted compatibility client may leave a legacy local bearer token.</li>
          </ul>
          <div className="mt-4 flex flex-wrap gap-2">
            <button type="button" onClick={() => void clearFunctional()} className="rounded-full border border-border px-4 py-2 text-sm">
              Clear preferences &amp; offline data
            </button>
            <button type="button" onClick={() => void clearAndSignOut()} className="rounded-full border border-red-500/40 px-4 py-2 text-sm text-red-400">
              Sign out &amp; clear all browser data
            </button>
          </div>
        </section>

        <p className="mt-6 text-xs text-muted">
          The public privacy policy remains an implementation-aligned draft pending legal review.
          <a className="ml-1 text-accent" href="https://fluctara.com/privacy-policy.html">Read the draft policy</a>.
        </p>
      </main>
    </div>
  );
}
