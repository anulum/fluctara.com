// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Account-fenced Dual Presentation Lens store with ordered durable writes
"use client";

import { useSyncExternalStore } from "react";
import type { PreferenceProfile } from "./api";

/** Browser localStorage key for the cached presentation lens; wiped on sign-out. */
export const PRESENTATION_LENS_KEY = "fluctara_presentation_lens";

/** Supported presentation lenses sharing identical DSP, safety, and privacy guarantees. */
export const PRESENTATION_LENSES = ["contemplative", "instrumentation"] as const;

/** Active presentation lens identifier. */
export type PresentationLens = (typeof PRESENTATION_LENSES)[number];

/** Account-sync state for ordered durable lens writes. */
export type PresentationLensSyncState = "idle" | "saving" | "pending";

/** Fence passed by profile hydration callers to prevent stale callbacks overwriting newer choices. */
export interface PresentationLensHydrationFence {
  /** Account that owned the profile request. */
  accountId: string;
  /** Local preference generation captured before requesting the profile. */
  expectedGeneration: number;
}

/** Default lens used before an account preference is hydrated or after sign-out. */
export const DEFAULT_PRESENTATION_LENS: PresentationLens = "contemplative";

let currentLens: PresentationLens = DEFAULT_PRESENTATION_LENS;
let hydratedFromStorage = false;
let lensGeneration = 0;
let activeAccountId: string | null = null;
let syncState: PresentationLensSyncState = "idle";
let writeInFlight = false;
let queuedWrite: {
  accountId: string;
  lens: PresentationLens;
  persist: (lens: PresentationLens) => Promise<unknown>;
} | null = null;

const listeners = new Set<() => void>();

function notify(): void {
  listeners.forEach((listener) => listener());
}

/** Validate an unknown value as a PresentationLens, or return null when unrecognised. */
export function normalisePresentationLens(value: unknown): PresentationLens | null {
  if (value === "contemplative" || value === "instrumentation") return value;
  return null;
}

function hydrateOnce(): void {
  if (hydratedFromStorage || typeof window === "undefined") return;
  hydratedFromStorage = true;
  try {
    const stored = normalisePresentationLens(window.localStorage.getItem(PRESENTATION_LENS_KEY));
    if (stored) currentLens = stored;
  } catch {
    /* ignore restricted storage */
  }
}

/** Read the currently active presentation lens. */
export function getPresentationLens(): PresentationLens {
  hydrateOnce();
  return currentLens;
}

/** Read the monotonic lens selection/account generation used to fence stale hydration callbacks. */
export function getPresentationLensGeneration(): number {
  return lensGeneration;
}

/** Read the current durable-write sync state for UI feedback. */
export function getPresentationLensSyncState(): PresentationLensSyncState {
  return syncState;
}

/** Deterministic SSR snapshot before client hydration. */
export function getServerPresentationLens(): PresentationLens {
  return DEFAULT_PRESENTATION_LENS;
}

function getServerSyncState(): PresentationLensSyncState {
  return "idle";
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function writeCache(lens: PresentationLens): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(PRESENTATION_LENS_KEY, lens);
  } catch {
    /* ignore restricted storage */
  }
}

function removeCache(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(PRESENTATION_LENS_KEY);
  } catch {
    /* ignore restricted storage */
  }
}

/** Update the active lens in memory and local cache without disturbing audio playback. */
export function setPresentationLens(lens: PresentationLens): void {
  hydratedFromStorage = true;
  lensGeneration += 1;
  currentLens = lens;
  writeCache(lens);
  notify();
}

/** Bind the lens store to the active account; clears local cache on account change or sign-out. */
export function syncPresentationLensAccount(accountId: string | null): void {
  if (accountId === activeAccountId) return;
  const previous = activeAccountId;
  activeAccountId = accountId;
  queuedWrite = null;
  if (accountId === null || (previous !== null && previous !== accountId)) {
    lensGeneration += 1;
    hydratedFromStorage = false;
    currentLens = DEFAULT_PRESENTATION_LENS;
    syncState = "idle";
    removeCache();
    notify();
  }
}

/** Hydrate the local presentation lens from a server profile, fenced by account and generation. */
export function hydratePresentationLensFromProfile(
  profile: Pick<PreferenceProfile, "presentation_lens">,
  fence?: PresentationLensHydrationFence,
): PresentationLens | null {
  if (fence) {
    if (fence.accountId !== activeAccountId || fence.expectedGeneration !== lensGeneration) {
      return null;
    }
  }
  const valid = normalisePresentationLens(profile.presentation_lens);
  if (!valid) return null;
  hydratedFromStorage = true;
  currentLens = valid;
  writeCache(valid);
  notify();
  return valid;
}

async function flushQueuedWrites(): Promise<void> {
  if (writeInFlight) return;
  writeInFlight = true;
  try {
    while (queuedWrite !== null) {
      const next = queuedWrite;
      queuedWrite = null;
      if (next.accountId !== activeAccountId) {
        syncState = "idle";
        notify();
        break;
      }
      const writeGen = lensGeneration;
      syncState = "saving";
      notify();
      try {
        await next.persist(next.lens);
        if (next.accountId !== activeAccountId) {
          syncState = "idle";
          notify();
          break;
        }
        if (queuedWrite === null && writeGen === lensGeneration) {
          syncState = "idle";
          notify();
        }
      } catch {
        if (next.accountId !== activeAccountId) {
          syncState = "idle";
          notify();
          break;
        }
        if (queuedWrite === null) {
          syncState = "pending";
          notify();
        }
      }
    }
  } finally {
    writeInFlight = false;
    if (queuedWrite !== null) {
      void flushQueuedWrites();
    }
  }
}

/** Update the active lens immediately and persist it through an ordered per-account write queue. */
export function selectPresentationLensForAccount(
  accountId: string | null,
  lens: PresentationLens,
  persist?: (next: PresentationLens) => Promise<unknown>,
): void {
  setPresentationLens(lens);
  if (!accountId || !persist) {
    syncState = "idle";
    notify();
    return;
  }
  activeAccountId = accountId;
  queuedWrite = { accountId, lens, persist };
  syncState = "saving";
  notify();
  void flushQueuedWrites();
}

/** Wipe the local browser cache on sign-out while leaving the server preference intact. */
export function clearLocalPresentationLens(): void {
  activeAccountId = null;
  queuedWrite = null;
  lensGeneration += 1;
  hydratedFromStorage = false;
  currentLens = DEFAULT_PRESENTATION_LENS;
  syncState = "idle";
  removeCache();
  notify();
}

/** React hook subscribing to the live presentation lens across workspaces. */
export function usePresentationLens(): PresentationLens {
  return useSyncExternalStore(subscribe, getPresentationLens, getServerPresentationLens);
}

/** React hook subscribing to the ordered account-sync status of lens writes. */
export function usePresentationLensSyncState(): PresentationLensSyncState {
  return useSyncExternalStore(subscribe, getPresentationLensSyncState, getServerSyncState);
}
