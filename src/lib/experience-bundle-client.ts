// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Deliberate account-bound portable file transport
import { authenticatedFetch } from "./api";
import { MAX_EXPERIENCE_BYTES, type ExperienceProjection } from "./experience-bundle-contract";
import { parseExperienceKeys, retainExperienceKeys, type ExperienceKeys } from "./experience-bundle-identity";
import { parseExperienceReference, type ExperienceClaimClassification, type ExperienceReference, type ExperienceReferenceSelection } from "./experience-bundle-rights";
import { experienceRecord } from "./experience-bundle-wire";
import { parseStudioProjectRevision, type StudioDocument, type StudioProjectRevision } from "./studio-projects";
/** Observed operator availability and separate public pins, never an execution grant. */
export interface ExperienceCapabilities {
  /** Current separately configured public verification keys. */
  readonly trusted_keys: ExperienceKeys;
  /** New file-purpose signing/export admission. */
  readonly export_enabled: boolean;
  /** Current explicit Studio write admission. */
  readonly import_enabled: boolean;
}
/** Actual current source/purchase companion choices; no asset bodies or bearer values. */
export interface ExperienceReferencePage {
  /** Current verified original metadata choices. */
  readonly references: readonly ExperienceReference[];
  /** Opaque cursor for additional owned purchases, or null. */
  readonly next_cursor: string | null;
}
/** Stable authored transport refusal; raw server exception text is never displayed. */
export class ExperienceRequestError extends Error {
  /** Actual HTTP classification used by retry and account fencing. */
  readonly status: number;
  /** Map exact statuses without claiming a failed request saved anything. */
  constructor(status: number) {
    super(status === 401 ? "Sign in again before saving or exporting an experience." : status === 403 ? "This account cannot access the experience. Recheck the account and download permission." : status === 404 ? "The original export or reference is unavailable in this account." : status === 409 ? "The project, reference or retry identity changed. Keep the original file." : status === 410 ? "A reference expired or its source was withdrawn. Existing downloaded purchases remain separate." : status === 413 ? "The experience file exceeds its byte limit." : status === 422 ? "The file, issuer, project or reference could not be verified." : status === 503 ? "Experience signing, verification or private storage is unavailable." : status === 504 ? "Experience processing timed out. Keep the file and retry the same save." : "The experience request could not be completed. Keep the original file.");
    this.status = status;
  }
}
/** Decode actual capability wire independently of transport or browser storage. */
export function parseExperienceCapabilities(value: unknown): ExperienceCapabilities {
  const row = experienceRecord(value, ["schema_version", "trusted_keys", "export_enabled", "import_enabled", "maximum_bytes"]);
  if (row.schema_version !== "fluctara.experience-capabilities.v1" || typeof row.export_enabled !== "boolean" || typeof row.import_enabled !== "boolean" || row.maximum_bytes !== MAX_EXPERIENCE_BYTES) throw new Error("Unsupported experience capability response.");
  return { trusted_keys: parseExperienceKeys(row.trusted_keys), export_enabled: row.export_enabled, import_enabled: row.import_enabled };
}
/** Decode a bounded original companion page without treating snapshots as a new grant. */
export function parseExperienceReferencePage(value: unknown): ExperienceReferencePage {
  const row = experienceRecord(value, ["references", "next_cursor"]);
  if (!Array.isArray(row.references) || row.references.length > 39 || row.next_cursor !== null && (typeof row.next_cursor !== "string" || row.next_cursor.length > 1024)) throw new Error("Unsupported experience reference page.");
  return { references: row.references.map(parseExperienceReference), next_cursor: row.next_cursor };
}
/** Decode current exact-file download permission; the server still checks owner, purpose and expiry. */
export function parseExperienceDownloadAccess(value: unknown, now = Date.now()): string {
  const access = experienceRecord(value, ["ticket", "expires_at"]);
  if (typeof access.ticket !== "string" || !access.ticket || access.ticket.length > 2048 || typeof access.expires_at !== "number" || !Number.isSafeInteger(access.expires_at) || access.expires_at * 1000 <= now) throw new Error("Experience download permission is invalid or expired.");
  return access.ticket;
}
/** Read a real response stream within both its declared size and the whole-file ceiling.
 * Aborting also interrupts an outstanding read; every outcome cancels and releases the reader.
 */
