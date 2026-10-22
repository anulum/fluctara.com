// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Verified original-revision audiovisual preview
"use client";
import { useEffect, useRef, useState } from "react";
import { readStudioAudiovisualPreview } from "@/lib/studio-export-archive";
import { StudioAudioExportError, type StudioAudioExports } from "@/lib/studio-export-client";
import type { StudioAudioExportJob } from "@/lib/studio-export-contract";

/** Request and release only the current owned job's actual poster and short video. */
export function StudioExportVideoPreview({ api, job }: {
  /** Account-bound transport, including expiring permission and whole-file SHA verification. */
  api: StudioAudioExports;
  /** Exact completed original job; parent keys this component by operation identity. */
  job: StudioAudioExportJob;
}) {
  const [urls, setUrls] = useState<{ poster: string; video: string } | null>(null);
  const [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null);
  const pending = useRef<AbortController | null>(null), owned = useRef<readonly string[]>([]);
  const media = useRef<HTMLVideoElement | null>(null);
  const hasPreview = urls !== null;
  useEffect(() => {
    const element = media.current;
    return () => {
      if (element !== null) {
        element.pause(); element.removeAttribute("src"); element.load();
      }
    };
  }, [hasPreview]);
  useEffect(() => () => {
    pending.current?.abort();
    for (const url of owned.current) URL.revokeObjectURL(url);
  }, []);
  /** Download only after an explicit action and expose assets from that same verified package. */
  const load = async () => {
    if (pending.current !== null) return;
    if (media.current !== null) { media.current.pause(); media.current.muted = true; }
    const controller = new AbortController(); pending.current = controller;
    setBusy(true); setError(null);
    try {
      const blob = await api.download(job, controller.signal);
      const preview = await readStudioAudiovisualPreview(blob, job, controller.signal);
      controller.signal.throwIfAborted();
      const created: string[] = [];
      try { created.push(URL.createObjectURL(preview.poster)); created.push(URL.createObjectURL(preview.video)); }
      catch (failure) { for (const url of created) URL.revokeObjectURL(url); throw failure; }
      for (const url of owned.current) URL.revokeObjectURL(url);
      owned.current = created; setUrls({ poster: created[0], video: created[1] });
    } catch (failure) {
      if (!controller.signal.aborted) setError(failure instanceof StudioAudioExportError ? failure.message : "The original video preview could not be verified. Retry this completed export.");
    } finally {
      if (!controller.signal.aborted) { pending.current = null; setBusy(false); }
    }
  };
  return <section aria-label="Original audiovisual export preview" className="mt-3 min-w-0 space-y-2">
    <p className="text-sm">Original saved revision {job.manifest.revision}. The motionless poster and short compressed preview come from this exact package. Playback is explicit and starts muted; stop other audio before unmuting. The ZIP includes saved project settings and annotations; review them before sharing. No display or medical qualification is implied.</p>
    <button type="button" disabled={busy} onClick={() => void load()} className="min-h-11 rounded border border-border px-3 py-2">{urls ? "Reload verified video preview" : "Load verified video preview"}</button>
    {busy && <p role="status">Verifying the original video package…</p>}
    {error && <p role="alert">{error}</p>}
    {urls && <><video ref={media} controls muted preload="none" poster={urls.poster} src={urls.video} aria-label={`Short video preview of saved revision ${job.manifest.revision}`} onError={() => setError("This browser could not play the verified preview. The motionless poster and downloadable package remain available.")} className="block h-auto max-w-full rounded border border-border"/><a href={urls.poster} target="_blank" rel="noreferrer" className="inline-block min-h-11 py-2 underline">Open motionless poster</a></>}
  </section>;
}
