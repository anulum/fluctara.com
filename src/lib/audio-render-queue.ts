// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Durable audio render queue client
//
// A render request that does not finish within the server's wait is accepted
// (HTTP 202) and keeps running on the server. This client follows that operation
// with long-polling status requests — at most one request per 25 seconds while
// nothing changes, which stays inside the audio route's per-minute request limit —
// and downloads the retained result when it completes. Stopping only stops this
// browser waiting; it never cancels or refunds the server render.
import { API_BASE } from "./config";
import { AudioResourceError, readAudioResult, type RenderedAudio } from "./audio-resources";

/** Server queue states that still await a result. */
export type AudioRenderState = "queued" | "waiting" | "running";

/** An accepted render that holds a stored request and waits for a worker. */
export interface QueuedRenderProgress {
  /** Server operation identifier of the accepted render. */
  operation: string;
  /** The render is queued in durable admission order. */
  state: "queued";
  /** Earlier queued renders across all accounts; 0 means this render is next. */
  queuedAhead: number;
}

/** An accepted render that a worker is running, or that holds no stored request. */
export interface UnqueuedRenderProgress {
  /** Server operation identifier of the accepted render. */
  operation: string;
  /** `running` once a worker started it; `waiting` when it must be resubmitted. */
  state: "waiting" | "running";
  /** Always null: only queued renders have a queue position. */
  queuedAhead: null;
}

/** Progress of one accepted render, reported whenever the server state changes. */
export type AudioRenderProgress = QueuedRenderProgress | UnqueuedRenderProgress;

/** Distinguish a confirmed released operation from an uncertain transport outcome. */
export class AudioGenerationError extends Error {
  /**
   * @param status HTTP status of the refusal or recorded failure.
   * @param released True only when the server confirmed the render ended without a result.
   * @param detail Server-provided reason. For a released render it is shown only when the
   *   server recorded why the render failed, alongside the instruction to generate again.
   */
  constructor(public readonly status: number, public readonly released: boolean, detail?: string) {
    super(released
      ? detail
        ? `The render ended without a result: ${detail} Generate again to start a new render.`
        : "The previous render did not complete. Generate again to start a new render."
      : detail ?? `Audio generation failed (${status})`);
    this.name = "AudioGenerationError";
  }
}

const STATUS_WAIT_SECONDS = 25;
const STATUS_TIMEOUT_MS = 40_000;
const MAX_RETRY_AFTER_SECONDS = 60;
const MAX_THROTTLED_DOWNLOADS = 3;
const FOLLOWED_STATES = new Set(["queued", "waiting", "running", "completed", "released"]);

type OperationStatus = ({ state: "queued"; queuedAhead: number }
  | { state: "waiting" | "running" | "completed" | "released"; queuedAhead: null })
  & { failure: { status: number; detail: string | null } | null };

