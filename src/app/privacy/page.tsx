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
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AppHeader } from "@/components/AppHeader";
import { PoliteMessage } from "@/components/PoliteMessage";
import {
  api,
  RefusedRequestError,
  type PrivacyDecision,
  type PrivacyRegion,
  type PrivacyRegistry,
  type RightsOperationResponse,
  type SovereigntyProfileField,
  type SovereigntySnapshot,
} from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { noticeVersionFor } from "@/lib/privacy-choice";
import {
  clearAllBrowserData,
  clearFunctionalBrowserData,
  globalPrivacyControlEnabled,
  rememberIncompleteCleanup,
  unclearedStoresNotice,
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

function visibleValue(value: unknown): string {
  if (typeof value === "string") return value;
  if (value === null || value === undefined) return "No value retained";
  return JSON.stringify(value);
}

function requestKey(prefix: string): string {
  return `${prefix}-${Date.now()}`;
}

const PENDING_ERASURE_STORAGE_ITEM = "fluctara.privacy-pending-erasure.v1";

interface PendingErasureRecord {
  userId: string;
  key: string;
}

function readPendingErasureRecord(): PendingErasureRecord | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(PENDING_ERASURE_STORAGE_ITEM);
    if (!raw) return null;
    if (raw.startsWith("{")) {
      const parsed = JSON.parse(raw) as Partial<PendingErasureRecord>;
      if (typeof parsed.key === "string" && parsed.key.length > 0) {
        return { userId: typeof parsed.userId === "string" ? parsed.userId : "", key: parsed.key };
      }
      return null;
    }
    return { userId: "", key: raw };
  } catch {
    return null;
  }
}

function readPendingErasureKey(userId?: string): string | null {
  const rec = readPendingErasureRecord();
  if (!rec) return null;
  if (userId !== undefined && rec.userId && rec.userId !== userId) return null;
  return rec.key;
}

function writePendingErasureKey(userId: string | null, key: string | null): void {
  if (typeof window === "undefined") return;
  try {
    if (key) {
      window.sessionStorage.setItem(
        PENDING_ERASURE_STORAGE_ITEM,
        JSON.stringify({ userId: userId ?? "", key }),
      );
    } else {
      window.sessionStorage.removeItem(PENDING_ERASURE_STORAGE_ITEM);
    }
  } catch {
    /* sessionStorage unavailable */
  }
}

function selectedCorrection(
  field: SovereigntyProfileField,
  corrections: Record<string, string>,
): string {
  const current = typeof field.value === "string" ? field.value : null;
  return (
    corrections[field.field_id] ??
    (current !== null && field.allowed_values.includes(current)
      ? current
      : String(field.allowed_values[0] ?? ""))
  );
}

function errorMessage(caught: unknown, fallback: string): string {
  return caught instanceof Error ? caught.message : fallback;
}

/** Manage privacy consents, personal sovereignty records, data exports, and account erasure. */
export default function PrivacyPage() {
  const { user, hydrated, logout } = useAuth();
  const router = useRouter();
  const [resumeKey, setResumeKey] = useState<string | null>(() => readPendingErasureKey());
  // A completed erasure ends the session, so `user` turns null. The page keeps showing
  // the erased account's receipt until the person chooses to return to sign-in.
  const [erasedUserId, setErasedUserId] = useState<string | null>(null);

  useEffect(() => {
    if (hydrated && !user && !resumeKey && !erasedUserId) router.replace("/login");
  }, [hydrated, user, resumeKey, erasedUserId, router]);

  if (!hydrated) {
    return <div className="flex-1 flex items-center justify-center text-muted">Loading…</div>;
  }

  const contentUserId = user?.id ?? erasedUserId;
  if (contentUserId === null) {
    if (resumeKey) {
      return (
        <InterruptedErasureResume
          pendingKey={resumeKey}
          onKeyCleared={() => setResumeKey(null)}
        />
      );
    }
    return <div className="flex-1 flex items-center justify-center text-muted">Loading…</div>;
  }

  // The same key across the session's end keeps the receipt state of this view.
  return (
    <PrivacyContent
      key={contentUserId}
      userId={contentUserId}
      onPendingErasureChange={setResumeKey}
      onErasureCompleted={setErasedUserId}
      logout={logout}
    />
  );
}

