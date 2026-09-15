// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Browser privacy and storage controls

import { clearHistoryQueues } from "./history-offline-queue";
import { clearAudioIntents } from "./audio-intents";
import { CONSUMER_OUTPUT_PROFILE_KEY } from "./outputCapability";

const FUNCTIONAL_KEYS = [
  "fluctara-theme",
  "fluctara_language",
  "fluctara_accessibility",
  "fluctara_onboarding_draft_v1",
  "fluctara_user",
  "fluctara_token",
  CONSUMER_OUTPUT_PROFILE_KEY,
] as const;
const ESSENTIAL_KEYS = ["fluctara_csrf"] as const;

export interface BrowserClearResult {
  storageKeys: string[];
  caches: string[];
  serviceWorkers: number;
}

export function globalPrivacyControlEnabled(): boolean {
  if (typeof navigator === "undefined") return false;
  return (navigator as Navigator & { globalPrivacyControl?: boolean }).globalPrivacyControl === true;
}

async function clearCaches(): Promise<string[]> {
  if (typeof caches === "undefined") return [];
  const names = (await caches.keys()).filter((name) => name.startsWith("fluctara-"));
  await Promise.all(names.map((name) => caches.delete(name)));
  return names;
}

async function unregisterServiceWorkers(): Promise<number> {
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return 0;
  const registrations = await navigator.serviceWorker.getRegistrations();
  const firstParty = registrations.filter((registration) => {
    try {
      return new URL(registration.scope).origin === window.location.origin;
    } catch {
      return false;
    }
  });
  await Promise.all(firstParty.map((registration) => registration.unregister()));
  return firstParty.length;
}

function clearKeys(keys: readonly string[]): string[] {
  if (typeof window === "undefined") return [];
  const removed: string[] = [];
  for (const key of keys) {
    if (window.localStorage.getItem(key) !== null) removed.push(key);
    window.localStorage.removeItem(key);
  }
  return removed;
}

function clearReadableCsrfCookie(): void {
  if (typeof document === "undefined") return;
  document.cookie = "fl_csrf=; Max-Age=0; Path=/; SameSite=Lax";
}

export async function clearFunctionalBrowserData(): Promise<BrowserClearResult> {
  const historyKeys = await clearHistoryQueues();
  const [cacheNames, serviceWorkers] = await Promise.all([
    clearCaches(),
    unregisterServiceWorkers(),
  ]);
  return {
    storageKeys: [...clearKeys(FUNCTIONAL_KEYS), ...historyKeys, ...clearAudioIntents()],
    caches: cacheNames,
    serviceWorkers,
  };
}

export async function clearAllBrowserData(): Promise<BrowserClearResult> {
  const result = await clearFunctionalBrowserData();
  result.storageKeys.push(...clearKeys(ESSENTIAL_KEYS));
  clearReadableCsrfCookie();
  return result;
}
