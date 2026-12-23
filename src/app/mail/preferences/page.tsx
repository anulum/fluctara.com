// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Authenticated mail preference and consent management
"use client";

import { failureText } from "@/lib/failure-text";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { AppHeader } from "@/components/AppHeader";
import { PoliteMessage } from "@/components/PoliteMessage";
import { useAuth } from "@/lib/auth";
import { api, type MailPreferences, type OptionalMailPurpose } from "@/lib/api";

interface OptionalToggle {
  key: OptionalMailPurpose;
  field: "digest_enabled" | "research_enabled" | "marketing_enabled";
  label: string;
  description: string;
  unsubscribeLabel: string;
  unsubscribedMessage: string;
}

const OPTIONAL_TOGGLES: OptionalToggle[] = [
  {
    key: "digest",
    field: "digest_enabled",
    label: "Digest summaries",
    description: "Periodic summaries of your practice and app activity.",
    unsubscribeLabel: "Unsubscribe from digest summaries",
    unsubscribedMessage: "Digest summaries unsubscribed.",
  },
  {
    key: "research",
    field: "research_enabled",
    label: "Research participation",
    description: "Optional research invitations and cohort updates.",
    unsubscribeLabel: "Unsubscribe from research participation",
    unsubscribedMessage: "Research participation unsubscribed.",
  },
  {
    key: "marketing",
    field: "marketing_enabled",
    label: "Product marketing",
    description: "Optional product announcements, offers, and commercial updates.",
    unsubscribeLabel: "Unsubscribe from product marketing",
    unsubscribedMessage: "Product marketing unsubscribed.",
  },
];

const REQUIRED_ROWS = [
  ["Security alerts", "Login, MFA, password, and account-protection notices."],
  ["Account notices", "Verification and account lifecycle messages."],
  ["Billing notices", "Checkout, subscription, invoice, and payment messages."],
  ["Product notices", "Required product and service-operation notices."],
] as const;

/** Shown when the saved choices cannot be read; the form stays locked so nothing is overwritten. */
const LOAD_FAILED_MESSAGE =
  "Could not load your mail preferences. Nothing was changed. Retry to load them before editing.";

type LoadState = "loading" | "ready" | "failed";

const EMPTY_PREFS: MailPreferences = {
  user_id: "",
  security_enabled: true,
  account_enabled: true,
  billing_enabled: true,
  product_notice_enabled: true,
  digest_enabled: false,
  research_enabled: false,
  marketing_enabled: false,
  preferred_locale: "en",
  updated_at: null,
  consents: { digest: false, research: false, marketing: false },
};

export default function MailPreferencesPage() {
  const { user, hydrated } = useAuth();
  const router = useRouter();
  useEffect(() => {
    if (hydrated && !user) router.replace("/login");
  }, [hydrated, user, router]);

  if (!hydrated || !user) {
    return <div className="flex-1 flex items-center justify-center text-muted">Loading...</div>;
  }

  return <MailPreferencesForm key={user.id} />;
}

