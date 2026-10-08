// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — StudioProjectEditor
"use client";
import { useCallback, useEffect, useState } from "react";
import { defaultParams, GENERATORS } from "@/lib/generators";
import type { StudioParameter, StudioProjectContent, StudioProjectRevision } from "@/lib/studio-projects";
import { loadGeneratorConstraints, validateStudioParameters, type GeneratorConstraints } from "@/lib/studio-request";
import { GeneratorParameters } from "./GeneratorParameters";
import { useStudioProject, type StudioSavePhase } from "./useStudioProject";
import { StudioSourceReferences } from "./StudioSourceReferences";
import { StudioRevisionAudio } from "./StudioRevisionAudio";
import { StudioExportPanel } from "./StudioExportPanel";

function parseCoordinates(text: string): StudioParameter | undefined {
  if (!text.trim()) return undefined;
  const fields=text.split(",");
  const values=fields.map(Number);
  if(fields.length!==3 || fields.some(field=>!field.trim()) || values.some(value=>!Number.isFinite(value) || (Number.isInteger(value)&&!Number.isSafeInteger(value))))return text;
  return [values[0],values[1],values[2]];
}

function validateCoordinates(content: StudioProjectContent): string | null {
  const value=content.settings.parameters.initial_state;
  return value!==undefined&&!Array.isArray(value)?"Enter three finite coordinates separated by commas, or leave the initial state empty.":null;
}

