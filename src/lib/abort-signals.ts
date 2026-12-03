// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Compatible abort-signal composition

/** Combine a caller and a lifetime, preserving the first abort reason.
 * Disconnect when a managed operation settles. A native timeout also releases
 * both fallback listeners when its deadline fires.
 */
export function combineAbortSignals(
  upstream: AbortSignal | null | undefined,
  deadline: AbortSignal,
): {
  /** Signal that aborts when either the caller or the deadline aborts. */
  signal: AbortSignal;
  /** Release the fallback listeners once the operation settles; absent when none were added. */
  disconnect?: () => void;
} {
  if (!upstream) return { signal: deadline };
  if (typeof AbortSignal.any === "function") {
    return { signal: AbortSignal.any([upstream, deadline]) };
  }
  if (upstream.aborted) return { signal: upstream };
  if (deadline.aborted) return { signal: deadline };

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

/** Combine a caller with a native timeout for a finite browser operation. */
export function boundedAbortSignal(upstream: AbortSignal | null | undefined, timeoutMs: number): AbortSignal {
  return combineAbortSignals(upstream, AbortSignal.timeout(timeoutMs)).signal;
}
