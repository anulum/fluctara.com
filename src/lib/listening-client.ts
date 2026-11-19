// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Listening admission client
import { authenticatedFetch, streamSrc } from "./api";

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

/** One mounted account's admission state; no paid permission is persisted to localStorage. */
export class ListeningClient {
  status: ListeningStatus | null = null;
  private listeners = new Set<() => void>();

  constructor(readonly accountId: string | undefined) {}

  /** Subscribe the allowance display to successfully verified server snapshots. */
  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** Refresh policy from the authenticated server without consuming a session. */
  async refresh(): Promise<ListeningStatus> {
    if (!this.accountId) throw new Error("Sign in to check listening allowance");
    try {
      this.status = statusValue(await request("/api/v1/membership/listening"));
    } catch (error) {
      if (!(error instanceof ListeningUnavailable)) this.status = null;
      throw error;
    }
    this.listeners.forEach((listener) => listener());
    return this.status;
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

  /** Reserve a local plan; only a still-valid paid snapshot permits offline fallback. */
  async local(intent: string, planId: string, durationS: number): Promise<ListeningLease> {
    try {
      const value = await request("/api/v1/membership/listening/admissions", {
        intent_id: intent, source_key: `plan:${planId}`, duration_s: durationS,
      });
      if (typeof value.admission_id !== "string" || !value.admission_id) throw new Error("Missing listening admission");
      return this.lease(value.admission_id);
    } catch (error) {
      const policy = this.status?.policy;
      if (error instanceof ListeningUnavailable && policy?.offline_allowed
          && (policy.valid_until === null || Date.parse(policy.valid_until) > Date.now())
          && durationS > 0 && durationS <= policy.max_duration_s) {
        return { started: async () => {}, cancel: async () => {} };
      }
      if (!(error instanceof ListeningUnavailable)) this.status = null;
      throw error;
    }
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
