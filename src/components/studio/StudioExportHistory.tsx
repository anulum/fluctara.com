// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Durable account export history
"use client";
import { useEffect, useRef, useState } from "react";
import { StudioAudioExportError, type StudioAudioExports } from "@/lib/studio-export-client";
import type { StudioAudioExportJob } from "@/lib/studio-export-contract";
import { parseStudioDocument } from "@/lib/studio-projects";

/** Bounded owned history that can recover an original job after page or process restart. */
export function StudioExportHistory({ api, changed, onOpen }: {
  /** Account-bound transport owned by the account-mounted parent. */
  api: StudioAudioExports;
  /** Confirmed current job state used to refresh the first observed page. */
  changed: string;
  /** Open one verified original job without submitting a replacement operation. */
  onOpen: (job: StudioAudioExportJob) => void;
}) {
  const [jobs, setJobs] = useState<readonly StudioAudioExportJob[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [reload, setReload] = useState(0);
  const pending = useRef<AbortController | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    pending.current?.abort(); pending.current = controller;
    void api.list(controller.signal).then(page => {
      controller.signal.throwIfAborted();
      setJobs(page.jobs); setCursor(page.next_cursor); setError(null);
    }).catch(failure => {
      if (!controller.signal.aborted) setError(failure instanceof StudioAudioExportError ? failure.message : "Could not load your export history.");
    }).finally(() => {
      if (!controller.signal.aborted && pending.current === controller) setBusy(false);
    });
    return () => { controller.abort(); pending.current?.abort(); };
  }, [api, changed, reload]);

  /** Page retained owned jobs without silently replacing an uncertain or existing operation. */
  const more = async (after: string) => {
    const controller = new AbortController();
    pending.current?.abort(); pending.current = controller; setBusy(true); setError(null);
    try {
      const page = await api.list(controller.signal, after);
      controller.signal.throwIfAborted();
      setJobs(previous => [...previous, ...page.jobs.filter(row => !previous.some(job => job.operation_id === row.operation_id))]);
      setCursor(page.next_cursor);
    } catch (failure) {
      if (!controller.signal.aborted) setError(failure instanceof StudioAudioExportError ? failure.message : "Could not load more exports. Retry this page.");
    } finally {
      if (!controller.signal.aborted) setBusy(false);
    }
  };
  return <section aria-label="Export history" className="mt-4 min-w-0 border-t border-border pt-3">
    <h4 className="font-semibold">Your saved exports</h4>
    <button type="button" disabled={busy} className="mt-2 underline" onClick={() => setReload(value => value + 1)}>Refresh export history</button>
    {error && <p role="alert" aria-label="Export history error" className="mt-2">{error}</p>}
    {!jobs.length && !error && <p className="mt-2 text-sm">No exports loaded. Create one from a saved revision.</p>}
    <ul className="mt-2 space-y-2">{jobs.map(job => <li key={job.operation_id} className="min-w-0 break-words">
      <button type="button" className="max-w-full break-words text-left underline" onClick={() => onOpen(job)}>
        {parseStudioDocument(JSON.parse(job.manifest.portable.content_json)).title} · revision {job.manifest.revision} · {job.manifest.settings.format.toUpperCase()} · {job.state}
      </button>
    </li>)}</ul>
    {cursor && <button type="button" disabled={busy} className="mt-2 underline" onClick={() => void more(cursor)}>Load more exports</button>}
  </section>;
}
