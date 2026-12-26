// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Account-scoped complete cymatics workspace
import { useCallback, useEffect, useRef, useState } from "react";
import { planRefused } from "@/lib/api";
import { sameControls } from "@/lib/cymatics/admission";
import { cymaticsApi, importImage } from "@/lib/cymatics/client";
import { defaultControls, type ImageControls, type ImageOutput } from "@/lib/cymatics/contracts";
import type { Catalogue } from "@/lib/cymatics/catalogue";
import type { Messages } from "@/lib/cymatics/messages";
import { StudyForm } from "./StudyForm";
import { Result } from "./Result";
import { AudioFollow } from "./AudioFollow";

/** Operations after whose failure the state of the saved controls is unknown. */
const STORING: ReadonlySet<string> = new Set(["save", "remove", "load"]);

type Saved = "unknown" | "absent" | "saved" | "removed";
type Operation = "initial" | "render" | "save" | "load" | "remove" | "import";
type Request = { kind: "save"; image: ImageControls } | { kind: "import"; file: File } | { kind: "render" } | { kind: "load" } | { kind: "remove" };

function changed(output: ImageOutput | null, value: ImageControls): boolean {
  if (!output) return false;
  try { return !sameControls(output.controls, value); } catch { return true; }
}

/** Own the full study lifecycle, preserving displayed-result custody and uncertain write state. */
export function Workspace({ m }: { m: Messages }) {
  const [value, setValue] = useState(defaultControls);
  const valueRef = useRef(value);
  const [revision, setRevision] = useState(0);
  const [catalogue, setCatalogue] = useState<Catalogue | null>(null);
  const [output, setOutput] = useState<ImageOutput | null>(null);
  const [readyOutput, setReadyOutput] = useState<ImageOutput | null>(null);
  const [saved, setSaved] = useState<Saved>("unknown");
  const [operation, setOperation] = useState<Operation | null>("initial");
  const [failure, setFailure] = useState<"failed" | "planRequired" | null>(null);
  const [imported, setImported] = useState(false);
  const active = useRef<AbortController | null>(null);

  const replaceControls = useCallback((next: ImageControls) => {
    valueRef.current = next; setValue(next); setRevision((revision) => revision + 1);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    active.current = controller;
    void Promise.allSettled([cymaticsApi.catalogue(controller.signal), cymaticsApi.load(controller.signal)]).then(([choices, retained]) => {
      if (controller.signal.aborted || active.current !== controller) return;
      if (choices.status === "fulfilled") setCatalogue(choices.value);
      if (retained.status === "fulfilled") {
        setSaved(retained.value ? "saved" : "absent");
        if (retained.value) replaceControls(retained.value.image);
      }
      setFailure(choices.status === "rejected" || retained.status === "rejected" ? "failed" : null);
      active.current = null; setOperation(null);
    });
    return () => { controller.abort(); active.current?.abort(); active.current = null; };
  }, [replaceControls]);

  const cancel = () => {
    active.current?.abort(); active.current = null;
    if (operation === "save" || operation === "remove") setSaved("unknown");
    setOperation(null);
  };

  async function run(request: Request) {
    if (active.current) return;
    const { kind } = request;
    const controller = new AbortController(); active.current = controller;
    setOperation(kind); setFailure(null); setImported(false);
    try {
      if (request.kind === "render") {
        const result = await cymaticsApi.render(valueRef.current, controller.signal);
        controller.signal.throwIfAborted(); setOutput(result);
      } else if (request.kind === "save") {
        await cymaticsApi.save(request.image, controller.signal);
        controller.signal.throwIfAborted(); setSaved("saved");
      } else if (request.kind === "load") {
        const retained = await cymaticsApi.load(controller.signal);
        controller.signal.throwIfAborted();
        setSaved(retained ? "saved" : "absent");
        if (retained) replaceControls(retained.image);
      } else if (request.kind === "remove") {
        await cymaticsApi.remove(controller.signal);
        controller.signal.throwIfAborted(); setSaved("removed");
      } else {
        if (request.file.size > 8 * 1024 * 1024) throw new Error("Invalid cymatics replay file");
        const controls = importImage(await request.file.text());
        controller.signal.throwIfAborted(); replaceControls(controls); setImported(true);
      }
    } catch (error) {
      if (controller.signal.aborted) return;
      if (planRefused(error)) { setFailure("planRequired"); return; }
      setFailure("failed");
      if (STORING.has(kind)) setSaved("unknown");
    } finally {
      if (active.current === controller) { active.current = null; setOperation(null); }
    }
  }

  const saveImage = output === readyOutput && saved !== "unknown" ? output : null;
  const canRemove = saved === "saved";

  return <div className="space-y-6">
    {failure && <p role="alert" className="rounded-lg border border-border bg-surface p-4">{m[failure]}</p>}
    <div className="space-y-3 rounded-xl border border-border bg-surface p-5">
      <p role="status">{operation ? m.busy : m[saved]}</p>
      {imported && <p role="status">{m.imported}</p>}
      <div className="flex flex-wrap gap-3">
        <button className="min-h-11 rounded-lg border border-border px-4" disabled={!!operation} onClick={() => void run({ kind: "load" })}>{m.load}</button>
        <button className="min-h-11 rounded-lg border border-border px-4" disabled={!!operation || !saveImage} onClick={saveImage ? () => void run({ kind: "save", image: saveImage.controls }) : undefined}>{m.save}</button>
        <button className="min-h-11 rounded-lg border border-border px-4" disabled={!!operation || !canRemove} onClick={canRemove ? () => void run({ kind: "remove" }) : undefined}>{m.remove}</button>
      </div>
      <label className="grid gap-2 text-sm"><span>{m.import}</span><input className="min-h-11 max-w-full" type="file" accept="application/json,.json" disabled={!!operation} onChange={(event) => { const file = event.target.files?.[0]; if (file) void run({ kind: "import", file }); event.target.value = ""; }} /></label>
    </div>
    <StudyForm key={revision} revision={revision} value={value} change={(next) => { valueRef.current = next; setValue(next); setImported(false); }} catalogue={catalogue} m={m} busy={!!operation} render={() => void run({ kind: "render" })} cancel={cancel} />
    <Result output={output} m={m} edited={changed(output, value)} ready={setReadyOutput} />
    <AudioFollow base={value} receive={setOutput} m={m} disabled={!!operation} />
    {catalogue && <section className="space-y-4 rounded-xl border border-border bg-surface p-5" aria-label={m.media}>
      <h2 className="text-xl font-semibold">{m.media}</h2>
      <ul className="grid gap-3 sm:grid-cols-2">{catalogue.media.map((medium) => <li key={medium.id} className="rounded-lg border border-border p-4">
        <h3 className="font-medium">{m.medium[medium.id]} · {m.availability[medium.availability]}</h3><p className="mt-2 text-sm leading-6 text-muted">{m.mediumNote[medium.id]}</p>
        {medium.availability === "gallery_only" && <a href="/visuals" className="mt-2 inline-flex min-h-11 items-center text-accent underline">{m.gallery}</a>}
      </li>)}</ul>
    </section>}
  </div>;
}
