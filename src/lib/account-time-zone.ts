// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — The account's IANA time zone
import { api, type User } from "./api";
import { currentCachedUserId, updateCachedPreferences } from "./auth";
import { sameSessionLineage, sessionEpoch } from "./session-transition";

/** Key of the IANA time-zone name in the account preferences. */
export const TIME_ZONE_PREFERENCE = "time_zone";

/** The browser's IANA time zone, or UTC when the browser names none. */
export function browserTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  } catch {
    return "UTC";
  }
}

/** The zone the account stored, or null before it has one. */
export function accountTimeZone(user: User | null): string | null {
  const zone = user?.preferences?.[TIME_ZONE_PREFERENCE];
  return typeof zone === "string" && zone ? zone : null;
}

/** The zones to offer, always including `current`. */
export function timeZoneChoices(current: string): string[] {
  const zones =
    typeof Intl.supportedValuesOf === "function" ? Intl.supportedValuesOf("timeZone") : [];
  return zones.includes(current) ? zones : [current, ...zones];
}

const attempted = new Set<string>();
let explicitWriteSeq = 0;
let explicitSaveChain: Promise<unknown> = Promise.resolve();

/**
 * Reserve a monotonic token before an explicit time-zone save so any older
 * in-flight automatic default response cannot overwrite the newer choice.
 */
export function beginExplicitTimeZoneWrite(): number {
  explicitWriteSeq += 1;
  return explicitWriteSeq;
}

/** Return whether `token` is still the most recent explicit time-zone write. */
export function isCurrentTimeZoneWrite(token: number): boolean {
  return token === explicitWriteSeq;
}

function isStaleSessionError(error: unknown): boolean {
  return error instanceof Error && error.name === "StaleSessionError";
}

function activeOwnerMatches(expectedUserId: string | null): boolean {
  if (!expectedUserId) return true;
  return currentCachedUserId() === expectedUserId;
}

/** Result of a session-bound explicit time-zone save. */
export interface ExplicitTimeZoneSaveResult {
  /** Session token associated with the completed save. */
  token: number;
  /** Merged preferences returned for the active account. */
  preferences: Record<string, unknown> | null;
  /** Whether a session or ownership change invalidated the result. */
  discarded: boolean;
}

/**
 * Dispatch an explicit time-zone save strictly in FIFO order, bound to the
 * originating account and session lineage captured when the user acted.
 * Queued writes whose session lineage or signed-in account changed before
 * dispatch are discarded without touching the network.
 */
export function enqueueExplicitTimeZoneSave(
  zone: string,
  expectedUserId?: string | null,
  reservedToken?: number,
): Promise<ExplicitTimeZoneSaveResult> {
  const token = reservedToken ?? beginExplicitTimeZoneWrite();
  const capturedEpoch = sessionEpoch();
  const capturedUserId = expectedUserId === undefined ? currentCachedUserId() : expectedUserId;
  const isOriginActive = (): boolean =>
    sameSessionLineage(capturedEpoch) && activeOwnerMatches(capturedUserId);

  const run = async (): Promise<ExplicitTimeZoneSaveResult> => {
    if (!isOriginActive()) {
      return { token, preferences: null, discarded: true };
    }
    try {
      const saved = await api.updateAccountPreferences(
        { [TIME_ZONE_PREFERENCE]: zone },
        {
          expectedSessionEpoch: capturedEpoch,
          expectedUserId: capturedUserId,
          isOwnerActive: isOriginActive,
        },
      );
      if (!isOriginActive()) {
        return { token, preferences: null, discarded: true };
      }
      return { token, preferences: saved.preferences, discarded: false };
    } catch (error) {
      if (isStaleSessionError(error)) {
        return { token, preferences: null, discarded: true };
      }
      throw error;
    }
  };
  const next = explicitSaveChain.then(run, run);
  explicitSaveChain = next.then(
    () => undefined,
    () => undefined,
  );
  return next;
}

/**
 * At first use, store the browser's zone as the account's, once per account and page load,
 * and mirror the saved preferences into the cached account unless an explicit save started
 * or the account session changed meanwhile. Returns the zone stored, or null when nothing
 * was stored or superseded.
 */
export async function ensureAccountTimeZone(user: User | null): Promise<string | null> {
  if (!user || accountTimeZone(user) || attempted.has(user.id)) return null;
  attempted.add(user.id);
  const startSeq = explicitWriteSeq;
  const capturedEpoch = sessionEpoch();
  const isOriginActive = (): boolean =>
    sameSessionLineage(capturedEpoch) && activeOwnerMatches(user.id);
  if (!isOriginActive()) return null;
  const zone = browserTimeZone();
  try {
    const saved = await api.updateAccountPreferences(
      { [TIME_ZONE_PREFERENCE]: zone },
      {
        setIfMissing: true,
        expectedSessionEpoch: capturedEpoch,
        expectedUserId: user.id,
        isOwnerActive: isOriginActive,
      },
    );
    if (explicitWriteSeq !== startSeq || !isOriginActive()) return null;
    updateCachedPreferences(user.id, saved.preferences);
    return accountTimeZone({ ...user, preferences: saved.preferences });
  } catch {
    return null;
  }
}

/** Forget which accounts were attempted and reset write sequencing for tests. */
export function resetAccountTimeZoneAttempts(): void {
  attempted.clear();
  explicitWriteSeq = 0;
  explicitSaveChain = Promise.resolve();
}
