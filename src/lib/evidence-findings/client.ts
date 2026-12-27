// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Real authenticated finding operations
import { boundedAbortSignal } from "../abort-signals";
import { API_REQUEST_TIMEOUT_MS } from "../api-request-deadline";
import { authenticatedFetch } from "../api";
import { refusalText } from "../failure-text";
import { sessionEpoch } from "../session-transition";
import type { Correction, Create, Finding, LifecycleChange } from "./contracts";
import { requireAddressableCreateId } from "./contracts";
import { parseAggregate, parseExport, parseFinding, parseFindings, parseGraph, parseGraphs, parseHistory, parseImpact, parseIntegrity } from "./parse";

/** Keep successful cookie rotations in one lineage; every login/logout starts a new lifetime. */
export function findingSessionGeneration(): string {
  const epoch = sessionEpoch();
  try {
    const row: unknown = JSON.parse(epoch);
    if (typeof row === "object" && row !== null && "session" in row && "kind" in row
      && typeof row.session === "string" && row.session.length > 0 && (row.kind === "session" || row.kind === "refresh")) return "lineage:" + row.session;
  } catch { /* The initial marker or a malformed generation cannot borrow another lineage. */ }
  return epoch;
}

/** One cookie-account generation and abortable operation lifetime.
 * No response field identifies the owner: canonical authentication, keyed UI lifetime
 * and session generation bind these owner-scoped operations. MACs are server receipts.
 */
export class FindingsClient {
  /** Bind the observed generation; aborting the caller refuses every late response.
   * @param account Cookie-confirmed account identity; each operation rechecks the actual /me response.
   * @param epoch Account lineage observed when the authenticated workspace mounted.
   * @param lifetime Caller operation lifetime, including unmount and explicit cancellation.
   */
  constructor(private readonly account: string, private readonly epoch: string, private readonly lifetime: AbortSignal) {}

  private signal(): AbortSignal {
    this.lifetime.throwIfAborted();
    if (findingSessionGeneration() !== this.epoch) throw new Error("Evidence findings account changed");
    return boundedAbortSignal(this.lifetime, API_REQUEST_TIMEOUT_MS);
  }

  private async request(path: string, init: RequestInit): Promise<unknown> {
    const signal = this.signal();
    const account = await this.json(authenticatedFetch("/api/v1/auth/me", { method: "GET", signal }), signal);
    if (typeof account !== "object" || account === null || !("id" in account) || account.id !== this.account) throw new Error("Evidence findings account could not be verified");
    signal.throwIfAborted();
    if (findingSessionGeneration() !== this.epoch) throw new Error("Evidence findings account changed");
    return this.json(authenticatedFetch(path, { ...init, signal }), signal);
  }