/** Keep one editable draft per authenticated account across profile refreshes. */
function MailPreferencesForm() {
  const [prefs, setPrefs] = useState<MailPreferences>(EMPTY_PREFS);
  const [loadState, setLoadState] = useState<LoadState>("loading");
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    api
      .getMailPreferences()
      .then((next) => {
        if (active) {
          setPrefs(next);
          setLoadState("ready");
        }
      })
      .catch(() => {
        // The form stays locked: saving over defaults would overwrite choices nobody read.
        if (active) {
          setError(LOAD_FAILED_MESSAGE);
          setLoadState("failed");
        }
      });
    return () => {
      active = false;
    };
  }, [loadAttempt]);

  const retryLoad = useCallback(() => {
    setError(null);
    setLoadState("loading");
    setLoadAttempt((attempt) => attempt + 1);
  }, []);

  const locked = busy || loadState !== "ready";

  const updateOptional = useCallback(
    (field: OptionalToggle["field"], checked: boolean) => {
      setPrefs((current) => ({ ...current, [field]: checked }));
      setMessage(null);
    },
    [],
  );

  const save = useCallback(async () => {
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const saved = await api.updateMailPreferences({
        digest_enabled: prefs.digest_enabled,
        research_enabled: prefs.research_enabled,
        marketing_enabled: prefs.marketing_enabled,
        preferred_locale: prefs.preferred_locale,
      });
      setPrefs(saved);
      setMessage("Mail preferences saved.");
    } catch (err) {
      setError(failureText(err, "Could not save mail preferences"));
    } finally {
      setBusy(false);
    }
  }, [prefs]);

  const unsubscribe = useCallback(async (toggle: OptionalToggle) => {
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const result = await api.unsubscribeMail(toggle.key);
      setPrefs(result.preferences);
      setMessage(toggle.unsubscribedMessage);
    } catch (err) {
      setError(failureText(err, "Could not unsubscribe"));
    } finally {
      setBusy(false);
    }
  }, []);

  return (
    <div className="flex-1">
      <AppHeader />
      <main className="mx-auto max-w-3xl px-6 py-8">
        <h1 className="text-2xl font-semibold text-foreground">Mail preferences</h1>
        <p className="mt-2 text-sm leading-6 text-muted">
          Required account, security, billing, and service notices stay enabled. Optional mail only
          continues when you choose it, and unsubscribe actions create persistent suppression state.
        </p>

        {error && (
          <p
            role="alert"
            className="mt-4 rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-2 text-sm text-red-300"
          >
            {error}
          </p>
        )}
        {loadState === "failed" && (
          <button
            type="button"
            onClick={retryLoad}
            className="mt-3 rounded-md border border-border px-4 py-2 text-sm text-muted transition-colors hover:text-foreground"
          >
            Retry loading mail preferences
          </button>
        )}
        <PoliteMessage
          message={message}
          className="mt-4 rounded-lg border border-accent/30 bg-accent/10 px-4 py-2 text-sm text-accent"
        />

        <section className="mt-6">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-muted">
            Required mail
          </h2>
          <div className="mt-3 divide-y divide-border rounded-lg border border-border bg-surface">
            {REQUIRED_ROWS.map(([label, description]) => (
              <div key={label} className="flex items-start justify-between gap-4 px-4 py-3">
                <div>
                  <p className="text-sm font-medium text-foreground">{label}</p>
                  <p className="mt-0.5 text-xs leading-5 text-muted">{description}</p>
                </div>
                <span className="rounded-md border border-border bg-surface-2 px-2 py-1 text-xs text-muted">
                  Required
                </span>
              </div>
            ))}
          </div>
        </section>

        <section className="mt-8">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold uppercase tracking-wide text-muted">
                Optional mail
              </h2>
              <p className="mt-1 text-xs text-muted">
                These choices control digest, research, and marketing consent only.
              </p>
            </div>
            <label className="text-sm text-muted">
              Preferred language for email
              <select
                value={prefs.preferred_locale}
                onChange={(event) =>
                  setPrefs((current) => ({ ...current, preferred_locale: event.target.value }))
                }
                aria-label="Preferred language for email"
                disabled={locked}
                className="mt-1 block rounded-md border border-border bg-surface-2 px-3 py-2 text-foreground"
              >
                <option value="en">English</option>
                <option value="sk">Slovak</option>
              </select>
            </label>
          </div>

          <div className="mt-3 space-y-3">
            {OPTIONAL_TOGGLES.map((toggle) => {
              const checked = prefs[toggle.field];
              return (
                <div
                  key={toggle.key}
                  className="grid gap-3 rounded-lg border border-border bg-surface p-4 sm:grid-cols-[1fr_auto]"
                >
                  <label className="flex items-start gap-3">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={(event) => updateOptional(toggle.field, event.target.checked)}
                      aria-label={toggle.label}
                      disabled={locked}
                      className="mt-1 accent-accent"
                    />
                    <span>
                      <span className="block text-sm font-medium text-foreground">
                        {toggle.label}
                      </span>
                      <span className="mt-0.5 block text-xs leading-5 text-muted">
                        {toggle.description}
                      </span>
                    </span>
                  </label>
                  <button
                    type="button"
                    disabled={locked || !checked}
                    onClick={() => void unsubscribe(toggle)}
                    className="rounded-md border border-border px-3 py-2 text-sm text-muted transition-colors hover:text-foreground disabled:opacity-45"
                  >
                    {toggle.unsubscribeLabel}
                  </button>
                </div>
              );
            })}
          </div>
        </section>

        <div className="mt-6 flex items-center gap-3">
          <button
            type="button"
            onClick={() => void save()}
            disabled={locked}
            className="rounded-md bg-gradient-to-r from-accent to-accent-2 px-5 py-2.5 text-sm font-medium text-white transition-opacity hover:opacity-90 disabled:opacity-50"
          >
            {busy ? "Saving..." : "Save mail preferences"}
          </button>
        </div>
      </main>
    </div>
  );
}
