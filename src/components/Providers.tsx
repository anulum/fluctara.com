// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Shared account, accessibility, text direction, service-worker lifecycle and the persistent audio bar
"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import { MembershipAccessProvider } from "./MembershipAccessProvider";
import { PersistentAudioShell } from "./PersistentAudioShell";
import {
  isVaultCleanupPending,
  retryOfflineVaultCleanup,
  subscribeVaultCleanup,
} from "@/lib/offline-vault";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { ensureAccountTimeZone } from "@/lib/account-time-zone";
import {
  accessibilityPreferencesFromProfile,
  accessibilityPreferencesRevision,
  applyAccessibilityPreferences,
  persistAccessibilityPreferences,
  profileSettings,
  readAccessibilityPreferences,
} from "@/lib/accessibility";
import {
  getPresentationLensGeneration,
  hydratePresentationLensFromProfile,
  syncPresentationLensAccount,
} from "@/lib/presentation-lens";
import {
  interfaceLanguageRevision,
  normalizedLanguage,
  setInterfaceLanguage,
  textDirectionForLanguage,
  useInterfaceLanguage,
} from "@/lib/language-store";
import { isTranslatedPage } from "@/lib/translated-pages";

const ANONYMOUS_VERIFIER_PREFIX = "/verify/card";

/** Account-scoped providers: profile, language, presentation lens, and time-zone hydration plus persistent audio. */
function AccountProviders({ children, pathname }: { children: React.ReactNode; pathname: string | null }) {
  const { user, hydrated } = useAuth();
  const accountId = user?.id ?? null;

  useEffect(() => {
    if (!hydrated) return;
    syncPresentationLensAccount(accountId);
    if (!accountId) return;

    let cancelled = false;
    const expectedGeneration = getPresentationLensGeneration();
    const startAccessibilityRevision = accessibilityPreferencesRevision();
    const startLanguageRevision = interfaceLanguageRevision();
    void api
      .getPreferenceProfile()
      .then((profile) => {
        if (cancelled) return;
        const settings = profileSettings(profile);
        // The profile carries no tactile or haptic field: keep this device's choices,
        // and discard late responses if the user saved newer accessibility or language choices locally.
        if (accessibilityPreferencesRevision() === startAccessibilityRevision) {
          persistAccessibilityPreferences(
            accessibilityPreferencesFromProfile(
              settings,
              readAccessibilityPreferences(),
            ),
          );
        }
        if (
          interfaceLanguageRevision() === startLanguageRevision &&
          typeof settings.language === "string" &&
          settings.language.trim() !== ""
        ) {
          setInterfaceLanguage(normalizedLanguage(settings.language));
        }
        hydratePresentationLensFromProfile(settings, {
          accountId,
          expectedGeneration,
        });
      })
      .catch(() => undefined);

    return () => {
      cancelled = true;
    };
  }, [hydrated, accountId]);

  useEffect(() => {
    // The sleep journal uses its own clock preferences. Keep its first view read-only
    // and initialize the account's zone when the user visits another route.
    if (!hydrated || !user || !pathname || pathname === "/sleep" || pathname === "/sleep/") return;
    void ensureAccountTimeZone(user);
  }, [hydrated, pathname, user]);

  useEffect(() => {
    if (!("serviceWorker" in navigator) || !window.isSecureContext) {
      return;
    }

    void navigator.serviceWorker
      .register("/sw.js", { scope: "/", updateViaCache: "none" })
      .catch(() => undefined);
  }, []);

  const vaultCleanupPending = useSyncExternalStore(
    subscribeVaultCleanup,
    isVaultCleanupPending,
    () => false,
  );
  const [retryingVault, setRetryingVault] = useState(false);

  return (
    <MembershipAccessProvider>
      {vaultCleanupPending && (
        <div
          role="alert"
          lang="en"
          className="vault-cleanup-alert flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-500/40 bg-amber-950 px-4 py-2 text-xs text-amber-100"
        >
          <span>
            Local browser offline vault could not be cleared yet. Close other tabs and retry.
          </span>
          <button
            type="button"
            disabled={retryingVault}
            onClick={() => {
              setRetryingVault(true);
              void retryOfflineVaultCleanup().finally(() => setRetryingVault(false));
            }}
            className="min-h-11 rounded-full border border-amber-300/50 px-3 py-1 font-medium text-amber-100 disabled:opacity-60"
          >
            {retryingVault ? "Retrying…" : "Retry cleanup"}
          </button>
        </div>
      )}
      {children}
      <PersistentAudioShell />
    </MembershipAccessProvider>
  );
}

/** Root client provider boundary; skips account/cookie probes on anonymous verifier routes. */
export function Providers({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const language = useInterfaceLanguage();

  useEffect(() => {
    applyAccessibilityPreferences(readAccessibilityPreferences());
  }, []);

  useEffect(() => {
    document.documentElement.lang = language;
    document.documentElement.dir = textDirectionForLanguage(language);
  }, [language]);

  // The document has the language of the reader. A page that exists in English only says so, and a screen reader
  // then reads it with English sounds.
  const page = <div className="contents" lang={isTranslatedPage(pathname) ? undefined : "en"}>{children}</div>;
  if (pathname?.startsWith(ANONYMOUS_VERIFIER_PREFIX)) return page;

  return <AccountProviders pathname={pathname}>{page}</AccountProviders>;
}
