// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Finite backend request lifetime

/** Maximum time for a finite API operation or one idle export interval. */
export const API_REQUEST_TIMEOUT_MS = 15_000;

const TIMEOUT_MESSAGE = "Request timed out. Please try again.";

function combinedSignal(
  upstream: AbortSignal | null | undefined,
  deadline: AbortSignal,
): { signal: AbortSignal; disconnect?: () => void } {
  if (!upstream) return { signal: deadline };
  if (typeof AbortSignal.any === "function") {
    return { signal: AbortSignal.any([upstream, deadline]) };
  }
  if (upstream.aborted) return { signal: upstream };

  const combined = new AbortController();
  const source = upstream;
  function disconnect(): void {
    source.removeEventListener("abort", fromUpstream);
    deadline.removeEventListener("abort", fromDeadline);
  }
  function fromUpstream(): void {
    disconnect();
    combined.abort(source.reason);
  }
  function fromDeadline(): void {
    disconnect();
    combined.abort(deadline.reason);
  }
  source.addEventListener("abort", fromUpstream, { once: true });
  deadline.addEventListener("abort", fromDeadline, { once: true });
  return { signal: combined.signal, disconnect };
}

async function runUntilAbort<T>(
  signal: AbortSignal,
  operation: (signal: AbortSignal) => Promise<T>,
): Promise<T> {
  signal.throwIfAborted();
  let rejectAbort!: (reason: unknown) => void;
  const aborted = new Promise<never>((_resolve, reject) => { rejectAbort = reject; });
  const onAbort = () => rejectAbort(signal.reason);
  signal.addEventListener("abort", onAbort, { once: true });
  try {
    const pending = Promise.resolve().then(() => {
      signal.throwIfAborted();
      return operation(signal);
    });
    const result = await Promise.race([pending, aborted]);
    signal.throwIfAborted();
    return result;
  } finally {
    signal.removeEventListener("abort", onAbort);
  }
}

/**
 * Bound dispatch, session coordination and body consumption.
 *
 * A deliberate download may restart its window when headers or body bytes arrive.
 * Finite JSON and error responses use one uninterrupted window.
 */
export async function withRequestDeadline<T>(
  upstream: AbortSignal | null | undefined,
  operation: (signal: AbortSignal, restartDeadline: () => void) => Promise<T>,
): Promise<T> {
  const deadline = new AbortController();
  const { signal, disconnect } = combinedSignal(upstream, deadline.signal);
  let timer: number | undefined;
  function restartDeadline(): void {
    signal.throwIfAborted();
    window.clearTimeout(timer);
    timer = window.setTimeout(
      () => deadline.abort(new Error(TIMEOUT_MESSAGE)),
      API_REQUEST_TIMEOUT_MS,
    );
  }
  try {
    restartDeadline();
    return await runUntilAbort(signal, (current) => operation(current, restartDeadline));
  } finally {
    window.clearTimeout(timer);
    disconnect?.();
  }
}

/**
 * Return the native response while keeping its body under the same lifetime.
 *
 * The native timeout signal follows fetch into deferred body reads without a
 * JavaScript timer or a wrapper around the Response. Caller cancellation stays
 * attached after headers. The compatibility listeners stay connected until
 * the first abort or deadline because this native body is read by the caller.
 */
export async function withDeferredResponseDeadline(
  upstream: AbortSignal | null | undefined,
  operation: (signal: AbortSignal) => Promise<Response>,
): Promise<Response> {
  const deadline = AbortSignal.timeout(API_REQUEST_TIMEOUT_MS);
  const { signal, disconnect } = combinedSignal(upstream, deadline);
  try {
    return await runUntilAbort(signal, operation);
  } catch (error) {
    disconnect?.();
    if (deadline.aborted && error === deadline.reason) throw new Error(TIMEOUT_MESSAGE);
    throw error;
  }
}