function object(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Reject any status that could present an unknown state as progress or success.
 *
 * The server reports a queue position exactly for queued renders, so a position on
 * any other state, or a queued render without one, is refused as inconsistent.
 */
function operationStatus(value: unknown, operation: string): OperationStatus {
  if (!object(value) || value.operation_id !== operation || typeof value.state !== "string" || !FOLLOWED_STATES.has(value.state)
    || !(value.state === "queued"
      ? typeof value.queued_ahead === "number" && Number.isSafeInteger(value.queued_ahead) && value.queued_ahead >= 0
      : value.queued_ahead === null)) {
    throw new Error("Audio render status is unavailable.");
  }
  let failure: OperationStatus["failure"] = null;
  if (value.failure !== null && value.failure !== undefined) {
    const reason = value.failure;
    if (!object(reason) || typeof reason.status !== "number" || !Number.isInteger(reason.status) || reason.status < 400 || reason.status > 599
      || !(typeof reason.detail === "string" || object(reason.detail))) {
      throw new Error("Audio render status is unavailable.");
    }
    failure = { status: reason.status, detail: typeof reason.detail === "string" ? reason.detail : null };
  }
  return value.state === "queued"
    ? { state: "queued", queuedAhead: value.queued_ahead as number, failure }
    : { state: value.state as "waiting" | "running" | "completed" | "released", queuedAhead: null, failure };
}

/** Describe accepted-render progress for a status line. */
export function renderProgressMessage(progress: AudioRenderProgress): string {
  if (progress.state === "running") return "Rendering on the server… You can stop waiting; the result is kept.";
  if (progress.state === "waiting") return "The render is waiting to be resubmitted.";
  if (progress.queuedAhead === 0) return "Queued · next to render…";
  return `Queued · ${progress.queuedAhead} ${progress.queuedAhead === 1 ? "render" : "renders"} ahead…`;
}

/** Read a JSON error reason without assuming an intermediary returned JSON. */
export async function failureDetail(response: Response): Promise<string | undefined> {
  try {
    const body: unknown = await response.json();
    if (object(body) && typeof body.detail === "string") return body.detail;
  } catch { /* A proxy or gateway error may not carry a JSON body. */ }
  return undefined;
}

function pause(milliseconds: number, signal?: AbortSignal): Promise<void> {
  signal?.throwIfAborted();
  return new Promise((resolve, reject) => {
    const aborted = (): void => { globalThis.clearTimeout(timer); reject(signal?.reason); };
    const timer = globalThis.setTimeout(() => { signal?.removeEventListener("abort", aborted); resolve(); }, milliseconds);
    signal?.addEventListener("abort", aborted, { once: true });
  });
}

/** Parse the accepted response of a queued render; unexpected bodies are uncertain failures. */
export function acceptedProgress(value: unknown): AudioRenderProgress {
  if (!object(value) || typeof value.operation_id !== "string" || !/^[0-9a-f]{32}$/.test(value.operation_id)) {
    throw new AudioGenerationError(202, false, "The accepted render could not be identified. Generate again to reconnect to it.");
  }
  const status = operationStatus(value, value.operation_id);
  if (status.state === "completed" || status.state === "released") {
    throw new AudioGenerationError(202, false, "The accepted render could not be identified. Generate again to reconnect to it.");
  }
  return status.state === "queued"
    ? { operation: value.operation_id, state: "queued", queuedAhead: status.queuedAhead }
    : { operation: value.operation_id, state: status.state, queuedAhead: null };
}

/** Download a completed result, waiting out request throttling a bounded number of times. */
async function downloadResult(owner: string | undefined, operation: string, signal?: AbortSignal): Promise<RenderedAudio> {
  for (let attempt = 0; ; attempt += 1) {
    try {
      return await readAudioResult(owner, operation, signal);
    } catch (failure) {
      if (signal?.aborted) throw failure;
      if (failure instanceof AudioResourceError && failure.status === 429 && attempt < MAX_THROTTLED_DOWNLOADS) {
        await pause(1000 * Math.min(MAX_RETRY_AFTER_SECONDS, failure.retryAfterSeconds ?? 1), signal);
        continue;
      }
      const status = failure instanceof AudioResourceError ? failure.status : 0;
      throw new AudioGenerationError(status, false, failure instanceof Error ? failure.message : undefined);
    }
  }
}

/**
 * Follow an accepted render until its retained result can be downloaded.
 *
 * @param operation Server operation ID from the accepted response.
 * @param options.owner Expected account; the server refuses a mismatch.
 * @param options.signal Stops local waiting only; the server render continues.
 * @param options.onProgress Receives each distinct queued, waiting or running state.
 * @returns The original retained render bytes.
 * @throws AudioGenerationError released=true when the server confirmed the render ended
 *   without a result; released=false for uncertain outcomes that should be retried with
 *   the same request identity.
 */
export async function followAudioOperation(
  operation: string,
  options: { owner?: string; signal?: AbortSignal; onProgress?: (progress: AudioRenderProgress) => void } = {},
): Promise<RenderedAudio> {
  const { owner, signal, onProgress } = options;
  let reported = "";
  while (true) {
    signal?.throwIfAborted();
    const timeout = AbortSignal.timeout(STATUS_TIMEOUT_MS);
    const response = await fetch(`${API_BASE}/api/v1/audio/operations/${operation}?wait=${STATUS_WAIT_SECONDS}`, {
      credentials: "include",
      headers: owner ? { "X-Fluctara-Account-ID": owner } : {},
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    });
    if (response.status === 429) {
      const seconds = Number(response.headers.get("Retry-After"));
      await pause(1000 * Math.min(MAX_RETRY_AFTER_SECONDS, Math.max(1, Number.isFinite(seconds) ? seconds : 1)), signal);
      continue;
    }
    if (!response.ok) throw new AudioGenerationError(response.status, false, await failureDetail(response));
    const status = operationStatus(await response.json(), operation);
    signal?.throwIfAborted();
    if (status.state === "completed") return downloadResult(owner, operation, signal);
    if (status.state === "released") {
      throw new AudioGenerationError(status.failure?.status ?? 409, true, status.failure?.detail ?? undefined);
    }
    const key = `${status.state}:${status.queuedAhead}`;
    if (key !== reported) {
      reported = key;
      onProgress?.(status.state === "queued"
        ? { operation, state: "queued", queuedAhead: status.queuedAhead }
        : { operation, state: status.state, queuedAhead: null });
    }
    if (status.state === "waiting") {
      throw new AudioGenerationError(409, false, "The render is waiting to be resubmitted. Generate again to continue it.");
    }
  }
}
