// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Browser privacy and storage controls

import {
  clearHistoryQueues,
  HISTORY_CLEAR_EPOCH_KEY,
  HISTORY_DEVICE_PREFIX,
  HISTORY_QUEUE_PREFIX,
} from "./history-offline-queue";
import { clearAudioIntents } from "./audio-intents";
import { CONSUMER_OUTPUT_PROFILE_KEY } from "./outputCapability";
import { clearAllAmbientPreferences } from "./ambient/preferences";
import { clearAllOnboardingDrafts } from "./onboarding";
import { OFFLINE_LEASE_STORAGE_KEY } from "./offline-listening-lease";
import { PRESENTATION_LENS_KEY } from "./presentation-lens";
import { clearOfflineVault, VAULT_CLEANUP_PENDING_KEY } from "./offline-vault";
import { SESSION_EPOCH_KEY } from "./session-transition";

const FUNCTIONAL_KEYS = [
  "fluctara-theme",
  "fluctara_language",
  "fluctara_accessibility",
  PRESENTATION_LENS_KEY,
  "fluctara_onboarding_draft_v1",
  "fluctara_user",
  "fluctara_token",
  CONSUMER_OUTPUT_PROFILE_KEY,
] as const;
const ESSENTIAL_KEYS = ["fluctara_csrf"] as const;

/** Browser stores the privacy controls clear, named as the person reading a notice knows them. */
export const BROWSER_STORES = [
  "unsynced notes",
  "preferences",
  "render IDs",
  "offline cache",
  "offline vault",
  "offline listening lease",
  "service workers",
  "sign-in security value",
] as const;

/** One browser store the privacy controls clear. */
export type BrowserStore = (typeof BROWSER_STORES)[number];

/** What a clearing run removed, and which stores it could not clear. */
export interface BrowserClearResult {
  /** Local and session storage keys that held a value and were removed. */
  storageKeys: string[];
  /** Fluctara Cache Storage entries deleted. */
  caches: string[];
  /** Same-origin service workers unregistered. */
  serviceWorkers: number;
  /** Stores whose clearing failed, in `BROWSER_STORES` order; empty when every store was cleared. */
  failed: BrowserStore[];
}

/** Report whether the browser sends an explicit Global Privacy Control signal. */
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

const PRESERVED_DOT_KEYS = new Set<string>([
  SESSION_EPOCH_KEY,
  HISTORY_CLEAR_EPOCH_KEY,
  VAULT_CLEANUP_PENDING_KEY,
]);

function clearKeys(keys: readonly string[]): string[] {
  if (typeof window === "undefined") return [];
  const removed: string[] = [];
  for (const key of keys) {
    if (window.localStorage.getItem(key) !== null) removed.push(key);
    window.localStorage.removeItem(key);
  }
  return removed;
}

function clearDotPrefixedKeys(): string[] {
  if (typeof window === "undefined") return [];
  const keys: string[] = [];
  for (let i = 0; i < window.localStorage.length; i += 1) {
    const key = window.localStorage.key(i);
    if (
      key &&
      key.startsWith("fluctara.") &&
      !PRESERVED_DOT_KEYS.has(key) &&
      !key.startsWith(HISTORY_QUEUE_PREFIX) &&
      !key.startsWith(HISTORY_DEVICE_PREFIX) &&
      key !== "fluctara.session-history.offline.v1" &&
      key !== "fluctara.session-history.device.v1"
    ) {
      keys.push(key);
    }
  }
  for (const key of keys) window.localStorage.removeItem(key);
  return keys;
}

function clearReadableCsrfCookie(): void {
  if (typeof document === "undefined") return;
  document.cookie = "fl_csrf=; Max-Age=0; Path=/; SameSite=Lax";
}

/** Run each store's clearing on its own, so one failing store never leaves the others in place. */
async function clearStores(
  steps: ReadonlyArray<readonly [BrowserStore, () => unknown]>,
): Promise<{ values: Map<BrowserStore, unknown>; failed: BrowserStore[] }> {
  const settled = await Promise.allSettled(steps.map(async ([, step]) => step()));
  const values = new Map<BrowserStore, unknown>();
  const failed = new Set<BrowserStore>();
  settled.forEach((outcome, index) => {
    const store = steps[index][0];
    if (outcome.status === "fulfilled") values.set(store, outcome.value);
    else failed.add(store);
  });
  return { values, failed: BROWSER_STORES.filter((store) => failed.has(store)) };
}

