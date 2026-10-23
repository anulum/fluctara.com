// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — StudioProjectLibrary
"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { parsePortableStudioProject, StudioProjectRefusal, studioProjectMessage, studioProjects, type StudioProjectRevision, type StudioDocument } from "@/lib/studio-projects";
import { TimelineEditor } from "./TimelineEditor";
import { StudioProjectEditor } from "./StudioProjectEditor";
import type { StudioSavePhase } from "./useStudioProject";

/** Account-mounted library with explicit project switching and immutable operation retry keys. */
export function StudioProjectLibrary({ onDirty, owner }: { owner?: string; onDirty: (dirty: boolean) => void }) {
  const [items,setItems]=useState<StudioProjectRevision<StudioDocument>[]>([]);
  const [selected,setSelected]=useState<{revision:StudioProjectRevision<StudioDocument>|null;key:number;timeline?:boolean}|null>(null);
  const [phase,setPhase]=useState<StudioSavePhase>("saved");
  const [error,setError]=useState<string|null>(null);
  const [busy,setBusy]=useState(false);
  const [reload,setReload]=useState(0);
  const [nextCursor,setNextCursor]=useState<string|null>(null);
  const sequence=useRef(0);
  const catalogueEpoch=useRef(0);
  useEffect(()=>{onDirty(phase!=="saved"&&!!selected);},[phase,selected,onDirty]);
  useEffect(()=>()=>onDirty(false),[onDirty]);
  const controller=useRef<AbortController|null>(null);
  const intents=useRef(new Map<string,string>());
  useEffect(()=>{
    const request=new AbortController();
    const epoch=++catalogueEpoch.current;
    void studioProjects.list(request.signal).then(rows=>{if(!request.signal.aborted&&epoch===catalogueEpoch.current){setItems(rows);setNextCursor(rows.length===50?rows[rows.length-1].project_id:null);setError(null);}})
      .catch(failure=>{if(!request.signal.aborted&&epoch===catalogueEpoch.current)setError(studioProjectMessage(failure,"Could not load projects."));});
    return ()=>request.abort();
  },[reload]);
  useEffect(()=>()=>controller.current?.abort(),[]);
  const saved=useCallback((row:StudioProjectRevision<StudioDocument>)=>{catalogueEpoch.current+=1;setItems(previous=>[row,...previous.filter(value=>value.project_id!==row.project_id)]);},[]);
  const mayLeave=()=>phase==="saved"||!selected||window.confirm("Discard unsaved changes in this page?");
  // Every perform entry point is a control disabled while busy, and busy is set in the same
  // handler that sets controller.current, so the re-entry guard and ref-identity check below
  // are defence in depth that the rendered UI cannot reach.
  const perform=async(identity:string|(()=>Promise<string>),action:(key:string,signal:AbortSignal)=>Promise<void>)=>{
    /* v8 ignore if -- @preserve all operation controls are disabled while an operation runs. */
    if(controller.current)return;
    const request=new AbortController();controller.current=request;setBusy(true);setError(null);
    try{
      const id=typeof identity==="string"?identity:await identity();
      request.signal.throwIfAborted();
      const key=intents.current.get(id)??crypto.randomUUID();intents.current.set(id,key);
      await action(key,request.signal);intents.current.delete(id);
    }
    catch(failure){if(!request.signal.aborted)setError(studioProjectMessage(failure,"Project operation failed."));}
    finally{
      /* v8 ignore else -- @preserve no other operation can start while this one is unsettled. */
      if(controller.current===request){controller.current=null;if(!request.signal.aborted)setBusy(false);}
    }
  };
  const loadMore=(cursor:string)=>{
    const epoch=catalogueEpoch.current;
    void perform("page:"+cursor,async(_key,signal)=>{
      const rows=await studioProjects.list(signal,cursor);signal.throwIfAborted();
      if(epoch!==catalogueEpoch.current)return;
      setItems(previous=>[...previous,...rows.filter(row=>!previous.some(item=>item.project_id===row.project_id))]);
      setNextCursor(rows.length===50?rows[rows.length-1].project_id:null);
    });
  };
  const open=(row:StudioProjectRevision<StudioDocument>)=>{
    if(!mayLeave())return;
    void perform("open:"+row.project_id,async(_key,signal)=>{
      const current=await studioProjects.read(row.project_id,signal);signal.throwIfAborted();
      setSelected({revision:current,key:++sequence.current});setPhase("saved");
    });
  };
  const exportProject=(row:StudioProjectRevision<StudioDocument>)=>void perform("export:"+row.project_id+":"+row.revision,async(_key,signal)=>{
    const portable=await studioProjects.export(row,signal);signal.throwIfAborted();
    const url=URL.createObjectURL(new Blob([JSON.stringify(portable,null,2)],{type:"application/json"}));
    const anchor=document.createElement("a");anchor.href=url;anchor.download=`${row.project_id}-r${row.revision}.json`;anchor.click();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
  });
  const duplicate=(row:StudioProjectRevision<StudioDocument>)=>void perform("duplicate:"+row.project_id+":"+row.revision,async(key,signal)=>{
    const portable=await studioProjects.export(row,signal);
    const copy=await studioProjects.import(portable,key,signal);signal.throwIfAborted();saved(copy);
    setSelected({revision:copy,key:++sequence.current});setPhase("saved");
  });
  const remove=(row:StudioProjectRevision<StudioDocument>)=>{
    if(!window.confirm(`Delete “${row.content.title}” and all its saved revisions?`))return;
    void perform("delete:"+row.project_id+":"+row.revision,async(key,signal)=>{
      await studioProjects.delete(row,key,signal);signal.throwIfAborted();
      catalogueEpoch.current+=1;setSelected(null);setPhase("saved");setItems(previous=>previous.filter(value=>value.project_id!==row.project_id));
    });
  };
  return <section aria-label="Saved projects" className="mt-6">
    <div className="flex flex-wrap items-center gap-4">
      <button type="button" disabled={busy||phase==="saving"} className="rounded border border-border px-3 py-2" onClick={()=>{if(mayLeave()){setSelected({revision:null,key:++sequence.current});setPhase("new");}}}>New project</button>
      <button type="button" disabled={busy||phase==="saving"} className="rounded border border-border px-3 py-2" onClick={()=>{if(mayLeave()){setSelected({revision:null,key:++sequence.current,timeline:true});setPhase("new");}}}>New timeline</button>
      <button type="button" disabled={busy} className="underline" onClick={()=>setReload(value=>value+1)}>Refresh projects</button>
      <label className="min-w-0 max-w-full text-sm">Import project<input className="block w-full max-w-full" type="file" accept=".json,application/json" disabled={busy||phase==="saving"} onChange={event=>{
        const file=event.target.files?.[0];event.target.value="";if(!file||controller.current||!mayLeave())return;
        const document=(async()=>{
          if(file.size>300000)throw new StudioProjectRefusal("Project file is too large.");
          return parsePortableStudioProject(JSON.parse(await file.text()));
        })();
        void perform(async()=>"import:"+(await document).sha256,async(key,signal)=>{
          const portable=await document;signal.throwIfAborted();
          const imported=await studioProjects.import(portable,key,signal);signal.throwIfAborted();saved(imported);
          setSelected({revision:imported,key:++sequence.current});setPhase("saved");
        });
      }}/></label>
    </div>
    {busy&&<p role="status">Working…</p>}{error&&<p role="alert" className="mt-3 text-red-400">{error}</p>}
    <ul className="mt-4 space-y-2 break-words">{items.map(row=><li key={row.project_id}><button type="button" disabled={busy||phase==="saving"} className="max-w-full text-accent underline" onClick={()=>open(row)}>{row.content.title} · revision {row.revision}</button></li>)}</ul>
    {nextCursor&&<button type="button" disabled={busy} className="mt-3 underline" onClick={()=>loadMore(nextCursor)}>Load more projects</button>}
    {!items.length&&<p className="mt-4 text-sm text-muted">No saved projects loaded. Create one or import a project file.</p>}
    {selected && (selected.timeline || selected.revision?.content.schema_version === "fluctara.studio-project.v2")
      ? <TimelineEditor owner={owner} key={selected.key} initial={selected.revision?.content.schema_version === "fluctara.studio-project.v2" ? {...selected.revision, content:selected.revision.content} : null} onSaved={saved} onPhase={setPhase} onReload={open} onExport={exportProject} onDuplicate={duplicate} onDelete={remove} busy={busy}/>
      : selected && <StudioProjectEditor owner={owner} key={selected.key} initial={selected.revision?.content.schema_version === "fluctara.studio-project.v1" ? {...selected.revision,content:selected.revision.content} : null} onSaved={saved} onPhase={setPhase} onReload={open} onExport={exportProject} onDuplicate={duplicate} onDelete={remove} busy={busy}/>}

  </section>;
}
