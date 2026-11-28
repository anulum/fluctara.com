// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Shared account, accessibility, service-worker lifecycle and the persistent audio bar
"use client";

import { MembershipAccessProvider } from "./MembershipAccessProvider";
import { PersistentAudioShell } from "./PersistentAudioShell";
import { useEffect } from "react";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { ensureAccountTimeZone } from "@/lib/account-time-zone";
import {
  accessibilityPreferencesFromProfile,
  applyAccessibilityPreferences,
  persistAccessibilityPreferences,
  profileSettings,
  readAccessibilityPreferences,
} from "@/lib/accessibility";

export function Providers({ children }: { children: React.ReactNode }) {
  const { user, hydrated } = useAuth();

  useEffect(() => {
    applyAccessibilityPreferences(readAccessibilityPreferences());
  }, []);

  useEffect(() => {
    if (!hydrated || !user) return;
    void api
      .getPreferenceProfile()
      .then((profile) => {
        // The profile carries no tactile or haptic field: keep this device's choices.
        persistAccessibilityPreferences(
          accessibilityPreferencesFromProfile(
            profileSettings(profile),
            readAccessibilityPreferences(),
          ),
        );
      })
      .catch(() => undefined);
  }, [hydrated, user]);

  useEffect(() => {
    // At first use the account takes the browser's time zone; it can change it in settings.
    if (!hydrated || !user) return;
    void ensureAccountTimeZone(user);
  }, [hydrated, user]);

  useEffect(() => {
    if (!("serviceWorker" in navigator) || !window.isSecureContext) {
      return;
    }

    void navigator.serviceWorker
      .register("/sw.js", { scope: "/", updateViaCache: "none" })
      .catch(() => undefined);
  }, []);

  return (
    <MembershipAccessProvider>
      {children}
      <PersistentAudioShell />
    </MembershipAccessProvider>
  );
}
