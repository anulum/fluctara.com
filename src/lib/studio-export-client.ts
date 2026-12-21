// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Account-bound durable audio export transport
import { authenticatedFetch } from "./api";
import { parseStudioAudioExportJob, type StudioAudioExportJob, type StudioExportSettings } from "./studio-export-contract";
import type { StudioDocument, StudioProjectRevision } from "./studio-projects";
import { studioExportSettingsJson } from "./studio-export-digest";
import { parseStudioAudiovisualCapabilities, type StudioAudiovisualCapabilities } from "./studio-export-video-contract";

const base = "/api/v1/studio/exports";

/** Caller-safe refusal with a stable status, never raw response/interpreter text. */
export class StudioAudioExportError extends Error {
  /** HTTP refusal classification for retry and account-change controls. */
  readonly status: number;
  /** Map actual HTTP status to an authored user-facing explanation. */
  constructor(status: number) {
    super(status === 401 ? "Sign in again to access your exports." : status === 403 ? "Export access is unavailable. Check the current account or request fresh download permission." : status === 404 ? "This export or saved revision is unavailable in this account." : status === 409 ? "The saved revision or export state changed. Review the original job." : status === 429 ? "Your export capacity is currently full." : status === 503 ? "Export admission or storage is currently unavailable." : "The export request could not be completed.");
    this.status = status;
  }
}

/** One owned cursor page; a null cursor denotes the observed end. */
export interface StudioAudioExportPage {
  /** Bounded actual owned jobs. */
  readonly jobs: readonly StudioAudioExportJob[];
  /** Exclusive server-generated operation cursor, or null. */
  readonly next_cursor: string | null;
}

/** Shared authenticated transport with an optional expected-account consistency guard. */
export class StudioAudioExports {
  /** Bind to the mounted account; no private job or ticket is persisted in browser storage. */
  constructor(private readonly owner?: string) {}