export async function readExperienceDownload(response: Response, signal: AbortSignal): Promise<Blob> {
  signal.throwIfAborted();
  if (!response.body) throw new Error("Experience download is incomplete.");
  const reader = response.body.getReader();
  let abort!: () => void;
  const cancelled = new Promise<never>((_resolve, reject) => { abort = () => reject(signal.reason); });
  signal.addEventListener("abort", abort, { once: true });
  try {
    const rawLength = response.headers.get("Content-Length"), length = Number(rawLength);
    if (rawLength === null || !/^[1-9][0-9]*$/.test(rawLength) || !Number.isSafeInteger(length) || length > MAX_EXPERIENCE_BYTES || response.headers.get("Content-Type")?.split(";")[0] !== "application/zip") throw new Error("Experience download declaration is invalid.");
    const chunks: BlobPart[] = []; let size = 0;
    for (;;) {
      const item = await Promise.race([reader.read(), cancelled]); signal.throwIfAborted();
      if (item.done) break;
      size += item.value.byteLength;
      if (size > length) throw new Error("Experience download exceeds its declared byte bound.");
      chunks.push(new Uint8Array(item.value).buffer);
    }
    if (size !== length) throw new Error("Experience download is incomplete.");
    return new Blob(chunks, { type: "application/zip" });
  } finally {
    signal.removeEventListener("abort", abort);
    try { await reader.cancel(); } finally { reader.releaseLock(); }
  }
}
/** One mounted account's abortable file transport through existing cookie/CSRF/session handling. */
export class ExperienceBundles {
  /** Bind every private request to the current mounted account. */
  constructor(private readonly owner: string) {}
  /** Preserve original authentication, account fencing and caller-owned cancellation. */
  private async response(path: string, signal: AbortSignal, init: RequestInit = {}): Promise<Response> {
    signal.throwIfAborted();
    const response = await authenticatedFetch(path, { ...init, signal, headers: { ...(init.headers as Record<string, string> | undefined), "X-Fluctara-Account-ID": this.owner } });
    signal.throwIfAborted();
    if (!response.ok) throw new ExperienceRequestError(response.status);
    return response;
  }
  /** Read actual current public pins and availability; retain no account or file data. */
  async capabilities(signal: AbortSignal): Promise<ExperienceCapabilities> {
    const response = await this.response("/api/v1/studio/experience-bundles/capabilities", signal);
    const value: unknown = await response.json(); signal.throwIfAborted();
    const capabilities = parseExperienceCapabilities(value);
    retainExperienceKeys(capabilities.trusted_keys);
    return capabilities;
  }
  /** List bounded current companions; snapshots never replace the export/import authority check. */
  async references(signal: AbortSignal, cursor?: string): Promise<ExperienceReferencePage> {
    const response = await this.response("/api/v1/studio/experience-bundles/references" + (cursor === undefined ? "" : "?cursor=" + encodeURIComponent(cursor)), signal);
    const value: unknown = await response.json(); signal.throwIfAborted();
    return parseExperienceReferencePage(value);
  }
  /** Renew exact original download permission, then request deliberate private/teaching packaging. */
  async export(operation: string, projection: ExperienceProjection, references: readonly ExperienceReferenceSelection[], signal: AbortSignal, claimClassification?: ExperienceClaimClassification): Promise<Blob> {
    if (!/^[0-9a-f]{32}$/.test(operation)) throw new Error("Invalid original experience export identity.");
    const permission = await this.response(`/api/v1/studio/exports/${operation}/download-access`, signal, { method: "POST" });
    const value: unknown = await permission.json(); signal.throwIfAborted();
    const ticket = parseExperienceDownloadAccess(value);
    const payload = { operation_id: operation, projection, references, ...(claimClassification === undefined ? {} : { claim_classification: claimClassification }) };
    const response = await this.response("/api/v1/studio/experience-bundles/export", signal, { method: "POST", headers: { "X-Fluctara-Export-Ticket": ticket }, body: JSON.stringify(payload) });
    return readExperienceDownload(response, signal);
  }
  /** Explicitly verify the original whole file online and create/replay an independent project. */
  async import(blob: Blob, key: string, signal: AbortSignal): Promise<StudioProjectRevision<StudioDocument>> {
    if (!blob.size || blob.size > MAX_EXPERIENCE_BYTES) throw new Error("Experience file exceeds its whole-file bound.");
    const response = await this.response("/api/v1/studio/experience-bundles/import", signal, { method: "POST", headers: { "Content-Type": "application/zip", "Idempotency-Key": key }, body: blob });
    const value: unknown = await response.json(); signal.throwIfAborted();
    return parseStudioProjectRevision(value);
  }
}
