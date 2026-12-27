// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Audio capacity and result client
import { boundedAbortSignal, combineAbortSignals } from "./abort-signals";
import { API_REQUEST_TIMEOUT_MS } from "./api-request-deadline";
import { csrfToken } from "./api";
import { API_BASE } from "./config";
import { carrierLevelFromHeaders, type CarrierLevel } from "./level-targeting";

/** A render's audio together with what its response named about the carrier (tonal renders only). */
export type RenderedAudio = Blob & {
  /** Carrier and delivered level, or `null` when the render names none. */
  readonly carrier: CarrierLevel | null;
};

/**
 * Mark `audio` with the carrier its response `headers` name and return the same blob.
 *
 * The blob is not copied: a copy would cost a second buffer, and a blob from another realm
 * (a test environment's `Response`) would not survive being wrapped.
 */
export function renderedAudio(audio: Blob, headers: Headers): RenderedAudio {
  return Object.assign(audio, { carrier: carrierLevelFromHeaders(headers) });
}

/** Technical render capacity of the signed-in account; separate from listening starts. */
export interface AudioUsage {
  /** Contract version of this capacity projection. */
  scope: "technical-audio-operations.v1";
  /** Membership tier whose limit applies to new renders. */
  tier: string;
  /** Renders admitted per 24-hour technical window for this tier. */
  limit: number;
  /** Renders still admissible now; never negative after a downgrade. */
  remaining: number;
  /** Admitted renders that have not started, including queued work. */
  reserved: number;
  /** Renders a worker has started whose outcome is not yet settled. */
  running: number;
  /** Renders that completed with a retained result in this window. */
  completed: number;
  /** Window start in UTC epoch seconds, or null before the next admission. */
  window_start: number | null;
  /** Window end in UTC epoch seconds, or null before the next admission. */
  resets_at: number | null;
}

/** One owned render receipt with its queue projection; it never carries worker credentials. */
export interface AudioOperation {
  /** Server-generated 32-hex operation identifier. */
  operation_id: string;
  /** Ledger status: reserved, started, succeeded or released. */
  status: "reserved" | "started" | "succeeded" | "released";
  /** Queue state; `waiting` is reserved work without a stored request. */
  state: "queued" | "waiting" | "running" | "completed" | "released";
  /** Earlier queued renders across all accounts; a count exactly when queued, otherwise null. */
  queued_ahead: number | null;
  /** Server reason shown when a worker confirmed a failure. */
  failure_detail: string | null;
}

/** A bounded page of owned receipts in stable identifier order, not completion time. */
export interface AudioOperationPage {
  /** Validated receipts on this page. */
  operations: AudioOperation[];
  /** Cursor for the next page, or null when this is the last page. */
  next_cursor: string | null;
}

const RESULT_INACTIVITY_TIMEOUT_MS = 15_000;

