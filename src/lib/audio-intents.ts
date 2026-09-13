// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tab-scoped audio request identity custody

const STORAGE_KEY = "fluctara_audio_intents_v1";
let epoch = 0;
type Entries = Record<string, string>;

/** Detect an explicit privacy clear while a request fingerprint is being computed. */
export function audioIntentEpoch(): number { return epoch; }

/** Reject damaged custody instead of silently issuing replacement render identities. */
function readEntries(): Entries {
  const raw = window.sessionStorage.getItem(STORAGE_KEY);
  if (raw === null) return {};
  const value: unknown = JSON.parse(raw);
  if (!value || typeof value !== "object" || Array.isArray(value)
      || Object.keys(value).length > 32
      || Object.entries(value).some(([key, intent]) => !/^[a-f0-9]{64}$/.test(key)
        || typeof intent !== "string"
        || !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(intent))) {
    throw new Error("Saved render identities are unavailable. Recover results before clearing browser data.");
  }
  return value as Entries;
}

/** Fingerprint account and canonical request without storing account IDs or render settings. */
export async function audioIntentFingerprint(owner: string, request: string): Promise<string> {
  const bytes = new TextEncoder().encode(JSON.stringify([owner, request]));
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (value) => value.toString(16).padStart(2, "0")).join("");
}

/** Persist before dispatch, reusing an unresolved identity after a page reload. */
export function retainAudioIntent(fingerprint: string, candidate: string, expectedEpoch: number): string {
  if (epoch !== expectedEpoch) throw new Error("Browser data was cleared. Start the render again.");
  const entries = readEntries();
  if (entries[fingerprint]) return entries[fingerprint];
  if (Object.keys(entries).length >= 32) throw new Error("Resolve pending renders before starting more.");
  entries[fingerprint] = candidate;
  window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(entries));
  return candidate;
}

/** Remove only the acknowledged identity; never erase a successor or another request. */
export function releaseAudioIntent(fingerprint: string, intent: string): void {
  const entries = readEntries();
  if (entries[fingerprint] !== intent) return;
  delete entries[fingerprint];
  if (Object.keys(entries).length) window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(entries));
  else window.sessionStorage.removeItem(STORAGE_KEY);
}

/** Clear tab-local retry metadata through the existing functional-data privacy control. */
export function clearAudioIntents(): string[] {
  if (typeof window === "undefined") return [];
  const present = window.sessionStorage.getItem(STORAGE_KEY) !== null;
  window.sessionStorage.removeItem(STORAGE_KEY);
  epoch += 1;
  return present ? [STORAGE_KEY] : [];
}
