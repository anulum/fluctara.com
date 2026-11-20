// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Listening admission client
import { authenticatedFetch, streamSrc } from "./api";
import {
  forgetOfflineLease, keepOfflineLease, keptOfflineLease, parseLeaseKeys, parseSignedLease, verifyOfflineLease,
  type OfflineLeaseTerms,
} from "./offline-listening-lease";

/** Verified account policy and server-counted UTC-week allowance. */
export interface ListeningStatus {
  policy: {
    tier: string;
    max_duration_s: number;
    sessions_per_week: number | null;
    offline_allowed: boolean;
    valid_until: string | null;
  };
  usage: { used: number; limit: number | null; remaining: number | null; resets_at: string };
}

/** A single start intent, retained across retries but never reused for a new session. */
export interface ListeningLease {
  /** Durable server-issued admission identifier when admitted online. */
  admissionId?: string;
  src?: string;
  started: () => Promise<void>;
  cancel: () => Promise<void>;
}

class ListeningUnavailable extends Error {}

/** True when `error` is a lost connection rather than an answer from the server. */
export function isConnectionFailure(error: unknown): boolean {
  return error instanceof ListeningUnavailable;
}

async function request(path: string, body?: object): Promise<Record<string, unknown>> {
  let response: Response;
  try {
    response = await authenticatedFetch(path, body ? {
      method: "POST", body: JSON.stringify(body),
    } : {});
  } catch {
    throw new ListeningUnavailable("Connect to the internet to start a new Free session");
  }
  if (response.status === 503) throw new Error("Membership is temporarily unavailable");
  const value: unknown = await response.json();
  if (!response.ok) {
    const detail = value && typeof value === "object" && "detail" in value ? value.detail : null;
    throw new Error(typeof detail === "string" ? detail : "Listening admission was refused");
  }
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("Invalid listening response");
  }
  return value as Record<string, unknown>;
}

function statusValue(value: Record<string, unknown>): ListeningStatus {
  const p = value.policy;
  const u = value.usage;
  if (!p || typeof p !== "object" || !u || typeof u !== "object") throw new Error("Invalid listening policy");
  const policy = p as Record<string, unknown>;
  const usage = u as Record<string, unknown>;
  const cap = (v: unknown) => v === null || (typeof v === "number" && Number.isSafeInteger(v) && v >= 0);
  if (typeof policy.tier !== "string" || !["FREE", "PREMIUM", "PRO", "ENTERPRISE"].includes(policy.tier)
      || typeof policy.max_duration_s !== "number" || !Number.isFinite(policy.max_duration_s) || policy.max_duration_s <= 0
      || !cap(policy.sessions_per_week) || typeof policy.offline_allowed !== "boolean"
      || (policy.offline_allowed && policy.tier === "FREE")
      || !(policy.valid_until === null || (typeof policy.valid_until === "string" && Number.isFinite(Date.parse(policy.valid_until))))
      || typeof usage.used !== "number" || !Number.isSafeInteger(usage.used) || usage.used < 0
      || !cap(usage.limit) || !cap(usage.remaining)
      || typeof usage.resets_at !== "string" || !Number.isFinite(Date.parse(usage.resets_at))) {
    throw new Error("Invalid listening policy");
  }
  return value as unknown as ListeningStatus;
}

/**
 * One mounted account's admission state.
 *
 * No paid permission is persisted as a plain flag. A plan that allows offline use keeps one
 * server-signed lease, bound to this account and valid for at most 24 hours, so a local plan
 * can still start after a reload without a connection.
 */
export class ListeningClient {
  status: ListeningStatus | null = null;
  private listeners = new Set<() => void>();
  private offlineLeaseUnavailable = false;

  constructor(readonly accountId: string | undefined) {}

