// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Account-lifetime geometry workbench
"use client";

import { planRefused } from "@/lib/api";
import { failureText } from "@/lib/failure-text";
import { useCallback, useEffect, useRef, useState } from "react";
import { ssgfApi } from "@/lib/ssgf/client";
import { defaultPreferences, encodePreferences, geometryExport, validatePreferences,
  type GeometryRun, type GeometryScope, type Observation } from "@/lib/ssgf/contracts";
import { GeometryStream } from "@/lib/ssgf/stream";
import type { SsgfMessages } from "@/lib/ssgf/messages";
import { Controls } from "./Controls";
import { Results } from "./Results";

type Notice = keyof SsgfMessages["notices"];

/** Choose the notice for a failed operation from its message and its name. */
function failureNotice(message: string, name: string): Notice {
  if (message === "SSGF compiled engine is unavailable.") return "nativeUnavailable";
  if (message === "SSGF stream is not initialised.") return "needsInit";
  return name.startsWith("rest:") ? "ambiguous" : "failed";
}
const BUTTON = "min-h-11 rounded-lg border border-border bg-surface px-4 text-sm font-medium hover:border-accent disabled:opacity-50";

function empty(scope: GeometryScope): Observation {
  return { scope, initialisation: null, logs: [], state: null, audio: null };
}

function append(previous: Observation, run: GeometryRun): Observation {
  const last = run.logs.at(-1)!;
  const consistent = previous.state !== null && run.logs[0].step === previous.state.step_count;
  return { scope: previous.scope, initialisation: consistent ? previous.initialisation : null,
    logs: consistent ? [...previous.logs, ...run.logs] : run.logs,
    state: { r_global: last.r_global, step_count: last.step + 1 }, audio: run.audio_mapping };
}