/**
 * Clear preferences, unsynced notes, render IDs, the offline cache, the offline listening lease
 * and service workers; keep the sign-in security value.
 */
export async function clearFunctionalBrowserData(): Promise<BrowserClearResult> {
  const { values, failed } = await clearStores([
    ["unsynced notes", clearHistoryQueues],
    ["offline cache", clearCaches],
    ["offline vault", clearOfflineVault],
    ["offline listening lease", () => clearKeys([OFFLINE_LEASE_STORAGE_KEY])],
    ["service workers", unregisterServiceWorkers],
    [
      "preferences",
      () => [
        ...clearKeys(FUNCTIONAL_KEYS),
        ...clearAllOnboardingDrafts(),
        ...clearAllAmbientPreferences(),
        ...clearDotPrefixedKeys(),
      ],
    ],
    ["render IDs", clearAudioIntents],
  ]);
  const keys = (store: BrowserStore) => (values.get(store) as string[] | undefined) ?? [];
  return {
    storageKeys: [
      ...keys("preferences"), ...keys("unsynced notes"), ...keys("render IDs"), ...keys("offline listening lease"),
    ],
    caches: keys("offline cache"),
    serviceWorkers: (values.get("service workers") as number | undefined) ?? 0,
    failed,
  };
}

/** Clear everything `clearFunctionalBrowserData` clears and the readable sign-in security value. */
export async function clearAllBrowserData(): Promise<BrowserClearResult> {
  const result = await clearFunctionalBrowserData();
  const essential = await clearStores([
    ["sign-in security value", () => { const removed = clearKeys(ESSENTIAL_KEYS); clearReadableCsrfCookie(); return removed; }],
  ]);
  result.storageKeys.push(...((essential.values.get("sign-in security value") as string[] | undefined) ?? []));
  result.failed = BROWSER_STORES.filter((store) => result.failed.includes(store) || essential.failed.includes(store));
  return result;
}

/** Name the stores a clearing run could not clear and how to remove them by hand. */
export function unclearedStoresNotice(stores: readonly BrowserStore[]): string {
  return `This browser still holds Fluctara data that could not be cleared: ${stores.join(", ")}. Remove this site's data in your browser settings.`;
}

const CLEANUP_NOTICE_KEY = "fluctara_cleanup_notice_v1";
const CLEANUP_NOTICE_EVENT = "fluctara:cleanup-notice";

/** Keep, for the sign-in page of this tab, the stores a sign-out could not clear. */
export function rememberIncompleteCleanup(failed: readonly BrowserStore[]): void {
  if (failed.length === 0) return;
  try {
    window.sessionStorage.setItem(CLEANUP_NOTICE_KEY, JSON.stringify(failed));
  } catch {
    return;
  }
  window.dispatchEvent(new Event(CLEANUP_NOTICE_EVENT));
}

/** Return the notice for stores a sign-out in this tab could not clear, or `null` when there is none. */
export function incompleteCleanupNotice(): string | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(window.sessionStorage.getItem(CLEANUP_NOTICE_KEY) ?? "null");
  } catch {
    return null;
  }
  const stored: unknown[] = Array.isArray(parsed) ? parsed : [];
  const stores = BROWSER_STORES.filter((store) => stored.includes(store));
  if (stores.length === 0) return null;
  return `You are signed out. ${unclearedStoresNotice(stores)}`;
}

/** Forget the incomplete-cleanup notice of this tab. */
export function dismissIncompleteCleanupNotice(): void {
  try {
    window.sessionStorage.removeItem(CLEANUP_NOTICE_KEY);
  } catch {
    return;
  }
  window.dispatchEvent(new Event(CLEANUP_NOTICE_EVENT));
}

/** Call `listener` whenever this tab's incomplete-cleanup notice is kept or dismissed. */
export function subscribeIncompleteCleanupNotice(listener: () => void): () => void {
  window.addEventListener(CLEANUP_NOTICE_EVENT, listener);
  return () => window.removeEventListener(CLEANUP_NOTICE_EVENT, listener);
}
