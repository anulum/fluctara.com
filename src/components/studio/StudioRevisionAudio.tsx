// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — StudioRevisionAudio
"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { AudioGeneration } from "@/lib/audio-generation";
import { renderProgressMessage } from "@/lib/audio-render-queue";
import { GENERATORS } from "@/lib/generators";
import { inspectStudioAudio, type RenderedAudio, type StudioRequest } from "@/lib/studio-request";
import type { StudioProjectRevision } from "@/lib/studio-projects";
import { RenderResult } from "./RenderResult";

/** Render exactly the supplied committed revision and retain its original provenance. */
export function StudioRevisionAudio({ revision, disabled, owner }: { owner?: string; revision: StudioProjectRevision | null; disabled: boolean }) {
  const generation = useMemo(() => new AudioGeneration(owner), [owner]);
  useEffect(() => () => generation.cancel(), [generation]);
  const pending = useRef<AbortController | null>(null);
  const url = useRef<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [progress, setProgress] = useState<string | null>(null);
  const [result, setResult] = useState<{src:string;request:StudioRequest;audio:RenderedAudio;title:string} | null>(null);
  useEffect(()=>()=>{pending.current?.abort();if(url.current) URL.revokeObjectURL(url.current);},[]);
  const render = async()=>{
    /* v8 ignore if -- @preserve the Generate button is disabled without a revision, when disabled, and while a render is pending. */
    if(!revision || disabled || pending.current) return;
    const controller=new AbortController();pending.current=controller;setBusy(true);setError(null);setProgress(null);
    const saved=structuredClone(revision);
    try {
      const generator=GENERATORS.find(value=>value.endpoint===saved.content.settings.generator);
      /* v8 ignore if -- @preserve committed revisions are parsed by parseStudioProjectRevision, which refuses unknown generators. */
      if(!generator) throw new Error("This generator is unavailable.");
      const body=Object.fromEntries(Object.keys(saved.content.settings.parameters).sort().map(key=>[key,saved.content.settings.parameters[key]]));
      const hash=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(JSON.stringify({endpoint:generator.endpoint,body})));
      controller.signal.throwIfAborted();
      const digest=Array.from(new Uint8Array(hash),byte=>byte.toString(16).padStart(2,"0")).join("");
      const request:StudioRequest={revision:saved.revision,generator:generator.label,endpoint:generator.endpoint,body,digest};
      const blob=await generation.generate(request.endpoint,request.body,controller.signal,(update)=>{if(!controller.signal.aborted)setProgress(renderProgressMessage(update));});
      controller.signal.throwIfAborted();
      const audio=await inspectStudioAudio(blob,request);controller.signal.throwIfAborted();
      const src=URL.createObjectURL(blob);if(url.current)URL.revokeObjectURL(url.current);url.current=src;
      setResult({src,request,audio,title:saved.content.title});
    }catch(failure){if(!controller.signal.aborted)setError(failure instanceof Error?failure.message:"Render failed.");}
    finally {if(pending.current===controller){pending.current=null;if(!controller.signal.aborted){setBusy(false);setProgress(null);}}}
  };
  return <section className="mt-6">
    <button type="button" disabled={disabled || !revision || busy} onClick={()=>void render()} className="rounded-lg border border-border px-4 py-2 disabled:opacity-50">{busy?"Generating saved revision…":"Generate saved revision"}</button>
    {busy && <button type="button" className="ml-3 underline" onClick={()=>{pending.current?.abort();pending.current=null;setBusy(false);}}>Stop waiting</button>}
    {busy && progress && <p role="status">{progress}</p>}
    {error && <p role="alert">{error}</p>}
    {result && <><p className="mt-3">Rendered project: {result.title}</p><RenderResult src={result.src} request={result.request} audio={result.audio}/></>}
  </section>;
}
