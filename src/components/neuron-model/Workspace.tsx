// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Account-lifetime single-neuron workspace
"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { neuronModelApi } from "@/lib/neuron-model-api";
import { defaultPreferences, encodePreferences, modelExport, validatePreferences, type ModelResults } from "@/lib/neuron-model-contracts";
import type { ModelMessages } from "@/lib/neuron-model-messages";
import { SimulationForm } from "./SimulationForm";
import { Results } from "./Results";

type Operation = "load" | "save" | "delete" | "simulate" | "sweep" | "bands";
type Notice = "saved" | "loaded" | "absent" | "deleted" | "cancelled" | "failed" | "invalid" | "exportFailed" | "ready" | "reset" | "unknown";
const BUTTON = "min-h-11 rounded-lg border border-border bg-surface px-4 text-sm font-medium hover:border-accent disabled:opacity-50";

/** One mounted account's complete numerical workflow; unmount cancels all requests. */
export function Workspace({ messages, language }: { messages: ModelMessages; language: string }) {
  const [preferences, setPreferences] = useState(defaultPreferences);
  const [results, setResults] = useState<ModelResults>({});
  const [saved, setSaved] = useState<string | null | undefined>(undefined);
  const [busy, setBusy] = useState<Operation | null>("load");
  const [notice, setNotice] = useState<Notice>("unknown");
  const active = useRef<AbortController | null>(null);
  const initialLoad = useRef<number | null>(null);

  const perform = useCallback(async <T,>(operation: Operation, task: (signal: AbortSignal) => Promise<T>, completed: (result: T) => void) => {
    if (active.current) return;
    const controller = new AbortController();
    active.current = controller;
    setBusy(operation);
    try {
      const result = await task(controller.signal);
      // Cancellation clears the reference before awaited work can resume.
      if (active.current !== controller) return;
      completed(result);
    } catch {
      if (active.current === controller) setNotice("failed");
    } finally {
      if (active.current === controller) { active.current = null; setBusy(null); }
    }
  }, []);

  const load = useCallback(() => perform("load", neuronModelApi.load, (loaded) => {
    setPreferences(loaded ?? defaultPreferences());
    setSaved(loaded ? encodePreferences(loaded) : null);
    setNotice(loaded ? "loaded" : "absent");
  }), [perform]);

  useEffect(() => {
    initialLoad.current = window.setTimeout(() => { initialLoad.current = null; void load(); }, 0);
    return () => {
      if (initialLoad.current !== null) window.clearTimeout(initialLoad.current);
      active.current?.abort(); active.current = null;
    };
  }, [load]);

  const admitted = () => {
    try { return validatePreferences(preferences); }
    catch { setNotice("invalid"); return null; }
  };

  const simulate = () => {
    const current = admitted(); if (!current) return;
    void perform("simulate", (signal) => neuronModelApi.simulate(current.simulation, signal), (response) => {
      setResults((previous) => ({ ...previous, simulation: { controls: current.simulation, response } })); setNotice("ready");
    });
  };
  const sweep = () => {
    const current = admitted(); if (!current) return;
    const controls = { min_freq: current.min_freq, max_freq: current.max_freq, steps: current.steps };
    void perform("sweep", (signal) => neuronModelApi.sweep(current, signal), (response) => {
      setResults((previous) => ({ ...previous, sweep: { controls, response } })); setNotice("ready");
    });
  };
  const save = () => {
    const current = admitted(); if (!current) return;
    void perform("save", (signal) => neuronModelApi.save(current, signal), (committed) => {
      setPreferences(committed); setSaved(encodePreferences(committed)); setNotice("saved");
    });
  };
  const download = () => {
    let url: string | undefined;
    try {
      url = URL.createObjectURL(new Blob([modelExport(results)], { type: "application/json" }));
      const anchor = document.createElement("a"); anchor.href = url; anchor.download = "fluctara-neuron-model.json";
      document.body.appendChild(anchor); anchor.click(); anchor.remove();
    } catch { setNotice("exportFailed"); }
    finally {
      const downloadUrl = url;
      if (downloadUrl) window.setTimeout(() => URL.revokeObjectURL(downloadUrl), 0);
    }
  };
  let dirty = false;
  try {
    const baseline = saved === null ? encodePreferences(defaultPreferences()) : saved;
    dirty = baseline !== undefined && encodePreferences(preferences) !== baseline;
  } catch { dirty = true; }

  return (
    <div className="space-y-6" aria-busy={busy !== null}>
      <SimulationForm preferences={preferences} messages={messages} disabled={busy !== null} onChange={setPreferences} onSimulate={simulate} />
      <section className="rounded-xl border border-border bg-surface p-5">
        <h2 className="font-semibold">{messages.comparisons}</h2>
        <p className="mt-2 text-sm leading-6 text-muted">{messages.fixedHint}</p>
        <div className="mt-4 flex flex-wrap gap-3">
          <button className={BUTTON} disabled={busy !== null} onClick={sweep}>{messages.runSweep}</button>
          <button className={BUTTON} disabled={busy !== null} onClick={() => void perform("bands", neuronModelApi.bands, (response) => {
            setResults((previous) => ({ ...previous, bands: response })); setNotice("ready");
          })}>{messages.runBands}</button>
        </div>
      </section>
      <div className="flex flex-wrap gap-3">
        <button className={BUTTON} disabled={busy !== null} onClick={save}>{messages.save}</button>
        <button className={BUTTON} disabled={busy !== null} onClick={() => void load()}>{messages.reload}</button>
        <button className={BUTTON} disabled={busy !== null} onClick={() => void perform("delete", neuronModelApi.remove, (deleted) => {
          setPreferences(defaultPreferences()); setSaved(null); setResults({}); setNotice(deleted ? "deleted" : "absent");
        })}>{messages.remove}</button>
        <button className={BUTTON} disabled={busy !== null} onClick={() => { setPreferences(defaultPreferences()); setResults({}); setNotice("reset"); }}>{messages.defaults}</button>
        <button className={BUTTON} disabled={busy !== null || (!results.simulation && !results.sweep && !results.bands)} onClick={download}>{messages.export}</button>
        {busy && <button className={BUTTON} onClick={() => {
          if (initialLoad.current !== null) { window.clearTimeout(initialLoad.current); initialLoad.current = null; }
          active.current?.abort(); active.current = null; setBusy(null); setNotice("cancelled");
        }}>{messages.cancel}</button>}
      </div>
      <div role="status" aria-live="polite" className="min-h-12 text-sm leading-6 text-muted">
        <p>{busy ? messages.activity[busy] : messages[notice]}</p>
        {!busy && <p>{saved === undefined ? messages.unknown : dirty ? messages.changed : saved === null ? messages.absent : null}</p>}
      </div>
      <Results results={results} messages={messages} language={language} />
    </div>
  );
}