  /** Subscribe the allowance display to successfully verified server snapshots. */
  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** Refresh policy from the authenticated server without consuming a session, and keep the offline lease current. */
  async refresh(): Promise<ListeningStatus> {
    const accountId = this.accountId;
    if (!accountId) throw new Error("Sign in to check listening allowance");
    let status: ListeningStatus;
    try {
      status = statusValue(await request("/api/v1/membership/listening"));
    } catch (error) {
      if (!(error instanceof ListeningUnavailable)) this.status = null;
      throw error;
    }
    this.status = status;
    this.listeners.forEach((listener) => listener());
    await this.renewOfflineLease(status, accountId);
    return status;
  }

  /** Keep a signed lease while the plan allows offline use; renew it once half of it has run. */
  private async renewOfflineLease(status: ListeningStatus, accountId: string): Promise<void> {
    if (!status.policy.offline_allowed) {
      forgetOfflineLease();
      return;
    }
    if (this.offlineLeaseUnavailable) return;
    const now = Date.now();
    const kept = await keptOfflineLease(accountId, now);
    if (kept && kept.expiresAt - now > (kept.expiresAt - kept.issuedAt) / 2) return;
    try {
      const lease = parseSignedLease(await request("/api/v1/membership/listening/offline-lease", {}));
      const keys = parseLeaseKeys(await request("/api/v1/membership/listening/offline-keys"));
      if (lease && keys && await verifyOfflineLease(lease, keys, accountId, now)) {
        keepOfflineLease(lease, keys, now);
        return;
      }
    } catch {
      // Without a lease this client keeps the online-only behaviour; it does not ask again.
    }
    this.offlineLeaseUnavailable = true;
  }

  private lease(admissionId: string, src?: string): ListeningLease {
    let started = false;
    const transition = async (action: string) => {
      await request(`/api/v1/membership/listening/admissions/${encodeURIComponent(admissionId)}/${action}`, {});
      await this.refresh();
    };
    return {
      admissionId,
      src,
      started: () => {
        started = true;
        return transition("started");
      },
      cancel: () => started ? Promise.resolve() : transition("cancel"),
    };
  }

  /**
   * Terms of the offline lease this browser keeps for the account, or `null` when none verifies now.
   *
   * The same check admits a local start after a reload without a connection.
   */
  offlineLease(): Promise<OfflineLeaseTerms | null> {
    return this.accountId ? keptOfflineLease(this.accountId, Date.now()) : Promise.resolve(null);
  }

  /** Reserve a local plan; offline, only this tab's verified paid snapshot or the kept signed lease admits it. */
  async local(intent: string, planId: string, durationS: number): Promise<ListeningLease> {
    try {
      const value = await request("/api/v1/membership/listening/admissions", {
        intent_id: intent, source_key: `plan:${planId}`, duration_s: durationS,
      });
      if (typeof value.admission_id !== "string" || !value.admission_id) throw new Error("Missing listening admission");
      return this.lease(value.admission_id);
    } catch (error) {
      if (error instanceof ListeningUnavailable && await this.offlineStartAllowed(durationS)) {
        return { started: async () => {}, cancel: async () => {} };
      }
      if (!(error instanceof ListeningUnavailable)) this.status = null;
      throw error;
    }
  }

  private async offlineStartAllowed(durationS: number): Promise<boolean> {
    if (!(durationS > 0)) return false;
    const policy = this.status?.policy;
    if (policy) {
      return policy.offline_allowed && durationS <= policy.max_duration_s
        && (policy.valid_until === null || Date.parse(policy.valid_until) > Date.now());
    }
    if (!this.accountId) return false;
    const terms = await keptOfflineLease(this.accountId, Date.now());
    return terms !== null && durationS <= terms.maxDurationS;
  }

  /** Activate the exact prepared stream; a network error never fabricates a playable URL. */
  async stream(intent: string, preparedSrc: string): Promise<ListeningLease & { src: string }> {
    const token = new URL(preparedSrc, window.location.href).searchParams.get("token");
    if (!token) throw new Error("Prepared audio token is missing");
    const value = await request("/api/v1/stream/activate", { token, intent_id: intent });
    if (typeof value.admission_id !== "string" || !value.admission_id || typeof value.url !== "string") {
      throw new Error("Invalid stream admission");
    }
    const src = streamSrc(value.url);
    return { ...this.lease(value.admission_id, src), src };
  }
}