function InterruptedErasureResume({
  pendingKey,
  onKeyCleared,
}: {
  pendingKey: string;
  onKeyCleared: () => void;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(
    "An earlier account deletion finished only partially. Ordinary account sign-in is already closed, and this tab retains your scoped retry credential to finish the remaining deletion.",
  );
  const [erasure, setErasure] = useState<RightsOperationResponse | null>(null);
  const [retryEnded, setRetryEnded] = useState(false);
  const activeRef = useRef(true);

  useEffect(() => {
    activeRef.current = true;
    return () => {
      activeRef.current = false;
    };
  }, []);

  const retryPending = async () => {
    setBusy(true);
    setError(null);
    try {
      const result = await api.deletePrivacyAccount(pendingKey);
      if (!activeRef.current) return;
      if (result.receipt.status !== "completed") {
        setErasure(result);
        setMessage(
          "Deletion still finished only partially. Your scoped retry credential remains active so you can retry once the interrupted component recovers.",
        );
        return;
      }
      writePendingErasureKey(null, null);
      await api.logout().catch(() => undefined);
      const { failed } = await clearAllBrowserData();
      if (!activeRef.current) return;
      setErasure(result);
      setMessage(
        "The active-store deletion request completed. Review each component below; backups and external copies have separate boundaries." +
          (failed.length ? ` ${unclearedStoresNotice(failed)}` : ""),
      );
    } catch (caught) {
      if (!activeRef.current) return;
      if (caught instanceof RefusedRequestError && caught.status === 401) {
        // The view stays until the person leaves it; clearing the key above it would close it unread.
        writePendingErasureKey(null, null);
        setRetryEnded(true);
        setMessage(null);
        setError(
          "The scoped deletion retry session has expired or was already completed. Return to sign in if you need to inspect account status.",
        );
      } else {
        setError(errorMessage(caught, "Could not resume the account deletion"));
      }
    } finally {
      if (activeRef.current) setBusy(false);
    }
  };

  const finishToLogin = () => {
    writePendingErasureKey(null, null);
    onKeyCleared();
    router.replace("/login");
  };

  return (
    <div className="flex-1">
      <AppHeader />
      <main className="mx-auto max-w-3xl px-6 py-8">
        <h1 className="text-2xl font-semibold">Resume incomplete account deletion</h1>
        <PoliteMessage
          message={message}
          className="mt-4 rounded-lg border border-amber-500/40 bg-amber-950/30 p-3 text-sm text-amber-100"
        />
        {error && (
          <p
            role="alert"
            className="mt-4 rounded-lg border border-red-500/40 bg-red-950/30 p-3 text-sm text-red-200"
          >
            {error}
          </p>
        )}
        <section className="mt-6 rounded-xl border border-border bg-surface p-5">
          {erasure ? (
            <div>
              <p className="text-sm">Receipt status: {erasure.receipt.status}</p>
              <ul className="mt-3 space-y-2 text-sm text-muted">
                {erasure.receipt.components.map((component) => (
                  <li key={component.component_id}>
                    {component.component_id}: {component.component_status.replaceAll("_", " ")} (
                    {component.action_code})
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          <div className="mt-4 flex flex-wrap gap-3">
            {!retryEnded && erasure?.receipt.status !== "completed" && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void retryPending()}
                className="rounded-full border border-amber-300/60 px-4 py-2 text-sm text-amber-100 disabled:opacity-40"
              >
                {busy ? "Retrying…" : "Retry incomplete deletion"}
              </button>
            )}
            <button
              type="button"
              onClick={finishToLogin}
              className="rounded-full border border-border px-4 py-2 text-sm"
            >
              Finish: return to sign in
            </button>
          </div>
        </section>
      </main>
    </div>
  );
}

function PrivacyContent({
  userId,
  onPendingErasureChange,
  onErasureCompleted,
  logout,
}: {
  userId: string;
  onPendingErasureChange: (key: string | null) => void;
  onErasureCompleted: (userId: string) => void;
  logout: () => Promise<void>;
}) {
  const router = useRouter();
  const [registry, setRegistry] = useState<PrivacyRegistry | null>(null);
  const [decisions, setDecisions] = useState<PrivacyDecision[]>([]);
  const [sovereignty, setSovereignty] = useState<SovereigntySnapshot | null>(null);
  const [region, setRegion] = useState<PrivacyRegion>("unknown");
  const [busyPurpose, setBusyPurpose] = useState<string | null>(null);
  const [busyRight, setBusyRight] = useState<string | null>(null);
  const [corrections, setCorrections] = useState<Record<string, string>>({});
  const [accountConfirmation, setAccountConfirmation] = useState("");
  const [erasure, setErasure] = useState<RightsOperationResponse | null>(null);
  const [pendingErasureKey, setPendingErasureKey] = useState<string | null>(() =>
    readPendingErasureKey(userId),
  );
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const gpc = globalPrivacyControlEnabled();
  const activeRef = useRef(true);

  useEffect(() => {
    activeRef.current = true;
    return () => {
      activeRef.current = false;
    };
  }, []);

  const fetchPrivacyState = useCallback(async () => {
    const [nextRegistry, current, personal] = await Promise.all([
      api.privacyRegistry(),
      api.privacyConsents(),
      api.privacySovereignty(),
    ]);
    let nextDecisions = current;
    if (gpc) {
      const byPurpose = new Map(current.map((decision) => [decision.purpose_id, decision]));
      const updates = await Promise.all(
        [...GPC_PURPOSES]
          .filter((purpose) => {
            const decision = byPurpose.get(purpose);
            return !(
              decision?.notice_version === noticeVersionFor(nextRegistry, purpose) &&
              decision.decision_source === "browser.gpc" &&
              decision.state === "withdrawn"
            );
          })
          .map((purpose) =>
            api.recordPrivacyConsent({
              purpose,
              granted: false,
              notice_version: noticeVersionFor(nextRegistry, purpose),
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
    return { registry: nextRegistry, decisions: nextDecisions, sovereignty: personal };
  }, [gpc, region]);

  const load = useCallback(async () => {
    try {
      const nextState = await fetchPrivacyState();
      if (!activeRef.current) return;
      setError(null);
      setRegistry(nextState.registry);
      setDecisions(nextState.decisions);
      setSovereignty(nextState.sovereignty);
    } catch (caught) {
      if (activeRef.current) {
        setError(errorMessage(caught, "Could not load privacy controls"));
      }
    }
  }, [fetchPrivacyState]);

  useEffect(() => {
    let cancelled = false;
    void fetchPrivacyState()
      .then((nextState) => {
        if (cancelled) return;
        setError(null);
        setRegistry(nextState.registry);
        setDecisions(nextState.decisions);
        setSovereignty(nextState.sovereignty);
      })
      .catch((caught: unknown) => {
        if (!cancelled) {
          setError(errorMessage(caught, "Could not load privacy controls"));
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
          notice_version: noticeVersionFor(registry, purpose),
          policy_region: region,
        });
      }
      if (!activeRef.current) return;
      await load();
      if (activeRef.current) {
        setMessage(granted ? "Choice saved." : "Choice declined or withdrawn.");
      }
    } catch (caught) {
      if (activeRef.current) {
        setError(errorMessage(caught, "Could not save privacy choice"));
      }
    } finally {
      if (activeRef.current) setBusyPurpose(null);
    }
  };

  const clearFunctional = async () => {
    setError(null);
    setMessage(null);
    const result = await clearFunctionalBrowserData();
    if (!activeRef.current) return;
    const cleared = `Cleared ${result.storageKeys.length} local keys, ${result.caches.length} caches and ${result.serviceWorkers} service workers.`;
    if (result.failed.length) setError(`${cleared} ${unclearedStoresNotice(result.failed)}`);
    else setMessage(cleared);
  };

  const clearAndSignOut = async () => {
    setError(null);
    try {
      await logout();
    } catch {
      if (activeRef.current) {
        setError(
          "Sign out could not be confirmed. You may still be signed in, and nothing was cleared. Try again when connected.",
        );
      }
      return;
    }
    // Once sign-out succeeds, complete the local wipe even if logout() already unmounted this view.
    rememberIncompleteCleanup((await clearAllBrowserData()).failed);
    if (!activeRef.current) return;
    router.replace("/login");
  };

  const latestProfile = sovereignty?.body_and_sensory_profile?.revisions.at(-1) ?? null;

  const correctProfileField = async (field: SovereigntyProfileField) => {
    if (!latestProfile) return;
    const value = selectedCorrection(field, corrections);
    if (!field.allowed_values.includes(value)) {
      setError("Choose one of the reviewed values before saving a correction.");
      return;
    }
    setBusyRight(`correct:${field.field_id}`);
    setError(null);
    setMessage(null);
    try {
      const effective = new Date();
      const expires = new Date(
        effective.getTime() + field.max_freshness_hours * 60 * 60 * 1000,
      );
      await api.appendBodyProfileRevision({
        idempotency_key: requestKey(`correct-${field.field_id}`),
        expected_revision: latestProfile.revision,
        schema_version: latestProfile.schema_version,
        notice_version: registry
          ? noticeVersionFor(registry, latestProfile.purpose_id)
          : latestProfile.notice_version,
        purpose_id: latestProfile.purpose_id,
        fields: [
          {
            field_id: field.field_id,
            state: "value",
            value,
            provenance: field.provenance,
            measurement_method: field.measurement_method,
            confidence: field.confidence,
            effective_at: effective.toISOString(),
            expires_at: expires.toISOString(),
            correction_of_revision: latestProfile.revision,
          },
        ],
      });
      if (!activeRef.current) return;
      await load();
      if (activeRef.current) {
        setMessage(`${field.field_id} was corrected in a new profile revision.`);
      }
    } catch (caught) {
      if (activeRef.current) {
        setError(errorMessage(caught, "Could not save the correction"));
      }
    } finally {
      if (activeRef.current) setBusyRight(null);
    }
  };

  const deleteField = async (
    domain: "body_profile" | "context_profile",
    fieldId: string,
    revision: number,
  ) => {
    setBusyRight(`delete:${domain}:${fieldId}`);
    setError(null);
    setMessage(null);
    try {
      const result = await api.deletePrivacyFields({
        domain,
        idempotency_key: requestKey(`delete-${fieldId}`),
        expected_revision: revision,
        field_ids: [fieldId],
      });
      if (!activeRef.current) return;
      await load();
      if (activeRef.current) {
        setMessage(
          `${fieldId} was removed from retained ${domain.replace("_", " ")} records. ${result.compiler_reset.consequence}`,
        );
      }
    } catch (caught) {
      if (activeRef.current) {
        setError(errorMessage(caught, "Could not delete the selected field"));
      }
    } finally {
      if (activeRef.current) setBusyRight(null);
    }
  };

  const downloadExport = async (format: "machine" | "human") => {
    setBusyRight(`export:${format}`);
    setError(null);
    try {
      const blob = await api.downloadPrivacyExport(format);
      if (!activeRef.current) return;
      const href = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = href;
      anchor.download = `fluctara-personal-data.${format === "machine" ? "json" : "txt"}`;
      anchor.click();
      URL.revokeObjectURL(href);
      setMessage(`${format === "machine" ? "Machine-readable" : "Human-readable"} export downloaded.`);
    } catch (caught) {
      if (activeRef.current) {
        setError(errorMessage(caught, "Could not export personal data"));
      }
    } finally {
      if (activeRef.current) setBusyRight(null);
    }
  };

  const deleteAccount = async () => {
    if (accountConfirmation !== "DELETE MY ACCOUNT" && !pendingErasureKey) return;
    setBusyRight("delete-account");
    setError(null);
    setMessage(null);
    const idempotencyKey = pendingErasureKey ?? requestKey("erase-account");
    writePendingErasureKey(userId, idempotencyKey);
    setPendingErasureKey(idempotencyKey);
    onPendingErasureChange(idempotencyKey);
    try {
      const result = await api.deletePrivacyAccount(idempotencyKey);
      if (result.receipt.status !== "completed") {
        // Keep the scoped session cookie and idempotency key intact so the listener can
        // retry the exact same erasure job once any interrupted component recovers.
        if (activeRef.current) {
          setErasure(result);
          setMessage(
            "Deletion finished only partially. Your scoped session stays active so you can retry the same deletion request once the interrupted component recovers.",
          );
        }
        return;
      }
      writePendingErasureKey(userId, null);
      if (activeRef.current) {
        setPendingErasureKey(null);
        onPendingErasureChange(null);
        // Before the sign-out ends the session, so the page keeps this view and its receipt.
        onErasureCompleted(userId);
      }
      // Only after a completed receipt, revoke residual auth cookies and clear browser data.
      await api.logout().catch(() => undefined);
      const { failed } = await clearAllBrowserData();
      if (!activeRef.current) return;
      setErasure(result);
      setMessage(
        "The active-store deletion request completed. Review each component below; backups and external copies have separate boundaries." +
          (failed.length ? ` ${unclearedStoresNotice(failed)}` : ""),
      );
    } catch (caught) {
      if (activeRef.current) {
        setError(errorMessage(caught, "Could not delete the account data"));
      }
    } finally {
      if (activeRef.current) setBusyRight(null);
    }
  };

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
        <PoliteMessage message={message} className="mt-4 text-sm text-emerald-400" />
        {error && <p role="alert" className="mt-4 text-sm text-red-400">{error}</p>}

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

        <section className="mt-6 rounded-xl border border-border bg-surface p-5" aria-labelledby="personal-data-heading">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 id="personal-data-heading" className="text-lg font-semibold">Your profile and context data</h2>
              <p className="mt-1 text-sm text-muted">
                Inspect each retained value, where it came from, and why Fluctara uses it.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button type="button" disabled={busyRight !== null} onClick={() => void downloadExport("machine")} className="rounded-full border border-border px-4 py-2 text-sm disabled:opacity-40">
                Download machine JSON
              </button>
              <button type="button" disabled={busyRight !== null} onClick={() => void downloadExport("human")} className="rounded-full border border-border px-4 py-2 text-sm disabled:opacity-40">
                Download readable text
              </button>
            </div>
          </div>

          <h3 className="mt-6 font-semibold">Body and sensory profile</h3>
          {!latestProfile ? (
            <p className="mt-2 text-sm text-muted">No body or sensory profile is retained.</p>
          ) : (
            <div className="mt-3 space-y-3">
              {latestProfile.fields.map((field) => (
                <article key={field.field_id} className="rounded-lg border border-border bg-surface-2 p-4">
                  <div className="flex flex-wrap justify-between gap-2">
                    <div>
                      <h4 className="font-medium">{field.path}</h4>
                      <p className="text-xs text-muted">{field.field_id} · source {field.provenance} · confidence {field.confidence}</p>
                    </div>
                    <span className="text-sm">{visibleValue(field.value)}</span>
                  </div>
                  <p className="mt-2 text-sm text-muted">{field.explanation}</p>
                  <p className="mt-1 text-xs text-muted">Data minimisation: {field.minimisation}</p>
                  <div className="mt-3 flex flex-wrap items-end gap-2">
                    {field.allowed_values.length > 0 && (
                      <label className="text-xs">
                        Correct value
                        <select
                          aria-label={`Correct ${field.field_id}`}
                          value={selectedCorrection(field, corrections)}
                          onChange={(event) => setCorrections((current) => ({ ...current, [field.field_id]: event.target.value }))}
                          className="mt-1 block rounded-lg border border-border bg-surface px-3 py-2 text-sm"
                        >
                          {field.allowed_values.map((value) => <option key={String(value)} value={String(value)}>{String(value)}</option>)}
                        </select>
                      </label>
                    )}
                    <button type="button" disabled={busyRight !== null || field.allowed_values.length === 0} onClick={() => void correctProfileField(field)} className="rounded-full border border-accent/50 px-4 py-2 text-sm disabled:opacity-40">
                      Save correction
                    </button>
                    <button type="button" disabled={busyRight !== null} onClick={() => void deleteField("body_profile", field.field_id, latestProfile.revision)} className="rounded-full border border-red-500/40 px-4 py-2 text-sm text-red-400 disabled:opacity-40">
                      Delete this field
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}

          <h3 className="mt-6 font-semibold">Short-lived context</h3>
          {!sovereignty?.context_profile ? (
            <p className="mt-2 text-sm text-muted">No current context profile is retained.</p>
          ) : sovereignty.context_profile.snapshot.fields.length === 0 ? (
            <p className="mt-2 text-sm text-muted">No live context values are retained.</p>
          ) : (
            <div className="mt-3 space-y-3">
              {sovereignty.context_profile.snapshot.fields.map((field) => (
                <article key={field.field_id} className="rounded-lg border border-border bg-surface-2 p-4">
                  <div className="flex flex-wrap justify-between gap-2">
                    <div>
                      <h4 className="font-medium">{field.path}</h4>
                      <p className="text-xs text-muted">{field.field_id} · source {field.source} · quality {field.quality}</p>
                    </div>
                    <span className="text-sm">{visibleValue(field.value)}</span>
                  </div>
                  <p className="mt-2 text-sm text-muted">{field.explanation}</p>
                  <button type="button" disabled={busyRight !== null} onClick={() => void deleteField("context_profile", field.field_id, sovereignty.context_profile!.current_revision)} className="mt-3 rounded-full border border-red-500/40 px-4 py-2 text-sm text-red-400 disabled:opacity-40">
                    Delete this field
                  </button>
                </article>
              ))}
            </div>
          )}

          {(sovereignty?.field_deletion_tombstones.length ?? 0) > 0 && (
            <details className="mt-5 text-sm">
              <summary className="cursor-pointer font-medium">Deletion evidence</summary>
              <ul className="mt-2 space-y-2 text-muted">
                {sovereignty!.field_deletion_tombstones.map((item) => (
                  <li key={item.tombstone_id}>{item.domain}: {item.field_ids.join(", ")} · revision {item.previous_revision} → {item.resulting_revision}</li>
                ))}
              </ul>
            </details>
          )}
        </section>

        <section className="mt-6 rounded-xl border border-border bg-surface p-5" aria-labelledby="deletion-boundaries-heading">
          <h2 id="deletion-boundaries-heading" className="text-lg font-semibold">What corrections and deletion change</h2>
          <p className="mt-2 text-sm text-muted">
            A correction or field deletion advances the source revision. Any earlier compiler request becomes stale and must be rebuilt. Previously downloaded or delivered packages cannot be remotely retracted.
          </p>
          {(sovereignty?.derived_data_lineage ?? []).map((lineage) => (
            <div key={lineage.consumer} className="mt-4 rounded-lg border border-border bg-surface-2 p-4 text-sm">
              <p className="font-medium">Derived consumer: {lineage.consumer.replaceAll("_", " ")}</p>
              <p className="mt-1 text-muted">
                Sources: {lineage.sources.map((source) => `${source.domain} revision ${source.revision ?? "none"}`).join("; ")}.
              </p>
              <p className="mt-1 text-muted">{lineage.reset_consequence}</p>
            </div>
          ))}
          <ul className="mt-4 space-y-3 text-sm text-muted">
            {(sovereignty?.deletion_boundaries ?? []).map((boundary) => (
              <li key={boundary.surface}><span className="font-medium text-foreground">{boundary.surface.replaceAll("_", " ")}:</span> {boundary.effect}</li>
            ))}
          </ul>
        </section>

        <section className="mt-6 rounded-xl border border-red-500/30 bg-surface p-5" aria-labelledby="account-deletion-heading">
          <h2 id="account-deletion-heading" className="text-lg font-semibold">Delete account data</h2>
          {!erasure ? (
            <>
              <p className="mt-2 text-sm text-muted">
                This starts a receipt-backed deletion across active Fluctara stores. It does not claim to erase every backup or copy already downloaded or held externally.
              </p>
              {pendingErasureKey && (
                <div className="mt-3 rounded-lg border border-amber-500/40 bg-amber-950/40 p-3 text-sm text-amber-100">
                  <p>An earlier account deletion request did not finish. Retry with the same request key.</p>
                  <button
                    type="button"
                    disabled={busyRight !== null}
                    onClick={() => void deleteAccount()}
                    className="mt-2 rounded-full border border-amber-300/60 px-4 py-1.5 text-sm text-amber-100 disabled:opacity-40"
                  >
                    Retry incomplete deletion
                  </button>
                </div>
              )}
              <label className="mt-4 block text-sm" htmlFor="account-delete-confirmation">
                Type <strong>DELETE MY ACCOUNT</strong> to continue
              </label>
              <input id="account-delete-confirmation" value={accountConfirmation} onChange={(event) => setAccountConfirmation(event.target.value)} className="mt-2 w-full rounded-lg border border-border bg-surface-2 px-3 py-2 text-sm" autoComplete="off" />
              <button type="button" disabled={accountConfirmation !== "DELETE MY ACCOUNT" || busyRight !== null} onClick={() => void deleteAccount()} className="mt-3 rounded-full border border-red-500/50 px-4 py-2 text-sm text-red-400 disabled:opacity-40">
                Delete account from active stores
              </button>
            </>
          ) : (
            <div className="mt-4">
              <p className="text-sm">Receipt status: {erasure.receipt.status}</p>
              <ul className="mt-3 space-y-2 text-sm text-muted">
                {erasure.receipt.components.map((component) => (
                  <li key={component.component_id}>{component.component_id}: {component.component_status.replaceAll("_", " ")} ({component.action_code})</li>
                ))}
              </ul>
              <div className="mt-4 flex flex-wrap gap-2">
                {erasure.receipt.status !== "completed" && (
                  <button
                    type="button"
                    disabled={busyRight !== null}
                    onClick={() => void deleteAccount()}
                    className="rounded-full border border-amber-400/60 px-4 py-2 text-sm text-amber-200 disabled:opacity-40"
                  >
                    Retry incomplete deletion
                  </button>
                )}
                {erasure.receipt.status === "completed" ? (
                  // The sign-out and the local wipe already ran; signing out again would
                  // fail on the revoked session and strand the person here.
                  <button type="button" onClick={() => router.replace("/login")} className="rounded-full border border-border px-4 py-2 text-sm">
                    Finish: return to sign in
                  </button>
                ) : (
                  <button type="button" onClick={() => void clearAndSignOut()} className="rounded-full border border-border px-4 py-2 text-sm">
                    Finish: sign out and clear local preferences
                  </button>
                )}
              </div>
            </div>
          )}
        </section>

        <section className="mt-6 rounded-xl border border-border bg-surface p-5">
          <h2 className="text-lg font-semibold">Browser storage</h2>
          <ul className="mt-3 space-y-2 text-sm text-muted">
            <li>Secure httpOnly access and refresh cookies carry the authenticated session.</li>
            <li>A readable CSRF cookie/local fallback protects state-changing requests.</li>
            <li>Account-shell, theme and language values are first-party functional storage.</li>
            <li>Unresolved render IDs and account-bound request fingerprints stay in this tab&apos;s session storage for retry after reload. Audio and render settings are not stored there. Clearing functional data removes these IDs; previously generated files remain available from Retained renders.</li>
            <li>The service worker keeps a versioned first-party offline shell.</li>
            <li>Clearing removes preferences, unsynced history notes for all accounts on this browser, and the offline app shell.</li>
            <li>Downloaded files remain in your encrypted offline library. <Link className="text-accent underline" href="/library">Remove individual downloads in Library</Link>. Server-side purchases and records are unchanged.</li>
          </ul>
          <div className="mt-4 flex flex-wrap gap-2">
            <button type="button" onClick={() => void clearFunctional()} className="rounded-full border border-border px-4 py-2 text-sm">
              Clear preferences, notes &amp; cache
            </button>
            <button type="button" onClick={() => void clearAndSignOut()} className="rounded-full border border-red-500/40 px-4 py-2 text-sm text-red-400">
              Sign out &amp; clear preferences, notes and cache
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
