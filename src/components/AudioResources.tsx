// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Audio capacity and retained renders
"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { reconcileAudioOperation, readAudioOperations, readAudioResult, readAudioUsage, type AudioOperation, type AudioOperationPage, type AudioUsage } from "@/lib/audio-resources";

const labels = {
  queued: "Queued", waiting: "Waiting to be resubmitted", running: "Rendering or awaiting confirmation",
  completed: "Ready", released: "Ended without a result",
} as const;

/** Name one retained render row, including queue position and any recorded failure reason. */
function rowLabel(row: AudioOperation): string {
  if (row.state === "queued") return row.queued_ahead ? `${labels.queued} · ${row.queued_ahead} ahead` : `${labels.queued} · next`;
  if (row.state === "released" && row.failure_detail) return `${labels.released}: ${row.failure_detail}`;
  return labels[row.state];
}

/** Text of a failed resource action, falling back when a stream failed with a non-Error reason. */
function failureText(failure: unknown, fallback: string): string {
  return failure instanceof Error ? failure.message : fallback;
}

/** Show current technical capacity and recover owned output without another render. */
export function AudioResources({ owner }: { owner: string }) {
  return <AccountAudioResources key={owner} owner={owner} />;
}

/** Keep asynchronous resource state confined to the account that created it. */
function AccountAudioResources({ owner }: { owner: string }) {
  const [usage, setUsage] = useState<AudioUsage | null>(null);
  const [usageError, setUsageError] = useState<string | null>(null);
  const [page, setPage] = useState<AudioOperationPage | null>(null);
  const [resultError, setResultError] = useState<string | null>(null);
  const [downloading, setDownloading] = useState<string | null>(null);
  const [resolving, setResolving] = useState<string | null>(null);
  const [resolution, setResolution] = useState<string | null>(null);
  const reconcile = useRef<AbortController | null>(null);
  const [morePending, setMorePending] = useState(false);
  const read = useRef<AbortController | null>(null);
  const download = useRef<AbortController | null>(null);
  const more = useRef<AbortController | null>(null);

  const refresh = useCallback(() => {
    read.current?.abort(); more.current?.abort();
    const controller = new AbortController(); read.current = controller;
    return Promise.allSettled([
      readAudioUsage(owner, controller.signal), readAudioOperations(owner, "", controller.signal),
    ]).then(([capacity, results]) => {
    if (controller.signal.aborted) return;
    setMorePending(false);
    if (capacity.status === "fulfilled") { setUsage(capacity.value); setUsageError(null); }
    else { setUsage(null); setUsageError("Render capacity is unavailable. Refresh to try again."); }
    if (results.status === "fulfilled") { setPage(results.value); setResultError(null); }
    else { setPage(null); setResultError("Saved render results are unavailable. Refresh to try again."); }
    });
  }, [owner]);

  useEffect(() => {
    void refresh();
    const changed = (event: Event) => {
      if (event instanceof CustomEvent && event.detail?.owner === owner) void refresh();
    };
    window.addEventListener("fluctara-audio-operations-changed", changed);
    return () => {
      window.removeEventListener("fluctara-audio-operations-changed", changed);
      read.current?.abort(); more.current?.abort(); download.current?.abort(); reconcile.current?.abort();
    };
  }, [owner, refresh]);

  // Re-entry guards below are defence in depth: every entry is a button that is disabled
  // while its request runs, and React commits that state before the next click dispatches.
  // Refresh aborts a pending page before re-enabling Load more, so an older request never
  // outlives a newer one. The v8 hints exclude only those unreachable guard branches.
  const loadMore = async (current: AudioOperationPage, cursor: string) => {
    /* v8 ignore if -- @preserve Load more is disabled while a page request is pending. */
    if (more.current) return;
    const controller = new AbortController(); more.current = controller; setMorePending(true);
    try {
      const next = await readAudioOperations(owner, cursor, controller.signal);
      // Refresh replaced the list this page would extend.
      if (controller.signal.aborted) return;
      setPage({
        operations: [...new Map([...current.operations, ...next.operations].map(row => [row.operation_id, row])).values()],
        next_cursor: next.next_cursor,
      });
    } catch { if (!controller.signal.aborted) setResultError("More results could not be loaded."); }
    finally {
      /* v8 ignore else -- @preserve no newer page request can start while this one is unsettled. */
      if (more.current === controller) { more.current = null; if (!controller.signal.aborted) setMorePending(false); }
    }
  };

  const recover = async (operation: string) => {
    /* v8 ignore if -- @preserve retrieval and recovery buttons are disabled while either runs. */
    if (download.current || reconcile.current) return;
    const controller = new AbortController(); download.current = controller;
    setDownloading(operation); setResultError(null);
    try {
      const blob = await readAudioResult(owner, operation, controller.signal);
      controller.signal.throwIfAborted();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url; link.download = `audio-render-${operation}.${blob.type === "application/zip" ? "zip" : "wav"}`;
      document.body.append(link); link.click(); link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      void refresh();
    } catch (failure) {
      if (!controller.signal.aborted) setResultError(failureText(failure, "Result could not be downloaded."));
    } finally {
      /* v8 ignore else -- @preserve no other retrieval can start while this one is unsettled. */
      if (download.current === controller) { download.current = null; if (!controller.signal.aborted) setDownloading(null); }
    }
  };

  const resolve = async (id: string) => {
    /* v8 ignore if -- @preserve recovery and retrieval buttons are disabled while either runs. */
    if (reconcile.current || download.current) return;
    const controller = new AbortController(); reconcile.current = controller;
    setResolving(id); setResolution(null); setResultError(null);
    try {
      const result = await reconcileAudioOperation(owner, id, controller.signal);
      controller.signal.throwIfAborted();
      setResolution(result.state === "released"
        ? "The interrupted render ended without a result. Its reservation has been released."
        : result.state === "completed" ? "Your original result is ready to download."
          : "The render is still unfinished. Check again later.");
      await refresh();
    } catch (failure) {
      if (!controller.signal.aborted) setResultError(failureText(failure, "Render recovery is unavailable."));
    } finally {
      /* v8 ignore else -- @preserve no other recovery can start while this one is unsettled. */
      if (reconcile.current === controller) {
        reconcile.current = null;
        if (!controller.signal.aborted) setResolving(null);
      }
    }
  };

  const nextPage = page?.next_cursor ? { current: page, cursor: page.next_cursor } : null;

  return <section aria-label="Render capacity and results" className="my-5 rounded-xl border border-border p-4 text-sm">
    <div className="flex flex-wrap items-center justify-between gap-4">
      <p role="status">{usageError ?? (usage ? `${usage.remaining} of ${usage.limit} renders available in this 24-hour window.` : "Checking render capacity…")}</p>
      <button type="button" className="shrink-0 underline" onClick={() => void refresh()}>Refresh</button>
    </div>
    {usage && <p className="mt-2 text-muted">
      {usage.reserved + usage.running} in progress · {usage.completed} completed.
      {usage.resets_at ? ` Resets ${new Date(usage.resets_at * 1000).toLocaleString()}.` : " Your next render starts the window."}
      {" Rendering does not use a listening start."}
    </p>}
    <details className="mt-3">
      <summary className="cursor-pointer">Retained renders</summary>
      <p className="mt-2 text-muted">Download an earlier result without rendering it again. Queued renders start in order and keep running if you leave this page. For interrupted work, recovery retrieves a finished result or releases a reservation only when the server confirms no worker is still running.</p>
      {resolution && <p role="status" className="mt-2">{resolution}</p>}
      {resultError && <p role="alert" className="mt-2">{resultError}</p>}
      {page?.operations.length === 0 && <p className="mt-2">No render results yet.</p>}
      <ul className="mt-2 space-y-2">{page?.operations.map(row => <li key={row.operation_id} className="flex flex-wrap items-center justify-between gap-2">
        <span>Render {row.operation_id.slice(0, 8)} · {rowLabel(row)}</span>
        {(row.state === "completed" || row.state === "running") && <button type="button" className="underline disabled:opacity-50" disabled={downloading !== null || resolving !== null} onClick={() => void recover(row.operation_id)}>
          {downloading === row.operation_id ? "Retrieving…" : row.state === "completed" ? "Download result" : "Check result"}
        </button>}
        {(row.state === "waiting" || row.state === "running") && <button type="button" className="underline disabled:opacity-50"
          disabled={resolving !== null || downloading !== null} onClick={() => void resolve(row.operation_id)}>
          {resolving === row.operation_id ? "Recovering…" : "Recover interrupted render"}
        </button>}
      </li>)}</ul>
      {nextPage && <button type="button" className="mt-3 underline disabled:opacity-50" disabled={morePending} onClick={() => void loadMore(nextPage.current, nextPage.cursor)}>Load more</button>}
    </details>
  </section>;
}