function object(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function count(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}
function identifier(value: unknown): value is string {
  return typeof value === "string" && /^[0-9a-f]{32}$/.test(value);
}

/** HTTP refusal from an audio resource route, keeping status and any Retry-After seconds. */
export class AudioResourceError extends Error {
  /** HTTP status returned by the route. */
  public readonly status: number;
  /** Positive Retry-After seconds when the server supplied them, otherwise null. */
  public readonly retryAfterSeconds: number | null;

  /**
   * @param message Server detail or a status-based fallback.
   * @param status HTTP status returned by the route.
   * @param retryAfterSeconds Positive Retry-After seconds, or null.
   */
  constructor(message: string, status: number, retryAfterSeconds: number | null) {
    super(message);
    this.name = "AudioResourceError";
    this.status = status;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

async function refusal(response: Response): Promise<AudioResourceError> {
  const retryAfter = Number(response.headers.get("Retry-After"));
  return new AudioResourceError(await failureMessage(response), response.status, Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter : null);
}

async function failureMessage(response: Response): Promise<string> {
  let message = `Audio resources unavailable (${response.status}).`;
  try {
    const failure: unknown = await response.json();
    if (object(failure) && typeof failure.detail === "string") message = failure.detail;
  } catch { /* Keep the HTTP status when an intermediary returned a non-JSON error. */ }
  return message;
}

/** Check capacity data before displaying a remaining allowance. */
function usage(value: unknown): AudioUsage {
  if (!object(value) || value.scope !== "technical-audio-operations.v1" || typeof value.tier !== "string"
    || !count(value.limit) || !count(value.remaining) || !count(value.reserved) || !count(value.running) || !count(value.completed)
    || !(value.window_start === null || count(value.window_start)) || !(value.resets_at === null || count(value.resets_at))) {
    throw new Error("Audio capacity response is unavailable.");
  }
  if (value.remaining !== Math.max(0, value.limit - value.reserved - value.running - value.completed)
    || (value.window_start === null) !== (value.resets_at === null)
    || (typeof value.window_start === "number" && typeof value.resets_at === "number" && value.resets_at - value.window_start !== 86400)) {
    throw new Error("Audio capacity response is inconsistent.");
  }
  return {
    scope: value.scope, tier: value.tier, limit: value.limit, remaining: value.remaining,
    reserved: value.reserved, running: value.running, completed: value.completed,
    window_start: value.window_start, resets_at: value.resets_at,
  };
}

/** Read an account-bound resource without consuming another generation unit. */
async function read(path: `/api/v1/audio/${string}`, owner: string, signal?: AbortSignal, method: "GET" | "POST" = "GET"): Promise<Response> {
  const headers: Record<string, string> = { "X-Fluctara-Account-ID": owner };
  const csrf = method === "POST" ? csrfToken() : null;
  if (csrf) headers["X-CSRF-Token"] = csrf;
  const response = await fetch(`${API_BASE}${path}`, {
    credentials: "include", method, signal: boundedAbortSignal(signal, API_REQUEST_TIMEOUT_MS), headers,
  });
  if (!response.ok) throw await refusal(response);
  return response;
}

/** Admit the body under the header timeout, retaining caller cancellation until it settles. */
async function resultResponse(
  owner: string | undefined, operation: string, signal?: AbortSignal,
): Promise<{ response: Response; disconnect?: () => void }> {
  signal?.throwIfAborted();
  const timeout = new AbortController();
  const { signal: bounded, disconnect } = combineAbortSignals(signal, timeout.signal);
  const timer = globalThis.setTimeout(() => timeout.abort(new DOMException("Audio result request timed out.", "TimeoutError")), RESULT_INACTIVITY_TIMEOUT_MS);
  try {
    const response = await fetch(`${API_BASE}/api/v1/audio/operations/${operation}/result`, {
      credentials: "include", signal: bounded, headers: owner ? { "X-Fluctara-Account-ID": owner } : {},
    });
    if (!response.ok) throw await refusal(response);
    return { response, disconnect };
  } catch (error) {
    disconnect?.();
    throw error;
  } finally {
    globalThis.clearTimeout(timer);
  }
}

async function resultChunk(reader: ReadableStreamDefaultReader<Uint8Array<ArrayBuffer>>, signal?: AbortSignal): Promise<ReadableStreamReadResult<Uint8Array<ArrayBuffer>>> {
  signal?.throwIfAborted();
  return new Promise((resolve, reject) => {
    let settled = false;
    const finish = <T>(callback: (value: T) => void, value: T): void => {
      if (settled) return;
      settled = true;
      globalThis.clearTimeout(timer);
      signal?.removeEventListener("abort", aborted);
      callback(value);
    };
    const cancel = (reason: unknown): void => {
      void reader.cancel(reason).catch(() => undefined);
      finish(reject, reason);
    };
    // Aborting always records a reason: the caller's, or the platform's AbortError.
    const aborted = (): void => cancel(signal?.reason);
    const timer = globalThis.setTimeout(
      () => cancel(new DOMException("Audio result transfer stalled.", "TimeoutError")),
      RESULT_INACTIVITY_TIMEOUT_MS,
    );
    signal?.addEventListener("abort", aborted, { once: true });
    reader.read().then(value => finish(resolve, value), error => finish(reject, error));
  });
}

/** Return validated technical render capacity for the authenticated account. */
export async function readAudioUsage(owner: string, signal?: AbortSignal): Promise<AudioUsage> {
  return usage(await (await read("/api/v1/audio/usage", owner, signal)).json());
}

/** Return one validated owner-scoped page of retained render operations. */
export async function readAudioOperations(owner: string, after = "", signal?: AbortSignal): Promise<AudioOperationPage> {
  const value: unknown = await (await read(`/api/v1/audio/operations?limit=10&after=${encodeURIComponent(after)}`, owner, signal)).json();
  if (!object(value) || !Array.isArray(value.operations) || !(value.next_cursor === null || identifier(value.next_cursor))) {
    throw new Error("Audio result list is unavailable.");
  }
  const operations = value.operations.map(operation);
  return {operations, next_cursor: value.next_cursor};
}

/** Download one retained result, timing out only when headers or body activity stall. */
export async function readAudioResult(owner: string | undefined, operation: string, signal?: AbortSignal): Promise<RenderedAudio> {
  if (!identifier(operation)) throw new Error("Invalid audio result.");
  const { response, disconnect } = await resultResponse(owner, operation, signal);
  try {
    if (!response.body) return renderedAudio(await response.blob(), response.headers);
    const reader = response.body.getReader() as ReadableStreamDefaultReader<Uint8Array<ArrayBuffer>>;
    const chunks: Uint8Array<ArrayBuffer>[] = [];
    while (true) {
      const result = await resultChunk(reader, signal);
      if (result.done) break;
      chunks.push(result.value);
    }
    signal?.throwIfAborted();
    return renderedAudio(new Blob(chunks, { type: response.headers.get("Content-Type") ?? "" }), response.headers);
  } finally {
    disconnect?.();
  }
}

const STATES: Record<AudioOperation["status"], readonly AudioOperation["state"][]> = {
  reserved: ["queued", "waiting"], started: ["running"], succeeded: ["completed"], released: ["released"],
};

/** Validate a server operation, including a state consistent with its ledger status. */
function operation(row: unknown): AudioOperation {
  if (!object(row) || !identifier(row.operation_id)
    || !(row.status === "reserved" || row.status === "started" || row.status === "succeeded" || row.status === "released")
    || typeof row.state !== "string" || !(STATES[row.status] as readonly string[]).includes(row.state)
    || !(row.state === "queued" ? count(row.queued_ahead) : row.queued_ahead === null)
    || !(row.failure === null || (object(row.failure) && (typeof row.failure.detail === "string" || object(row.failure.detail))))) {
    throw new Error("Audio result receipt is unavailable.");
  }
  const failure = row.failure as Record<string, unknown> | null;
  // Validated above: a non-negative count for queued rows and null otherwise.
  const queuedAhead = row.queued_ahead as number | null;
  return {
    operation_id: row.operation_id, status: row.status, state: row.state as AudioOperation["state"],
    queued_ahead: queuedAhead, failure_detail: failure ? (typeof failure.detail === "string" ? failure.detail : "The render failed.") : null,
  };
}

/** Explicitly resolve one owned interrupted render without requesting new computation. */
export async function reconcileAudioOperation(owner: string, id: string, signal?: AbortSignal): Promise<AudioOperation> {
  if (!identifier(id)) throw new Error("Invalid audio result.");
  signal?.throwIfAborted();
  const result = operation(await (await read(`/api/v1/audio/operations/${id}/reconcile`, owner, signal, "POST")).json());
  signal?.throwIfAborted();
  if (result.operation_id !== id) throw new Error("Audio recovery returned a different operation.");
  return result;
}