/** Edit a mounted project without resetting newer drafts when an older save finishes. */
export function StudioProjectEditor({ initial, onSaved, onPhase, onExport, onDuplicate, onDelete, onReload, busy, owner }: {
  owner?:string;
  initial:StudioProjectRevision|null;
  onSaved:(revision:StudioProjectRevision)=>void;
  onPhase:(phase:StudioSavePhase)=>void;
  onExport:(revision:StudioProjectRevision)=>void;
  onDuplicate:(revision:StudioProjectRevision)=>void;
  onDelete:(revision:StudioProjectRevision)=>void;
  onReload:(revision:StudioProjectRevision)=>void;
  busy:boolean;
}) {
  const empty:StudioProjectContent={schema_version:"fluctara.studio-project.v1",title:"Untitled project",settings:{generator_schema:"audio-generators.v1",generator:GENERATORS[0].endpoint,parameters:{...defaultParams(GENERATORS[0]),duration_s:30,sample_rate:44100,bit_depth:16}},source_refs:[]};
  const [coordinateDraft,setCoordinateDraft]=useState<string|null>(null);
  const [constraints,setConstraints]=useState<GeneratorConstraints|null>(null);
  const [schemaError,setSchemaError]=useState<string|null>(null);
  const [schemaRevision,setSchemaRevision]=useState(0);
  useEffect(()=>{
    const request=new AbortController();
    void loadGeneratorConstraints(request.signal).then(value=>{
      if(!request.signal.aborted){setConstraints(value);setSchemaError(null);}
    }).catch((failure:unknown)=>{
      if(!request.signal.aborted)setSchemaError(failure instanceof Error?failure.message:"Generator settings are unavailable.");
    });
    return ()=>request.abort();
  },[schemaRevision]);
  const validate=useCallback((content:StudioProjectContent):string|null=>{
    const coordinates=validateCoordinates(content);
    if(coordinates)return coordinates;
    if(!constraints)return "Load generator settings before saving. Your draft is retained.";
    const selected=GENERATORS.find(value=>value.endpoint===content.settings.generator);
    /* v8 ignore if -- @preserve drafts start from parsed revisions (parseStudioProjectRevision refuses unknown generators) and the generator select offers only GENERATORS. */
    if(!selected)return "Unsupported generator.";
    const scalars:Record<string,number|string>={};
    for(const [key,value] of Object.entries(content.settings.parameters)){
      if(typeof value==="number"||typeof value==="string")scalars[key]=value;
    }
    try{validateStudioParameters(selected,scalars,constraints);return null;}
    catch(failure){
      /* v8 ignore if -- @preserve validateStudioParameters throws only Error instances with a user-facing message. */
      if(!(failure instanceof Error))return "Invalid generator settings.";
      return failure.message;
    }
  },[constraints]);
  const state=useStudioProject(initial?.content??empty,initial,validate);
  const generator=GENERATORS.find(value=>value.endpoint===state.draft.settings.generator)!;
  useEffect(()=>onPhase(state.phase),[state.phase,onPhase]);
  useEffect(()=>{if(state.committed)onSaved(state.committed);},[state.committed,onSaved]);
  const parameter=(key:string,value:string,numeric=true)=>state.change({...state.draft,settings:{...state.draft.settings,parameters:{...state.draft.settings.parameters,[key]:numeric&&value.trim()!==""?Number(value):value}}});
  const scalarValues:Record<string,number|string>={};
  for(const [key,value] of Object.entries(state.draft.settings.parameters)) {
    if(typeof value==="number"||typeof value==="string")scalarValues[key]=value;
  }
  const initialState=state.draft.settings.parameters.initial_state;
  const coordinateText=Array.isArray(initialState)?initialState.join(", "):initialState===undefined?"":String(initialState);
  const ready=state.phase==="saved" && !!state.committed;
  return <section className="mt-6 rounded-xl border border-border p-4" aria-label="Project editor">
    {schemaError?<p role="alert">{schemaError} <button type="button" className="underline" onClick={()=>{setSchemaError(null);setSchemaRevision(value=>value+1);}}>Retry settings</button></p>:!constraints?<p>Loading generator settings…</p>:null}
    <fieldset disabled={busy} className="min-w-0">
    <label className="block">Project title<input className="mt-1 block w-full rounded border border-border bg-surface p-2" value={state.draft.title} onChange={event=>state.change({...state.draft,title:event.target.value})}/></label>
    <label className="mt-4 block">Generator<select className="mt-1 block w-full min-w-0 max-w-full bg-surface p-2" value={generator.endpoint} onChange={event=>{
      setCoordinateDraft(null);
      const next=GENERATORS.find(value=>value.endpoint===event.target.value)!;
      const {duration_s,sample_rate,bit_depth}=state.draft.settings.parameters;
      state.change({...state.draft,settings:{...state.draft.settings,generator:next.endpoint,parameters:{...defaultParams(next),duration_s,sample_rate,bit_depth}}});
    }}>{GENERATORS.map(value=><option key={value.id} value={value.endpoint}>{value.label}</option>)}</select></label>
    <GeneratorParameters generator={generator} values={scalarValues} constraints={constraints?.[generator.endpoint]} onChange={(key,value)=>parameter(key,value,generator.params.find(p=>p.key===key)?.kind!=="select")}/>
    {generator.endpoint==="chaos" && <label className="mt-3 block">Initial state (x, y, z)
      <input className="mt-1 block w-full rounded border border-border bg-surface p-2" aria-label="Initial state (x, y, z)" value={coordinateDraft??coordinateText} onBlur={()=>setCoordinateDraft(null)} aria-invalid={!!validateCoordinates(state.draft)} onChange={event=>{
        setCoordinateDraft(event.target.value);
        const parameters={...state.draft.settings.parameters};const parsed=parseCoordinates(event.target.value);
        if(parsed===undefined)delete parameters.initial_state;else parameters.initial_state=parsed;
        state.change({...state.draft,settings:{...state.draft.settings,parameters}});
      }}/>
      <span className="text-sm text-muted">Three comma-separated coordinates. Empty uses the generator’s default initial state.</span>
    </label>}
    <div className="mt-4 grid gap-3 sm:grid-cols-3">{[["duration_s","Duration (s)"],["sample_rate","Sample rate (Hz)"],["bit_depth","Bit depth"]].map(([key,label])=><label key={key}>{label}<input className="mt-1 block w-full rounded border border-border bg-surface p-2" type="number" min={constraints?.[generator.endpoint]?.[key]?.minimum} max={constraints?.[generator.endpoint]?.[key]?.maximum} step={constraints?.[generator.endpoint]?.[key]?.type==="integer"?1:"any"} value={scalarValues[key]??""} onChange={event=>parameter(key,event.target.value)}/></label>)}</div>
    </fieldset>
    <p role="status" className="mt-4">{state.phase==="saved"?`Saved · revision ${state.committed?.revision}`:state.phase==="saving"?"Saving…":state.phase==="offline"?"Offline — draft retained in this page":state.phase==="conflict"?"Conflict — reload or keep your draft":state.phase==="error"?"Save failed — draft retained": "Unsaved changes"}</p>
    {state.error && <p role="alert" className="text-red-400">{state.error}</p>}
    <div className="mt-3 flex flex-wrap gap-3">
      <button type="button" disabled={busy||!constraints||state.phase==="saving"||state.phase==="conflict"} onClick={()=>void state.save()} className="rounded border border-border px-3 py-2">{state.phase==="error"||state.phase==="offline"?"Retry save":"Save project"}</button>
      <button type="button" disabled={busy||!state.canUndo} onClick={()=>{setCoordinateDraft(null);state.undo();}} className="underline">Undo edit</button>
      {state.committed && <>
        <button type="button" disabled={busy||!ready} onClick={()=>onExport(state.committed!)} className="underline">Export project</button>
        <button type="button" disabled={busy||!ready} onClick={()=>onDuplicate(state.committed!)} className="underline">Duplicate project</button>
        <button type="button" disabled={busy||state.phase==="saving"} onClick={()=>onDelete(state.committed!)} className="underline">Delete project</button>
        <button type="button" disabled={busy||state.phase==="saving"} onClick={()=>onReload(state.committed!)} className="underline">Reload saved project</button>
      </>}
    </div>
    <StudioSourceReferences references={state.draft.source_refs}/>
    <StudioRevisionAudio owner={owner} revision={state.committed} disabled={!ready||state.draft.source_refs.length>0}/>
    <StudioExportPanel owner={owner} revision={state.committed} disabled={!ready||busy}/>
  </section>;
}
