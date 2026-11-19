// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Account-scoped Studio render lifecycle
"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { AudioGeneration } from "@/lib/audio-generation";
import { renderProgressMessage } from "@/lib/audio-render-queue";
import { GENERATORS, QUALITY_PRESETS, defaultParams, type Quality } from "@/lib/generators";
import { inspectStudioAudio, loadGeneratorConstraints, prepareStudioRequest,
  type GeneratorConstraints, type RenderedAudio, type StudioRequest } from "@/lib/studio-request";
import { iafRateField, iafStudioValue, type IafAnchor } from "@/lib/calibration-iaf";
import { calibrationMessages } from "@/lib/calibration-messages";
import { GeneratorParameters } from "./GeneratorParameters";
import { RenderResult } from "./RenderResult";

/**
 * Own one account's draft and cancellable render; late responses have no UI or URL effects.
 * With the passport's alpha frequency, a button offers it as the beat or pulse rate; nothing
 * is filled in without that press.
 */
export function StudioWorkspace({ owner, iaf = null }: {
  /** Account whose draft and renders this is. */ owner?: string;
  /** The passport's alpha frequency, when one was measured or entered. */ iaf?: IafAnchor | null;
} = {}) {
  const generation = useMemo(() => new AudioGeneration(owner), [owner]);
  useEffect(() => () => generation.cancel(), [generation]);
  const [generator, setGenerator] = useState(GENERATORS[0]);
  const [values, setValues] = useState(() => defaultParams(GENERATORS[0]));
  const [duration, setDuration] = useState("30");
  const [quality, setQuality] = useState<Quality>(QUALITY_PRESETS[0]);
  const [constraints, setConstraints] = useState<GeneratorConstraints | null>(null);
  const [schemaError, setSchemaError] = useState<string | null>(null);
  const [schemaRevision, retrySchema] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState("");
  const [pending, setPending] = useState(false);
  const [result, setResult] = useState<{ src: string; request: StudioRequest; audio: RenderedAudio } | null>(null);
  const controller = useRef<AbortController | null>(null);
  const revision = useRef(0);
  const url = useRef<string | null>(null);
  const iafField = iaf === null ? null : iafRateField(generator.id);

  useEffect(() => {
    const request = new AbortController();
    void loadGeneratorConstraints(request.signal).then((value) => {
      if (!request.signal.aborted) { setConstraints(value); setSchemaError(null); }
    }).catch((failure: unknown) => {
      if (!request.signal.aborted) setSchemaError(failure instanceof Error ? failure.message : "Generator settings are unavailable.");
    });
    return () => request.abort();
  }, [schemaRevision]);

  useEffect(() => () => {
    controller.current?.abort();
    controller.current = null;
    if (url.current) URL.revokeObjectURL(url.current);
  }, []);

  const generate = async () => {
    if (controller.current || !constraints) return;
    const attempt = new AbortController();
    controller.current = attempt;
    setPending(true); setError(null); setStatus("Preparing render…");
    try {
      const request = await prepareStudioRequest(generator, values, duration, quality, constraints, ++revision.current);
      if (attempt.signal.aborted) return;
      setStatus(`Rendering ${request.generator} · revision ${request.revision}…`);
      const blob = await generation.generate(request.endpoint, request.body, attempt.signal, (progress) => {
        if (!attempt.signal.aborted) setStatus(`${renderProgressMessage(progress)} · ${request.generator} · revision ${request.revision}`);
      });
      /* v8 ignore if -- @preserve AudioGeneration.generate rechecks the aborted signal before returning, and cancellation comes from a click or unmount task that cannot run between its return and this continuation. */
      if (attempt.signal.aborted) return;
      const audio = await inspectStudioAudio(blob, request);
      if (attempt.signal.aborted) return;
      const next = URL.createObjectURL(blob);
      const previous = url.current;
      url.current = next;
      setResult({ src: next, request, audio });
      if (previous) URL.revokeObjectURL(previous);
      setStatus(`Ready: ${request.generator} · revision ${request.revision}. Press Play to listen.`);
    } catch (failure) {
      if (!attempt.signal.aborted) {
        setError(failure instanceof Error ? failure.message : "Generation failed.");
        setStatus("Generation failed. Check settings and try Generate again.");
      }
    } finally {
      if (controller.current === attempt) { controller.current = null; setPending(false); }
    }
  };

  return <>
    {schemaError ? <div role="alert" className="mt-4 text-sm text-red-400">{schemaError} <button type="button"
      className="underline" onClick={() => { setSchemaError(null); retrySchema((value) => value + 1); }}>Retry settings</button></div>
      : !constraints && <p role="status" className="mt-4 text-sm text-muted">Loading generator settings…</p>}
    <form noValidate onSubmit={(event) => { event.preventDefault(); void generate(); }}>
      <div className="mt-6 flex flex-wrap gap-2" role="group" aria-label="Generator">
        {GENERATORS.map((value) => <button type="button" key={value.id} aria-pressed={generator.id === value.id}
          onClick={() => { setGenerator(value); setValues(defaultParams(value)); setError(null); }}
          className={`rounded-lg border px-3 py-1.5 text-sm ${generator.id === value.id ? "border-accent bg-surface-2 text-foreground" : "border-border bg-surface text-muted"}`}>{value.label}</button>)}
      </div>
      <p className="mt-3 text-sm text-muted">{generator.description}</p>
      <GeneratorParameters generator={generator} values={values} constraints={constraints?.[generator.endpoint]}
        onChange={(key, value) => setValues((previous) => ({ ...previous, [key]: value }))} />
      {iaf !== null && iafField !== null && (
        <button type="button" className="mt-3 inline-flex min-h-11 items-center text-sm text-accent underline"
          onClick={() => setValues((previous) => ({ ...previous, [iafField]: iafStudioValue(iaf.hz) }))}>
          Use my alpha frequency ({iaf.hz.toFixed(2)} Hz, {calibrationMessages("en").provenance[iaf.provenance]})
        </button>
      )}
      <div className="mt-6 grid gap-4 sm:grid-cols-2">
        <label className="flex min-w-0 flex-col gap-1 text-sm"><span className="text-muted">Duration (s)</span>
          <input type="number" required value={duration} step="any" min={constraints?.[generator.endpoint].duration_s.minimum}
            max={constraints?.[generator.endpoint].duration_s.maximum} onChange={(event) => setDuration(event.target.value)}
            className="min-w-0 w-full rounded-lg border border-border bg-surface px-3 py-1.5 text-foreground" /></label>
        <label className="flex min-w-0 flex-col gap-1 text-sm"><span className="text-muted">Quality</span>
          <select value={quality.label} onChange={(event) => { const value = QUALITY_PRESETS.find((q) => q.label === event.target.value);
            /* v8 ignore else -- @preserve the select offers only QUALITY_PRESETS labels. */
            if (value) setQuality(value); }}
            className="min-w-0 w-full rounded-lg border border-border bg-surface px-3 py-1.5 text-foreground">
            {QUALITY_PRESETS.map((value) => <option key={value.label} value={value.label}>{value.label} · {value.sample_rate / 1000} kHz / {value.bit_depth}-bit</option>)}
          </select></label>
      </div>
      <p className="mt-4 text-sm text-muted">Requested: {duration || "—"} s · {quality.sample_rate} Hz · {quality.bit_depth}-bit</p>
      {error && <p role="alert" className="mt-4 text-sm text-red-400">{error}</p>}
      <p role="status" className="mt-3 text-sm text-muted">{status}</p>
      <div className="mt-5 flex gap-3">
        <button type="submit" disabled={pending || !constraints} className="rounded-full bg-gradient-to-r from-accent to-accent-2 px-6 py-2.5 text-white disabled:opacity-50">{pending ? "Generating…" : "Generate"}</button>
        {pending && <button type="button" className="rounded-full border border-border px-4" onClick={() => {
          controller.current?.abort(); controller.current = null; setPending(false);
          setStatus("Stopped waiting. The server may still finish rendering; its response will be discarded.");
        }}>Cancel request</button>}
      </div>
    </form>
    {result && <RenderResult {...result} />}
  </>;
}
