// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Complete owner editorial listening workflow
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArsisClient } from "@/lib/arsis/client";
import type { Goal, Preferences as Settings, Protocol, Selection as Request, SessionReport, Stats, Suggestion } from "@/lib/arsis/contracts";
import { label, type Messages } from "@/lib/arsis/messages";
import { BiometricChoiceRequired } from "@/lib/privacy-choice";
import { Preferences } from "./Preferences";
import { Selection } from "./Selection";
import { Statistics } from "./Statistics";
import { Observation } from "./Observation";
import { TonePlayer } from "./TonePlayer";

type Catalogue = { goals: Goal[]; protocols: Protocol[] };
type Action = { kind: "load" } | { kind: "save"; value: Settings } | { kind: "recommend"; input: Request; catalogue: Protocol[] }
  | { kind: "record"; report: SessionReport } | { kind: "rate"; protocol: Protocol; score: number };

/** Preserve displayed-result custody and require informed recovery after uncertain append writes. */
export function Workspace({ account, m }: { account: string; m: Messages }) {
  const client = useMemo(() => new ArsisClient(account), [account]);
  const active = useRef<{ action: Action; controller: AbortController } | null>(null);
  const [busy, setBusy] = useState<Action["kind"] | null>("load");
  const [catalogue, setCatalogue] = useState<Catalogue | null>(null); const [preferences, setPreferences] = useState<Settings | null>(null);
  const [statistics, setStatistics] = useState<Stats | null>(null); const [results, setResults] = useState<Suggestion[]>([]);
  const [selected, setSelected] = useState<Protocol | null>(null); const [revision, setRevision] = useState(0);
  const [notice, setNotice] = useState<"saved" | "refreshed" | "recorded" | "rated" | null>(null);
  const [error, setError] = useState<"failed" | "refreshFailed" | "needsChoice" | null>(null);
  const [uncertain, setUncertain] = useState(false); const [readReady, setReadReady] = useState(false); const [reviewed, setReviewed] = useState(false);

  const run = useCallback(async (action: Action) => {
    if (active.current) return;
    const controller = new AbortController(); active.current = { action, controller };
    setBusy(action.kind); setError(null); setNotice(null);
    const write = action.kind === "save" || action.kind === "record" || action.kind === "rate";
    let confirmed = false;
    try {
      if (action.kind === "load") {
        const [choices, settings, history] = await Promise.all([client.catalogue(controller.signal), client.load(controller.signal), client.statistics(controller.signal)]);
        controller.signal.throwIfAborted();
        setCatalogue(choices); setPreferences(settings); setStatistics(history); setRevision((value) => value + 1);
        setReadReady(true); setReviewed(false); setNotice("refreshed");
      } else if (action.kind === "recommend") {
        const result = await client.recommend(action.input, action.catalogue, controller.signal);
        controller.signal.throwIfAborted(); setResults(result);
      } else {
        if (action.kind === "save") {
          const saved = await client.save(action.value, controller.signal);
          controller.signal.throwIfAborted(); setPreferences(saved); setRevision((value) => value + 1); setNotice("saved");
        } else if (action.kind === "record") {
          await client.record(action.report, controller.signal); controller.signal.throwIfAborted(); setNotice("recorded");
        } else {
          await client.rate(action.protocol, action.score, controller.signal); controller.signal.throwIfAborted(); setNotice("rated");
        }
        confirmed = true; setUncertain(false); setReviewed(false);
        const history = await client.statistics(controller.signal); controller.signal.throwIfAborted(); setStatistics(history);
      }
    } catch (failure) {
      if (!controller.signal.aborted) {
        setError(failure instanceof BiometricChoiceRequired ? "needsChoice" : confirmed ? "refreshFailed" : "failed");
        if (write && !confirmed) { setUncertain(true); setReadReady(false); setReviewed(false); }
      }
    } finally { if (active.current?.controller === controller) { active.current = null; setBusy(null); } }
  }, [client]);

  useEffect(() => {
    let mounted = true;
    queueMicrotask(() => { if (mounted) void run({ kind: "load" }); });
    return () => { mounted = false; active.current?.controller.abort(); active.current = null; };
  }, [run]);
  const cancel = () => {
    const pending = active.current;
    if (!pending) return;
    pending.controller.abort(); active.current = null; setBusy(null);
    if (pending.action.kind === "save" || pending.action.kind === "record" || pending.action.kind === "rate") {
      setUncertain(true); setReadReady(false); setReviewed(false);
    }
  };
  const writeDisabled = !!busy || uncertain && !(readReady && reviewed);
  return <div className="space-y-6">
    <section className="space-y-3 rounded-xl border border-border bg-surface p-5">
      {busy && <p role="status">{m.busy}</p>}{notice && <p role="status">{m[notice]}</p>}{error && <p role="alert">
        {error === "needsChoice" ? (
          <>
            <span lang="en" translate="no">{m[error]}</span>{" "}
            <Link href="/privacy" className="text-accent underline">{m.privacyLink}</Link>
          </>
        ) : m[error]}
      </p>}
      {uncertain && <div className="space-y-3"><p role="alert">{m.uncertain}</p><label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={reviewed} disabled={!readReady || !!busy} onChange={(event) => setReviewed(event.target.checked)} />{m.acknowledge}</label></div>}
      <div className="flex flex-wrap gap-3"><button type="button" className="min-h-11 rounded border border-border px-4" disabled={!!busy} onClick={() => void run({ kind: "load" })}>{m.refresh}</button>
        {busy && <button type="button" className="min-h-11 rounded border border-border px-4" onClick={cancel}>{m.cancel}</button>}</div>
    </section>
    {preferences && catalogue && <Preferences key={revision} value={preferences} goals={catalogue.goals} m={m} disabled={writeDisabled} save={(value) => void run({ kind: "save", value })} />}
    {catalogue && <>
      <Selection goals={catalogue.goals} m={m} disabled={!!busy} choose={(input) => void run({ kind: "recommend", input, catalogue: catalogue.protocols })} />
      <section aria-label={m.suggestions} className="space-y-4"><h2 className="text-xl font-semibold">{m.suggestions}</h2>{!results.length && <p className="text-muted">{m.none}</p>}
        <div className="grid gap-4 md:grid-cols-2">{results.map((result) => <article key={result.protocol.protocol_name} className="space-y-3 rounded-xl border border-border bg-surface p-5">
          <h3 className="font-medium">{label(m, result.protocol.protocol_name)}</h3><p>{label(m, result.protocol.goal)} · {result.protocol.frequency_hz} Hz · {result.protocol.duration_minutes} min</p>
          <p className="text-sm text-muted">{m.rank}: {result.rank} / 1</p><details><summary className="min-h-11 cursor-pointer">{m.reasons}</summary><ul className="list-inside list-disc text-sm text-muted">{result.reasons.map((reason) => <li key={reason}>{reason}</li>)}</ul></details>
          <button type="button" className="min-h-11 rounded border border-border px-4" disabled={!!busy} aria-pressed={selected?.protocol_name === result.protocol.protocol_name} onClick={() => setSelected(result.protocol)}>{m.select}</button>
        </article>)}</div>
      </section>
      <details className="rounded-xl border border-border bg-surface p-5"><summary className="min-h-11 cursor-pointer font-medium">{m.catalogue}</summary><ul className="mt-3 space-y-3">{catalogue.protocols.map((protocol) => <li key={protocol.protocol_name} className="space-y-2 rounded border border-border p-3">
        <p>{label(m, protocol.protocol_name)} · {protocol.frequency_hz} Hz · {protocol.duration_minutes} min</p><p className="text-sm text-muted">{protocol.description}</p>
        <button type="button" className="min-h-11 rounded border border-border px-4" disabled={!!busy} aria-pressed={selected?.protocol_name === protocol.protocol_name} onClick={() => setSelected(protocol)}>{m.select}</button>
      </li>)}</ul></details>
    </>}
    {selected && <div key={selected.protocol_name} className="space-y-6"><p className="font-medium">{label(m, selected.protocol_name)} · {label(m, selected.goal)} · {selected.frequency_hz} Hz</p>
      <TonePlayer account={account} protocol={selected} m={m} /><Observation protocol={selected} m={m} disabled={writeDisabled} record={(report) => void run({ kind: "record", report })} rate={(score) => void run({ kind: "rate", protocol: selected, score })} />
    </div>}
    {statistics && <Statistics value={statistics} m={m} />}
  </div>;
}