/** Keep saved controls and both native lifetimes separate, clearing all resources on unmount. */
export function Workspace({ messages }: { messages: SsgfMessages }) {
  const [preferences, setPreferences] = useState(defaultPreferences);
  const [saved, setSaved] = useState<string | null | undefined>(undefined);
  const [rest, setRest] = useState(() => empty("account-rest"));
  const [stream, setStream] = useState(() => empty("connection-stream"));
  const [connected, setConnected] = useState(false);
  const [ambiguous, setAmbiguous] = useState(false);
  const [busy, setBusy] = useState<string | null>("settings:load");
  const [notice, setNotice] = useState<Notice>("ready");
  const [exportScope, setExportScope] = useState<GeometryScope>("account-rest");
  const mounted = useRef(false);
  const active = useRef<AbortController | null>(null);
  const operation = useRef<string | null>(null);
  const connection = useRef<GeometryStream | null>(null);
  const initialLoad = useRef<number | null>(null);

  const perform = useCallback(async <T,>(name: string, task: (signal: AbortSignal) => Promise<T>, completed: (result: T) => void) => {
    if (active.current || !mounted.current) return;
    const controller = new AbortController();
    active.current = controller; operation.current = name; setBusy(name);
    try {
      const result = await task(controller.signal);
      if (active.current !== controller || controller.signal.aborted) return;
      completed(result);
    } catch (error) {
      if (active.current !== controller || controller.signal.aborted) return;
      if (planRefused(error)) { setNotice("planRequired"); return; }
      if (name.startsWith("rest:")) { setRest(empty("account-rest")); setAmbiguous(true); }
      if (name === "settings:save" || name === "settings:remove") setSaved(undefined);
      setNotice(failureNotice(failureText(error, ""), name));
    } finally {
      if (active.current === controller) { active.current = null; operation.current = null; setBusy(null); }
    }
  }, []);

  const load = useCallback(() => perform("settings:load", ssgfApi.load, (controls) => {
    setPreferences(controls ?? defaultPreferences()); setSaved(controls ? encodePreferences(controls) : null); setNotice(controls ? "loaded" : "ready");
  }), [perform]);

  useEffect(() => {
    mounted.current = true;
    initialLoad.current = window.setTimeout(() => { initialLoad.current = null; void load(); }, 0);
    return () => {
      mounted.current = false;
      if (initialLoad.current !== null) window.clearTimeout(initialLoad.current);
      active.current?.abort(); active.current = null;
      connection.current?.close(); connection.current = null;
    };
  }, [load]);

  const admitted = () => {
    try { return validatePreferences(preferences); }
    catch { setNotice("invalid"); return null; }
  };
  const initialiseRest = () => {
    const controls = admitted(); if (!controls) return;
    void perform("rest:init", async (signal) => {
      await ssgfApi.initialise(controls, signal);
      return ssgfApi.state(signal);
    }, (state) => {
      setRest({ ...empty("account-rest"), initialisation: state.step_count === 0 ? controls : null, state });
      setAmbiguous(false); setNotice("result");
    });
  };
  const readState = () => void perform("rest:state", ssgfApi.state, (state) => {
    setRest((previous) => {
      const consistent = previous.state !== null && state.step_count === previous.state.step_count && state.r_global === previous.state.r_global;
      return consistent ? { ...previous, state } : { ...empty("account-rest"), state };
    });
    setAmbiguous(false); setNotice("result");
  });
  const advanceRest = () => {
    const controls = admitted(); if (!controls) return;
    void perform("rest:step", (signal) => ssgfApi.step(controls.n_outer, signal), (run) => {
      setRest((previous) => append(previous, run)); setNotice("result");
    });
  };
  const connect = () => void perform("stream:connect", (signal) => GeometryStream.connect(signal, (reason) => {
    if (!mounted.current) return;
    setConnected(false);
    setNotice(planRefused(reason) ? "planRequired" : "disconnected");
  }), (socket) => {
    connection.current = socket; setStream(empty("connection-stream")); setConnected(true); setNotice("connected");
  });
  const initialiseStream = () => {
    const controls = admitted(), socket = connection.current; if (!controls || !socket) return;
    void perform("stream:init", (signal) => socket.initialise(controls, signal), (state) => {
      setStream({ ...empty("connection-stream"), initialisation: controls, state }); setNotice("result");
    });
  };
  const advanceStream = () => {
    const controls = admitted(), socket = connection.current; if (!controls || !socket) return;
    void perform("stream:step", (signal) => socket.step(controls.n_outer, signal), (run) => {
      setStream((previous) => append(previous, run)); setNotice("result");
    });
  };
  const cancel = () => {
    if (initialLoad.current !== null) { window.clearTimeout(initialLoad.current); initialLoad.current = null; }
    if (operation.current?.startsWith("rest:")) { setRest(empty("account-rest")); setAmbiguous(true); }
    if (operation.current?.startsWith("stream:")) { connection.current?.close(); connection.current = null; setStream(empty("connection-stream")); }
    if (operation.current === "settings:save" || operation.current === "settings:remove") setSaved(undefined);
    active.current?.abort(); active.current = null; operation.current = null; setBusy(null); setNotice("cancelled");
  };
  const download = () => {
    let url: string | undefined, anchor: HTMLAnchorElement | undefined;
    try {
      url = URL.createObjectURL(new Blob([geometryExport(exportScope === "account-rest" ? rest : stream)], { type: "application/json" }));
      anchor = document.createElement("a"); anchor.href = url; anchor.download = `fluctara-ssgf-${exportScope}.json`;
      document.body.appendChild(anchor); anchor.click();
    } catch { setNotice("exportFailed"); }
    finally {
      anchor?.remove();
      const ownedUrl = url; if (ownedUrl) window.setTimeout(() => URL.revokeObjectURL(ownedUrl), 0);
    }
  };
  let settingsState: string;
  try {
    const baseline = saved === null ? encodePreferences(defaultPreferences()) : saved;
    settingsState = baseline === undefined ? messages.unverified : encodePreferences(preferences) !== baseline ? messages.unsaved : saved === null ? messages.absent : messages.saved;
  } catch { settingsState = messages.unsaved; }
  const selected = exportScope === "account-rest" ? rest : stream;
  const canExport = selected.state !== null || selected.audio !== null || selected.logs.length > 0;
  const overBudget = (observation: Observation) => observation.state !== null && observation.state.step_count + preferences.n_outer > 200;

  return <div className="space-y-6" aria-busy={busy !== null}>
    <Controls preferences={preferences} messages={messages} disabled={busy !== null} onChange={setPreferences} />
    <section className="space-y-3 rounded-xl border border-border p-5" aria-label={messages.settings}>
      <h2 className="font-semibold">{messages.settings}</h2><p className="text-sm text-muted">{settingsState}</p>
      <div className="flex flex-wrap gap-3">
        <button className={BUTTON} disabled={busy !== null} onClick={() => { const controls = admitted(); if (!controls) return;
          void perform("settings:save", (signal) => ssgfApi.save(controls, signal), (committed) => { setSaved(encodePreferences(committed)); setNotice("saved"); }); }}>{messages.save}</button>
        <button className={BUTTON} disabled={busy !== null} onClick={() => void load()}>{messages.load}</button>
        <button className={BUTTON} disabled={busy !== null} onClick={() => void perform("settings:remove", ssgfApi.remove, (removed) => { setSaved(null); setNotice(removed ? "removed" : "ready"); })}>{messages.remove}</button>
        <button className={BUTTON} disabled={busy !== null} onClick={() => { setPreferences(defaultPreferences()); setNotice("defaults"); }}>{messages.defaults}</button>
      </div>
    </section>
    <div role="status" aria-live="polite" className="min-h-11 text-sm leading-6 text-muted">{messages.notices[busy ? "busy" : notice]}</div>
    {busy !== null && <button className={BUTTON} onClick={cancel}>{messages.cancel}</button>}
    <section className="space-y-4 rounded-xl border border-border p-5" aria-label={messages.rest}>
      <h2 className="font-semibold">{messages.rest}</h2><p className="text-sm leading-6 text-muted">{messages.restHint}</p>
      <div className="flex flex-wrap gap-3">
        <button className={BUTTON} disabled={busy !== null} onClick={initialiseRest}>{messages.initialise}</button>
        <button className={BUTTON} disabled={busy !== null || ambiguous || rest.state === null || overBudget(rest)} onClick={advanceRest}>{messages.step}</button>
        <button className={BUTTON} disabled={busy !== null} onClick={readState}>{messages.state}</button>
        <button className={BUTTON} disabled={busy !== null} onClick={() => void perform("rest:audio", ssgfApi.audio, (audio) => { setRest((previous) => ({ ...previous, audio })); setNotice("result"); })}>{messages.audio}</button>
        <button className={BUTTON} disabled={busy !== null} onClick={() => void perform("rest:reset", ssgfApi.reset, () => { setRest(empty("account-rest")); setAmbiguous(false); setNotice("reset"); })}>{messages.reset}</button>
      </div>
      <Results observation={rest} messages={messages} />
    </section>
    <section className="space-y-4 rounded-xl border border-border p-5" aria-label={messages.stream}>
      <h2 className="font-semibold">{messages.stream}</h2><p className="text-sm leading-6 text-muted">{messages.streamHint}</p>
      <p className="text-sm text-muted">{connected ? messages.connected : messages.disconnected}</p>
      <div className="flex flex-wrap gap-3">
        <button className={BUTTON} disabled={busy !== null || connected} onClick={() => void connect()}>{messages.connect}</button>
        <button className={BUTTON} disabled={busy !== null || !connected} onClick={() => { connection.current?.close(); connection.current = null; setNotice("disconnected"); }}>{messages.disconnect}</button>
        <button className={BUTTON} disabled={busy !== null || !connected} onClick={initialiseStream}>{messages.initialise}</button>
        <button className={BUTTON} disabled={busy !== null || !connected || stream.state === null || overBudget(stream)} onClick={advanceStream}>{messages.step}</button>
        <button className={BUTTON} disabled={busy !== null || !connected} onClick={() => { const socket = connection.current; if (!socket) return;
          void perform("stream:audio", (signal) => socket.audio(signal), (audio) => { setStream((previous) => ({ ...previous, audio })); setNotice("result"); }); }}>{messages.audio}</button>
        <button className={BUTTON} disabled={busy !== null || !connected} onClick={() => { const socket = connection.current; if (!socket) return;
          void perform("stream:reset", (signal) => socket.reset(signal), () => { setStream(empty("connection-stream")); setNotice("reset"); }); }}>{messages.reset}</button>
      </div>
      <Results observation={stream} messages={messages} />
    </section>
    <div className="flex flex-wrap items-center gap-3">
      <label className="text-sm">{messages.exportScope}
        <select className="ml-3 min-h-11 rounded border border-border bg-background px-3" value={exportScope} onChange={(event) => setExportScope(event.currentTarget.value as GeometryScope)}>
          <option value="account-rest">{messages.rest}</option><option value="connection-stream">{messages.stream}</option>
        </select>
      </label>
      <button className={BUTTON} disabled={busy !== null || !canExport} onClick={download}>{messages.export}</button>
    </div>
  </div>;
}