  private async json(operation: Promise<Response>, signal: AbortSignal): Promise<unknown> {
    let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
    let rejectAbort: (reason: unknown) => void;
    const aborted = new Promise<never>((_resolve, reject) => { rejectAbort = reject; });
    const onAbort = () => rejectAbort(signal.reason);
    signal.addEventListener("abort", onAbort, { once: true });
    try {
      const response = await Promise.race([operation, aborted]);
      signal.throwIfAborted();
      if (!response.ok) throw new Error(`The evidence request did not succeed. ${refusalText(response.status)}`);
      if (!response.body) throw new Error("Evidence findings response is empty");
      reader = response.body.getReader();
      const chunks: Uint8Array[] = [];
      let size = 0;
      while (true) {
        const part = await Promise.race([reader.read(), aborted]);
        signal.throwIfAborted();
        if (part.done) break;
        size += part.value.byteLength;
        if (size > 8 * 1024 * 1024) throw new Error("Evidence findings response exceeds the read limit");
        chunks.push(part.value);
      }
      if (findingSessionGeneration() !== this.epoch) throw new Error("Evidence findings account changed");
      const bytes = new Uint8Array(size);
      let offset = 0;
      for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
      return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)) as unknown;
    } finally {
      signal.removeEventListener("abort", onAbort);
      if (reader) {
        try { await reader.cancel(); } finally { reader.releaseLock(); }
      }
    }
  }

  /** Read up to200 current owned findings with exact optional filters. */
  async list(kind: string, concern: string, limit: number) {
    const query = new URLSearchParams({ limit: String(limit) });
    if (kind) query.set("kind", kind);
    if (concern) query.set("concern_level", concern);
    return parseFindings(await this.request(`/api/v1/evidence-findings?${query}`, { method: "GET" }));
  }

  /** Read actual owned graphs for source selection, preserving unavailable objects. */
  async graphs() {
    return parseGraphs(await this.request("/api/v1/evidence-graphs?limit=200", { method: "GET" }));
  }

  /** Re-read the exact owned graph immediately before editing its source projection. */
  async graph(id: string) {
    return parseGraph(await this.request(`/api/v1/evidence-graphs/${encodeURIComponent(id)}`, { method: "GET" }), id);
  }

  /** Read the exact current finding; foreign and absent IDs remain server404 refusals. */
  async get(id: string) {
    return parseFinding(await this.request(`/api/v1/evidence-findings/${encodeURIComponent(id)}`, { method: "GET" }), id);
  }

  /** Read full bounded immutable history for the requested finding. */
  async history(id: string) {
    return parseHistory(await this.request(`/api/v1/evidence-findings/${encodeURIComponent(id)}/history`, { method: "GET" }), id);
  }

  /** Explicitly create or replay the same idempotent request; no automatic mutation retry. */
  async create(request: Create) {
    requireAddressableCreateId(request.finding_id);
    const result = await this.request("/api/v1/evidence-findings", { method: "POST", body: JSON.stringify(request) });
    return parseFinding(result, request.finding_id ?? undefined);
  }

  private successor(value: unknown, id: string, request: LifecycleChange | Correction, lifecycle: Finding["lifecycle"]): Finding {
    const result = parseFinding(value, id);
    if (result.revision !== request.expected_revision + 1 || result.previous_revision_sha256 !== request.expected_sha256 || result.lifecycle !== lifecycle) throw new Error("Invalid evidence findings mutation receipt");
    return result;
  }

  /** Append one explicit exact-CAS correction; a stale revision requires manual reload. */
  async revise(id: string, request: Correction) {
    return this.successor(await this.request(`/api/v1/evidence-findings/${encodeURIComponent(id)}/revisions`, { method: "POST", body: JSON.stringify(request) }), id, request, "corrected");
  }

  /** Append a withdrawal tombstone; immutable history remains available. */
  async withdraw(id: string, request: LifecycleChange) {
    return this.successor(await this.request(`/api/v1/evidence-findings/${encodeURIComponent(id)}/withdrawals`, { method: "POST", body: JSON.stringify(request) }), id, request, "withdrawn");
  }

  /** Append the current-subject rights tombstone; this operation is not history erasure. */
  async pseudonymise(id: string, request: LifecycleChange) {
    return this.successor(await this.request(`/api/v1/evidence-findings/${encodeURIComponent(id)}/pseudonymisations`, { method: "POST", body: JSON.stringify(request) }), id, request, "pseudonymised_by_rights_request");
  }

  /** Read proposed review actions, optionally limited to one exact declared claim. */
  async impact(claim: string) {
    const query = new URLSearchParams();
    if (claim) query.set("claim_id", claim);
    return parseImpact(await this.request(`/api/v1/evidence-findings/impact-summary?${query}`, { method: "GET" }));
  }

  /** Read thresholded aggregate counts; omitted values remain null. */
  async aggregate() {
    return parseAggregate(await this.request("/api/v1/evidence-findings/aggregate", { method: "GET" }));
  }

  /** Read the actual server integrity-verification receipt. */
  async integrity(id: string) {
    return parseIntegrity(await this.request(`/api/v1/evidence-findings/${encodeURIComponent(id)}/integrity`, { method: "GET" }), id);
  }

  /** Explicitly obtain the full owner export, including earlier subject references. */
  async export(id: string) {
    return parseExport(await this.request(`/api/v1/evidence-findings/${encodeURIComponent(id)}/export`, { method: "GET" }), id);
  }
}