  /** Send one abortable request; stale responses cannot restore prior account state. */
  private async response(path: `${typeof base}${string}`, method: "GET" | "POST", signal: AbortSignal, body?: unknown, ticket?: string): Promise<Response> {
    signal.throwIfAborted();
    const headers: Record<string, string> = {};
    if (this.owner !== undefined) headers["X-Fluctara-Account-ID"] = this.owner;
    if (ticket !== undefined) headers["X-Fluctara-Export-Ticket"] = ticket;
    const response = await authenticatedFetch(path, { method, signal, headers,
      ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    signal.throwIfAborted();
    if (!response.ok) throw new StudioAudioExportError(response.status);
    return response;
  }

  /** Decode and validate a job before honoring its durable state. */
  private async job(path: `${typeof base}${string}`, method: "GET" | "POST", signal: AbortSignal, body?: unknown): Promise<StudioAudioExportJob> {
    const response = await this.response(path, method, signal, body);
    const value: unknown = await response.json();
    const result = await parseStudioAudioExportJob(value);
    signal.throwIfAborted();
    return result;
  }

  /** Submit exact saved content and explicit quality under the caller's stable retry identity. */
  async submit(revision: StudioProjectRevision<StudioDocument>, settings: StudioExportSettings, key: string, signal: AbortSignal): Promise<StudioAudioExportJob> {
    const result = await this.job(base, "POST", signal, { idempotency_key: key, project_id: revision.project_id,
      revision: revision.revision, content_sha256: revision.sha256, settings });
    const frozen = result.manifest;
    if (frozen.project_id !== revision.project_id || frozen.revision !== revision.revision || frozen.portable.sha256 !== revision.sha256 || studioExportSettingsJson(frozen.settings) !== studioExportSettingsJson(settings)) throw new Error("Export response differs from the submitted saved revision.");
    return result;
  }

  /** Read exact owned persisted status; no fake progress or replacement admission occurs. */
  async read(operation: string, signal: AbortSignal): Promise<StudioAudioExportJob> {
    const result = await this.job(`${base}/${encodeURIComponent(operation)}`, "GET", signal);
    if (result.operation_id !== operation) throw new Error("Export response identity changed.");
    return result;
  }

  /** Request cancellation and show actual acknowledgment; completed output remains completed. */
  async cancel(operation: string, signal: AbortSignal): Promise<StudioAudioExportJob> {
    const result = await this.job(`${base}/${encodeURIComponent(operation)}/cancel`, "POST", signal);
    if (result.operation_id !== operation) throw new Error("Export cancellation identity changed.");
    return result;
  }

  /**
   * Read current server scenes and operator availability without admitting work.
   * @param signal Current account-mounted action's cancellation signal.
   * @returns Validated dynamic choices and observed admission/tool availability.
   * @throws StudioAudioExportError On authentication, ownership or transport refusal.
   * @throws Error If a returned capability declaration is unsupported or cancelled.
   */
  async audiovisualCapabilities(signal: AbortSignal): Promise<StudioAudiovisualCapabilities> {
    const response = await this.response(`${base}/capabilities`, "GET", signal);
    const value: unknown = await response.json();
    const capabilities = parseStudioAudiovisualCapabilities(value);
    signal.throwIfAborted();
    return capabilities;
  }

  /** Page actual owned jobs through the same account-bound authentication transport. */
  async list(signal: AbortSignal, cursor?: string): Promise<StudioAudioExportPage> {
    const response = await this.response(`${base}${cursor === undefined ? "" : "?after=" + encodeURIComponent(cursor)}`, "GET", signal);
    const value: unknown = await response.json();
    if (!value || typeof value !== "object" || Object.keys(value).some(key => key !== "jobs" && key !== "next_cursor") || !("jobs" in value) || !Array.isArray(value.jobs) || value.jobs.length > 100 || !("next_cursor" in value) || (value.next_cursor !== null && (typeof value.next_cursor !== "string" || !/^[0-9a-f]{32}$/.test(value.next_cursor)))) throw new Error("Invalid export library response.");
    const jobs = await Promise.all(value.jobs.map(parseStudioAudioExportJob));
    signal.throwIfAborted();
    return { jobs, next_cursor: value.next_cursor };
  }

  /** Renew purpose-specific permission, fetch bounded bytes and verify the completed digest. */
  async download(job: StudioAudioExportJob, signal: AbortSignal): Promise<Blob> {
    if (job.state !== "succeeded" || job.receipt === null) throw new Error("This export has no completed file.");
    const path = `${base}/${encodeURIComponent(job.operation_id)}` as const;
    const permission = await this.response(`${path}/download-access`, "POST", signal);
    const access: unknown = await permission.json();
    if (!access || typeof access !== "object" || Object.keys(access).some(key => key !== "ticket" && key !== "expires_at") || !("ticket" in access) || typeof access.ticket !== "string" || access.ticket.length < 1 || access.ticket.length > 2048 || !("expires_at" in access) || typeof access.expires_at !== "number" || !Number.isSafeInteger(access.expires_at) || access.expires_at * 1000 <= Date.now()) throw new Error("Invalid or expired export download permission.");
    const response = await this.response(`${path}/download`, "GET", signal, undefined, access.ticket);
    if (response.headers.get("Content-Length") !== String(job.receipt.artifact.byte_length) || response.headers.get("Content-Type")?.split(";")[0] !== job.receipt.media_type) throw new Error("Export file declaration differs from its completed receipt.");
    const blob = await response.blob();
    signal.throwIfAborted();
    if (blob.size !== job.receipt.artifact.byte_length) throw new Error("Export file is incomplete.");
    const digest = await crypto.subtle.digest("SHA-256", await blob.arrayBuffer());
    signal.throwIfAborted();
    const hash = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
    if (hash !== job.receipt.artifact.artifact_sha256) throw new Error("Export file does not match its completed digest.");
    return blob;
  }
}
