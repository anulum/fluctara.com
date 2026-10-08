// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Saved Studio timeline editor
"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { inspectStudioTimeline, newTimelineScene, parseStudioTimeline, StudioTimelineRefusal, type StudioTimelineContent, type TimelineScene } from "@/lib/studio-timeline";
import type { StudioProjectRevision } from "@/lib/studio-projects";
import { useStudioProject, type StudioSavePhase } from "./useStudioProject";
import { TimelineSceneEditor } from "./TimelineSceneEditor";
import { TimelinePreview } from "./TimelinePreview";
import { StudioExportPanel } from "./StudioExportPanel";

/** Complete frame-domain editing, revision custody and explicit single-player preview. */
export function TimelineEditor({ initial, onSaved, onPhase, onExport, onDuplicate, onDelete, onReload, busy, owner }: {
  owner?: string;
  initial: StudioProjectRevision<StudioTimelineContent> | null;
  onSaved: (row: StudioProjectRevision<StudioTimelineContent>) => void;
  onPhase: (phase: StudioSavePhase) => void;
  onExport: (row: StudioProjectRevision<StudioTimelineContent>) => void;
  onDuplicate: (row: StudioProjectRevision<StudioTimelineContent>) => void;
  onDelete: (row: StudioProjectRevision<StudioTimelineContent>) => void;
  onReload: (row: StudioProjectRevision<StudioTimelineContent>) => void;
  busy: boolean;
}) {
  const scope = useRef<HTMLElement>(null);
  const [empty] = useState<StudioTimelineContent>(() => ({ schema_version: "fluctara.studio-project.v2", title: "Untitled timeline",
    sample_rate_hz: 44100, master_volume: 0.8, loop: false, scenes: [newTimelineScene(44100)], markers: [] }));
  const validate = useCallback((draft: StudioTimelineContent) => {
    try { parseStudioTimeline(draft); return null; }
    catch (failure) { return failure instanceof StudioTimelineRefusal ? failure.message : "The timeline could not be validated. Check its scene parameters."; }
  }, []);
  const state = useStudioProject(initial?.content ?? empty, initial, validate);
  const draft = state.draft;
  const [selectedId, setSelectedId] = useState(draft.scenes[0].id);
  const [selectedFrame, setSelectedFrame] = useState(0);
  const selected = draft.scenes.find(scene => scene.id === selectedId) ?? draft.scenes[0];
  const index = draft.scenes.indexOf(selected);
  const validation = validate(draft);
  const total = draft.scenes.reduce((sum, scene) => sum + scene.duration_frames, 0);
  const inspectedFrame = Number.isSafeInteger(selectedFrame) && selectedFrame >= 0 && selectedFrame < total ? selectedFrame : null;
  const inspection = validation || inspectedFrame === null ? null : inspectStudioTimeline(draft, inspectedFrame);
  const ready = state.phase === "saved" && !!state.committed;
  useEffect(() => onPhase(state.phase), [state.phase, onPhase]);
  useEffect(() => { if (state.committed) onSaved(state.committed); }, [state.committed, onSaved]);

  /** Replace the selected interval, revalidating the complete schedule through the save owner. */
  const sceneChange = (next: TimelineScene) => state.change({ ...draft, scenes: draft.scenes.map(scene => scene.id === selected.id ? next : scene) });
  /** Move one scene using the same exact frame lengths; annotations remain globally pinned. */
  const move = (direction: number) => {
    const scenes = [...draft.scenes];
    [scenes[index], scenes[index + direction]] = [scenes[index + direction], scenes[index]];
    state.change({ ...draft, scenes });
  };
  const offsets = draft.scenes.map((_, sceneIndex) => draft.scenes.slice(0, sceneIndex).reduce((sum, scene) => sum + scene.duration_frames, 0));
  return <section ref={scope} aria-label="Timeline editor" className="mt-6 min-w-0 break-words rounded-xl border border-border p-4">
    <fieldset disabled={busy} className="min-w-0 space-y-4">
      <label className="block">Timeline title<input className="block w-full rounded border border-border bg-surface p-2" value={draft.title} onChange={event => state.change({ ...draft, title: event.target.value })}/></label>
      <div className="flex flex-wrap gap-4">
        <label className="min-w-0 max-w-full">Timeline sample rate<select className="block w-full bg-surface p-2" value={draft.sample_rate_hz} onChange={event => state.change({ ...draft, sample_rate_hz: Number(event.target.value) as 44100 | 48000 })}><option value="44100">44100 Hz</option><option value="48000">48000 Hz</option></select></label>
        <label className="max-w-full">Master volume<input className="block w-24 max-w-full bg-surface p-2" type="number" min="0" max="1" step="0.01" value={draft.master_volume} onChange={event => state.change({ ...draft, master_volume: Number(event.target.value) })}/></label>
        <label><input type="checkbox" checked={draft.loop} onChange={event => state.change({ ...draft, loop: event.target.checked })}/> Loop timeline</label>
      </div>
      <p className="text-sm text-muted">{total} frames · {(total / draft.sample_rate_hz).toFixed(3)} s. Changing the sample rate preserves authored frame counts. Use scene buttons and move controls with the keyboard.</p>
      <section aria-label="Carrier lane"><h3>Carrier lane</h3>
        <ol className="mt-2 flex flex-wrap gap-2">{draft.scenes.map((scene, sceneIndex) => {
          const start = offsets[sceneIndex], end = start + scene.duration_frames;
          return <li key={scene.id} className="max-w-full"><button type="button" aria-pressed={scene.id === selected.id} className="max-w-full break-words rounded border border-border p-3 text-left" onClick={() => { setSelectedId(scene.id); setSelectedFrame(start); }}>
            {scene.label} · {scene.body.type}<br/>{start}–{end} frames{scene.muted ? " · muted" : ""}{scene.solo ? " · solo" : ""}
          </button></li>;
        })}</ol>
        <div className="mt-3 flex flex-wrap gap-3">
          <button type="button" disabled={draft.scenes.length >= 64} onClick={() => { const next = newTimelineScene(draft.sample_rate_hz); state.change({ ...draft, scenes: [...draft.scenes, next] }); setSelectedId(next.id); }}>Add scene</button>
          <button type="button" disabled={draft.scenes.length >= 64} onClick={() => { const copy = { ...structuredClone(selected), id: crypto.randomUUID(), label: "Copy of " + selected.label }; const scenes = [...draft.scenes]; scenes.splice(index + 1, 0, copy); state.change({ ...draft, scenes }); setSelectedId(copy.id); }}>Duplicate scene</button>
          <button type="button" disabled={index === 0} onClick={() => move(-1)}>Move scene earlier</button>
          <button type="button" disabled={index === draft.scenes.length - 1} onClick={() => move(1)}>Move scene later</button>
          <button type="button" disabled={draft.scenes.length === 1} onClick={() => state.change({ ...draft, scenes: draft.scenes.filter(scene => scene.id !== selected.id) })}>Remove scene</button>
        </div>
      </section>
      <TimelineSceneEditor scene={selected} rate={draft.sample_rate_hz} onChange={sceneChange}/>
      <section aria-label="Ambient lane"><h3>Ambient lane</h3><p>Unavailable — ambient qualification is still pending.</p></section>
      <section aria-label="Visual lane"><h3>Visual lane</h3><p>Unavailable — visual timeline integration is still pending.</p></section>
      <section aria-label="Annotation lane"><h3>Annotations</h3>
        {draft.markers.map(marker => <div key={marker.id} className="mt-2 flex flex-wrap gap-2">
          <label className="min-w-0 w-full">Annotation text<input className="block w-full bg-surface p-2" value={marker.label} onChange={event => state.change({ ...draft, markers: draft.markers.map(item => item.id === marker.id ? { ...item, label: event.target.value } : item) })}/></label>
          <label className="min-w-0 w-full">Annotation frame<input className="block w-36 max-w-full bg-surface p-2" type="number" min="0" max={total} step="1" value={marker.frame} onChange={event => state.change({ ...draft, markers: draft.markers.map(item => item.id === marker.id ? { ...item, frame: Number(event.target.value) } : item) })}/></label>
          <button type="button" onClick={() => state.change({ ...draft, markers: draft.markers.filter(item => item.id !== marker.id) })}>Remove annotation</button>
        </div>)}
        <button type="button" disabled={draft.markers.length >= 128 || inspectedFrame === null} className="mt-2 underline" onClick={inspectedFrame === null ? undefined : () => state.change({ ...draft, markers: [...draft.markers, { id: crypto.randomUUID(), frame: inspectedFrame, label: "New annotation" }] })}>Add annotation at inspected frame</button>
      </section>
    </fieldset>
    <section aria-label="Frame inspector" className="break-all mt-4 rounded border border-border p-3">
      <label>Inspect frame<input className="block w-40 max-w-full bg-surface p-2" type="number" min="0" max={Math.max(0, total - 1)} step="1" value={selectedFrame} onChange={event => setSelectedFrame(Number(event.target.value))}/></label>
      {inspectedFrame === null && <p role="alert">Inspect a whole frame inside the timeline.</p>}
      {inspection && <><p>Scene {inspection.scene.label} · local frame {inspection.sceneFrame} · automation gain {inspection.gain.toFixed(6)} · master gain {draft.master_volume}</p>
        <p>Carrier {JSON.stringify(inspection.scene.body)} · phase {inspection.phase ? JSON.stringify(inspection.phase) : "noise has no oscillator phase"}</p>
        <p>{ready ? "Inspecting saved revision" : "Inspecting current draft"}{state.committed ? ` · latest stored revision ${state.committed.revision} · ${state.committed.sha256}` : " · never saved"}</p><p>{inspection.qualification} · stereo identity route · renderer {inspection.renderer} · no external source version</p></>}
    </section>
    <p role="status" className="mt-4">{ready ? `Saved · revision ${state.committed!.revision}` : state.phase === "saving" ? "Saving timeline…" : state.phase === "conflict" ? "Conflict — reload or keep your draft" : "Unsaved timeline changes"}</p>
    {(validation || state.error) && <p role="alert">{validation || state.error}</p>}
    <div className="mt-3 flex flex-wrap gap-3">
      <button type="button" disabled={busy || !!validation || state.phase === "saving" || state.phase === "conflict"} onClick={() => void state.save()}>Save timeline</button>
      <button type="button" disabled={busy || !state.canUndo} onClick={state.undo}>Undo timeline edit</button>
      {state.committed && <>
        <button type="button" disabled={busy || !ready} onClick={() => onExport(state.committed!)}>Export project</button>
        <button type="button" disabled={busy || !ready} onClick={() => onDuplicate(state.committed!)}>Duplicate project</button>
        <button type="button" disabled={busy || state.phase === "saving"} onClick={() => onDelete(state.committed!)}>Delete project</button>
        <button type="button" disabled={busy || state.phase === "saving"} onClick={() => onReload(state.committed!)}>Reload saved project</button>
      </>}
    </div>
    <TimelinePreview revision={state.committed} draft={draft} selectedFrame={inspectedFrame} owner={owner}
      onEditScene={sceneId => { setSelectedId(sceneId); scope.current?.querySelector<HTMLInputElement>('[aria-label="Selected scene"] input')?.focus(); }}/>
    <StudioExportPanel owner={owner} revision={state.committed} disabled={!ready||busy}/>
  </section>;
}
