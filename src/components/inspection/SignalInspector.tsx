// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Optional Studio signal, parameter and structure inspection
"use client";
import { useEffect, useRef, useState } from "react";
import type { PlaybackSignalSnapshot, ReadPlaybackSignal } from "@/lib/inspection/signal";
import { timelineParameters } from "@/lib/inspection/timeline";
import type { StudioProjectRevision } from "@/lib/studio-projects";
import type { StudioTimelineContent } from "@/lib/studio-timeline";
import { ParameterMap } from "./ParameterMap";
import { SignalMap } from "./SignalMap";
import { StructureMap } from "./StructureMap";

/** Inspect existing authorities with a bounded read timer; opening/closing never commands audio. */
export function SignalInspector({ read, draft, saved, selectedFrame, refusal, onEditScene }: {
  read: ReadPlaybackSignal;
  draft: StudioTimelineContent;
  saved: StudioProjectRevision<StudioTimelineContent> | null;
  selectedFrame: number | null;
  refusal: string | null;
  onEditScene?: (sceneId: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<"signal" | "parameters" | "structure">("signal");
  const [graphPage, setGraphPage] = useState(0);
  const [observed, setObserved] = useState<{ reader: ReadPlaybackSignal; value: PlaybackSignalSnapshot | null } | null>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    let live = true;
    const refresh = () => { if (live) setObserved({ reader: read, value: read(graphPage) }); };
    const timer = setInterval(refresh, 100);
    queueMicrotask(refresh);
    return () => { live = false; clearInterval(timer); };
  }, [open, read, graphPage]);
  const playback = open && observed?.reader === read ? observed.value : null;
  const parameters = open && view === "parameters" ? timelineParameters(draft, selectedFrame, playback, saved?.project_id ?? null) : null;
  return <section aria-label="Studio signal inspector" className="mt-4 min-w-0 rounded border border-border p-2 sm:p-3"
    onKeyDown={event => { if (event.key === "Escape") { setOpen(false); toggle.current?.focus(); } }}>
    <button ref={toggle} type="button" aria-expanded={open} className="min-h-11 max-w-full break-words rounded border border-border px-2" onClick={() => setOpen(!open)}>{open ? "Hide signal inspector" : "Show signal inspector"}</button>
    {open && <div className="mt-3 min-w-0 space-y-4">
      <nav aria-label="Signal inspection views" className="flex flex-wrap gap-3">
        <button type="button" className="min-h-11 max-w-full break-words rounded border border-border px-2" aria-pressed={view === "signal"} onClick={() => setView("signal")}>Signal</button>
        <button type="button" className="min-h-11 max-w-full break-words rounded border border-border px-2" aria-pressed={view === "parameters"} onClick={() => setView("parameters")}>Parameters</button>
        <button type="button" className="min-h-11 max-w-full break-words rounded border border-border px-2" aria-pressed={view === "structure"} onClick={() => setView("structure")}>Structure</button>
      </nav>
      <p role="status" aria-label="Signal inspection status">{playback ? `Observed epoch ${playback.graph.transportEpoch} · ${playback.graph.playing ? "running" : "paused"} · playing revision ${playback.revision.revision}` : "No active native graph. Saved and draft values remain authored requests."}</p>
      {playback && <>
        <p>Admission: listening lease returned by the existing owner; online/offline provenance is unavailable. No new reservation is made by this inspector.</p>
        <p>Browser latency estimate: graph-to-host {playback.latency.baseLatencyS === null ? "Unavailable" : `${playback.latency.baseLatencyS * 1000} ms`}; host-to-output {playback.latency.outputLatencyS === null ? "Unavailable" : `${playback.latency.outputLatencyS * 1000} ms`}. Acoustic latency is unmeasured.</p>
      </>}
      {refusal && <p role="alert">Last preview route refusal: {refusal}. The previous accepted route remains authoritative.</p>}
      {view === "signal" && (playback ? <SignalMap graph={playback.graph} onPage={setGraphPage}/> : <p>Start a saved timeline through its normal listening admission to observe connected sources, gain/automation, mix, routing and output.</p>)}
      {view === "parameters" && parameters && <ParameterMap inspection={parameters} onEditScene={onEditScene}/>}
      {view === "structure" && <StructureMap draft={draft} saved={saved} playback={playback}/>}
      <p className="text-sm text-muted">Tables provide the text alternative. Source filters inside a worklet are not separately connected AudioNodes. Inspector edges are read-only; use the ordinary Studio scene and preview route controls for edits. Escape closes this view.</p>
    </div>}
  </section>;
}
