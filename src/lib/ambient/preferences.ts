// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Account-scoped opt-in ambient preference persistence

import { MIN_BED_GAIN_DB, type AmbientSource } from "./contracts";

/** Schema identifier for opt-in device-remembered ambient selections. */
export const AMBIENT_PREFERENCE_SCHEMA = "fluctara.ambient-preference.v1" as const;
/** Storage key prefix binding remembered ambient selections to one account. */
export const AMBIENT_PREFERENCE_KEY_PREFIX = "fluctara_ambient_pref_v1:" as const;
/** Default comfort-attenuated ambient bed gain in decibels (`-24 dB`). */
export const DEFAULT_AMBIENT_GAIN_DB = -24;

/** Stored opt-in ambient selection; never stores clamped gain or auto-play flags. */
export interface StoredAmbientPreferenceV1 {
  /** Versioned preference schema tag. */
  schemaVersion: typeof AMBIENT_PREFERENCE_SCHEMA;
  /** Remembered procedural source identifier, or `null` when explicitly Off. */
  sourceId: string | null;
  /** Exact remembered source release version, or `null` when explicitly Off. */
  sourceVersion: string | null;
  /** Listener-requested attenuation in decibels (`[-60, 0]`). */
  requestedGainDb: number;
}

/** Validated preference read outcome, explaining why a stale entry was cleared. */
export interface AmbientPreferenceReadResult {
  /** True when a valid opt-in preference record is active for this account. */
  remembered: boolean;
  /** Resolved active `AmbientSource`, or `null` when Off / unremembered. */
  source: AmbientSource | null;
  /** Listener-requested attenuation in decibels (`[-60, 0]`). */
  requestedGainDb: number;
  /** Reason a stored record was rejected and removed, or `null`. */
  rejectedReason: "stale" | "invalid" | null;
}

/** Return the exact `localStorage` key for an authenticated account identifier. */
export function ambientPreferenceKey(accountId: string): string {
  if (typeof accountId !== "string" || accountId.trim().length === 0) {
    throw new Error("Account identifier is required for ambient preferences");
  }
  return `${AMBIENT_PREFERENCE_KEY_PREFIX}${accountId}`;
}

/**
 * Read and validate an account's remembered ambient preference against active sources.
 *
 * Unknown schema versions, malformed payloads, out-of-range gains, and withdrawn or
 * unknown source versions are removed immediately and never auto-start playback.
 */
export function readAmbientPreference(
  accountId: string | undefined,
  activeSources: readonly AmbientSource[],
): AmbientPreferenceReadResult {
  if (!accountId || typeof window === "undefined") {
    return {
      remembered: false,
      source: null,
      requestedGainDb: DEFAULT_AMBIENT_GAIN_DB,
      rejectedReason: null,
    };
  }
  const key = ambientPreferenceKey(accountId);
  let raw: string | null = null;
  try {
    raw = window.localStorage.getItem(key);
  } catch {
    return {
      remembered: false,
      source: null,
      requestedGainDb: DEFAULT_AMBIENT_GAIN_DB,
      rejectedReason: null,
    };
  }
  if (raw === null) {
    return {
      remembered: false,
      source: null,
      requestedGainDb: DEFAULT_AMBIENT_GAIN_DB,
      rejectedReason: null,
    };
  }

  const drop = (reason: "stale" | "invalid"): AmbientPreferenceReadResult => {
    try {
      window.localStorage.removeItem(key);
    } catch {
      // Ignore storage removal errors on locked-down contexts.
    }
    return {
      remembered: false,
      source: null,
      requestedGainDb: DEFAULT_AMBIENT_GAIN_DB,
      rejectedReason: reason,
    };
  };

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return drop("invalid");
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    return drop("invalid");
  }
  const record = parsed as Record<string, unknown>;
  if (
    Object.keys(record).length !== 4 ||
    record.schemaVersion !== AMBIENT_PREFERENCE_SCHEMA ||
    typeof record.requestedGainDb !== "number" ||
    !Number.isFinite(record.requestedGainDb) ||
    record.requestedGainDb > 0 ||
    record.requestedGainDb < MIN_BED_GAIN_DB
  ) {
    return drop("invalid");
  }
  if (record.sourceId === null && record.sourceVersion === null) {
    return {
      remembered: true,
      source: null,
      requestedGainDb: record.requestedGainDb,
      rejectedReason: null,
    };
  }
  if (typeof record.sourceId !== "string" || typeof record.sourceVersion !== "string") {
    return drop("invalid");
  }
  const matched = activeSources.find(
    (entry) =>
      entry.source_id === record.sourceId && entry.source_version === record.sourceVersion,
  );
  if (!matched) {
    return drop("stale");
  }
  return {
    remembered: true,
    source: { ...matched },
    requestedGainDb: record.requestedGainDb,
    rejectedReason: null,
  };
}

/**
 * Persist an account's requested ambient selection when opt-in is enabled.
 *
 * Callers pass `requestedGainDb` rather than a carrier-clamped `admittedGainDb` so a
 * temporary carrier ceiling never overwrites the listener's chosen comfort level.
 */
export function writeAmbientPreference(
  accountId: string,
  source: AmbientSource | null,
  requestedGainDb: number,
): void {
  if (
    !Number.isFinite(requestedGainDb) ||
    requestedGainDb > 0 ||
    requestedGainDb < MIN_BED_GAIN_DB
  ) {
    throw new Error("Ambient preference gain must lie in [-60, 0] dB");
  }
  if (typeof window === "undefined") return;
  const payload: StoredAmbientPreferenceV1 = {
    schemaVersion: AMBIENT_PREFERENCE_SCHEMA,
    sourceId: source ? source.source_id : null,
    sourceVersion: source ? source.source_version : null,
    requestedGainDb,
  };
  window.localStorage.setItem(ambientPreferenceKey(accountId), JSON.stringify(payload));
}

/** Remove one account's remembered ambient selection immediately. */
export function removeAmbientPreference(accountId: string | undefined): void {
  if (!accountId || typeof window === "undefined") return;
  window.localStorage.removeItem(ambientPreferenceKey(accountId));
}

/** Remove all account-scoped ambient preferences during sign-out or privacy clearing. */
export function clearAllAmbientPreferences(): string[] {
  if (typeof window === "undefined") return [];
  const removed: string[] = [];
  for (let index = window.localStorage.length - 1; index >= 0; index -= 1) {
    const key = window.localStorage.key(index);
    if (key && key.startsWith(AMBIENT_PREFERENCE_KEY_PREFIX)) {
      removed.push(key);
      window.localStorage.removeItem(key);
    }
  }
  return removed;
}
