// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Complete account-owned finding lifecycle
"use client";
import { useEffect, useRef, useState } from "react";
import { FindingsClient, findingSessionGeneration } from "@/lib/evidence-findings/client";
import { concerns, kinds } from "@/lib/evidence-findings/contracts";
import type { Aggregate, Finding, GraphSource, Impact, Integrity } from "@/lib/evidence-findings/contracts";
import { findingLabel } from "@/lib/evidence-findings/messages";
import type { FindingMessages } from "@/lib/evidence-findings/messages";
import { Details } from "./Details";
import { Editor } from "./Editor";
import type { Submission } from "./Editor";
import { Reports } from "./Reports";

const button = "min-h-11 rounded-lg border border-border px-4 py-2";
const input = "min-h-11 w-full rounded-lg border border-border bg-surface px-3";

/** Own the full authenticated finding family in one account lineage; writes always need a user action. */
export function Workspace({ account, generation, messages: m, language }: {
  /** Actual cookie-confirmed account identity. */
  account: string;
  /** Account lineage, stable across successful token rotations only. */
  generation: string;
  /** Complete translated interface. */
  messages: FindingMessages;
  /** Language for known contract codes. */
  language: string;
}) {
  const [rows, setRows] = useState<Finding[] | null>(null), [graphs, setGraphs] = useState<GraphSource[]>([]);
  const [sourceReady, setSourceReady] = useState(false);
  const [selected, setSelected] = useState<Finding | null>(null), [history, setHistory] = useState<Finding[] | null>(null);
  const [integrity, setIntegrity] = useState<Integrity | null>(null), [report, setReport] = useState<{ impact: Impact; aggregate: Aggregate } | null>(null);
  const [editor, setEditor] = useState<"new" | Finding | null>(null), [action, setAction] = useState<"withdraw" | "pseudonymise" | null>(null);
  const [busy, setBusy] = useState(true), [failed, setFailed] = useState(false), [done, setDone] = useState(false);
  const [kind, setKind] = useState(""), [concern, setConcern] = useState(""), [limit, setLimit] = useState("100"), [claim, setClaim] = useState("");
  const operation = useRef<AbortController | null>(null);
  const pendingCreate = useRef<{ content: string; key: string } | null>(null);

  useEffect(() => {
    const control = new AbortController(); operation.current = control;
    const client = new FindingsClient(account, generation, control.signal);
    void client.list("", "", 100).then((value) => {
      if (!control.signal.aborted && operation.current === control && findingSessionGeneration() === generation) setRows(value);
    }).catch(() => {
      if (!control.signal.aborted && operation.current === control) setFailed(true);
    }).finally(() => {
      if (!control.signal.aborted && operation.current === control) setBusy(false);
    });
    return () => { operation.current?.abort(); operation.current = null; };
  }, [account, generation]);

  function clearResults() {
    setRows(null); setSelected(null); setHistory(null); setIntegrity(null); setReport(null); setAction(null);
  }

  function run<T>(execute: (client: FindingsClient) => Promise<T>, accept: (value: T) => void) {
    operation.current?.abort();
    const control = new AbortController(); operation.current = control;
    setBusy(true); setFailed(false); setDone(false);
    void execute(new FindingsClient(account, generation, control.signal)).then((value) => {
      if (!control.signal.aborted && operation.current === control && findingSessionGeneration() === generation) { accept(value); setDone(true); }
    }).catch(() => {
      if (!control.signal.aborted && operation.current === control) { clearResults(); setGraphs([]); setSourceReady(false); setFailed(true); }
    }).finally(() => {
      if (!control.signal.aborted && operation.current === control) setBusy(false);
    });
  }

  function save(value: Submission) {
    const previous = editor;
    clearResults();
    if (previous && previous !== "new") {
      run((client) => client.revise(previous.finding_id, { ...value.content, expected_revision: previous.revision, expected_sha256: previous.finding_sha256, correction_reason: value.reason }), (row) => {
        setSelected(row); setEditor(null);
      });
    } else {
      const content = JSON.stringify({ ...value.content, finding_id: value.findingId });
      if (pendingCreate.current?.content !== content) pendingCreate.current = { content, key: crypto.randomUUID() };
      const key = pendingCreate.current.key;
      run(async (client) => {
        const actual = await client.graph(value.content.evidence_graph.graph_id);
        const source = value.content.source;
        if (actual.revision !== value.content.evidence_graph.revision || actual.sha256 !== value.content.evidence_graph.sha256
          || actual.subject_ref !== value.content.subject_ref || !actual.objects.some((row) => row.object_id === source.object_id && row.version === source.version && row.digest === source.sha256 && row.state !== "missing")) throw new Error("Selected evidence source changed; reload it");
        return client.create({ ...value.content, finding_id: value.findingId, idempotency_key: key });
      }, (row) => { setSelected(row); setEditor(null); pendingCreate.current = null; });
    }
  }

  const terminal = selected?.lifecycle === "withdrawn" || selected?.lifecycle === "pseudonymised_by_rights_request";
  return <div className="space-y-6">
    <form className="grid items-end gap-3 sm:grid-cols-4" onSubmit={(e) => {
      e.preventDefault(); clearResults(); run((client) => client.list(kind, concern, Number(limit)), setRows);
    }}>
      <label><span>{m.kind}</span><select className={input} value={kind} disabled={busy} onChange={(e) => setKind(e.target.value)}><option value="">{m.all}</option>{kinds.map((code) => <option key={code} value={code}>{findingLabel(code, language)}</option>)}</select></label>
      <label><span>{m.concern}</span><select className={input} value={concern} disabled={busy} onChange={(e) => setConcern(e.target.value)}><option value="">{m.all}</option>{concerns.map((code) => <option key={code} value={code}>{findingLabel(code, language)}</option>)}</select></label>
      <label><span>{m.limit}</span><input className={input} type="number" min={1} max={200} step={1} value={limit} disabled={busy} required onChange={(e) => setLimit(e.target.value)} /></label>
      <button className={button} type="submit" disabled={busy}>{m.filter}</button>
    </form>
    <div className="flex flex-wrap gap-3">
      <button className={button} type="button" disabled={busy} onClick={() => { clearResults(); run((client) => client.list(kind, concern, Number(limit)), setRows); }}>{m.refresh}</button>
      <button className={button} type="button" disabled={busy || editor !== null} onClick={() => {
        pendingCreate.current = null; setEditor("new"); setSourceReady(false); run((client) => client.graphs(), (value) => { setGraphs(value); setSourceReady(true); });
      }}>{m.create}</button>
      {busy && <button className={button} type="button" onClick={() => {
        operation.current?.abort(); operation.current = null; clearResults(); setBusy(false); setDone(false); setFailed(true);
      }}>{m.cancel}</button>}
    </div>
    {busy && <p role="status">{m.busy}</p>}{failed && <p role="alert">{m.failed}</p>}{done && <p role="status">{m.done}</p>}
    {rows && <section className="space-y-3" aria-label={m.title}>{rows.length === 0 ? <p>{m.empty}</p> : rows.map((row) => <div key={row.finding_id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border p-3">
      <p className="break-all">{row.finding_id} · {findingLabel(row.kind, language)} · {findingLabel(row.lifecycle, language)} · {m.revision} {row.revision}</p>
      <button className={button} type="button" disabled={busy || editor !== null} aria-label={m.open + " " + row.finding_id} onClick={() => {
        setSelected(null); setHistory(null); setIntegrity(null); setAction(null);
        run((client) => client.get(row.finding_id), setSelected);
      }}>{m.open}</button>
    </div>)}</section>}
    {editor !== null && <Editor key={editor === "new" ? "new" : editor.finding_sha256} initial={editor === "new" ? null : editor} graphs={graphs} sourceReady={sourceReady} messages={m} language={language} busy={busy} onSave={save} onClose={() => { setEditor(null); pendingCreate.current = null; }} onLookup={(id) => {
      run((client) => client.graph(id), (graph) => { setGraphs((old) => [...old.filter((item) => item.graph_id !== graph.graph_id), graph]); setSourceReady(true); });
    }} />}
    {selected && <section className="space-y-4" aria-label={m.current}>
      <h2 className="text-xl font-semibold">{m.current}</h2><Details finding={selected} messages={m} language={language} />
      <div className="flex flex-wrap gap-3">
        <button className={button} type="button" disabled={busy} onClick={() => { setHistory(null); run((client) => client.history(selected.finding_id), setHistory); }}>{m.history}</button>
        <button className={button} type="button" disabled={busy} onClick={() => { setIntegrity(null); run((client) => client.integrity(selected.finding_id), setIntegrity); }}>{m.integrity}</button>
        <button className={button} type="button" disabled={busy} onClick={() => run((client) => client.export(selected.finding_id), (value) => {
          const url = URL.createObjectURL(new Blob([JSON.stringify(value, null, 2) + "\n"], { type: "application/json" }));
          const anchor = document.createElement("a");
          try { anchor.href = url; anchor.download = selected.finding_id.replace(/[^a-zA-Z0-9_.-]/g, "_") + ".json"; document.body.append(anchor); anchor.click(); }
          finally { anchor.remove(); URL.revokeObjectURL(url); }
        })}>{m.export}</button>
        {!terminal && <><button className={button} type="button" disabled={busy || editor !== null || action !== null} onClick={() => setEditor(selected)}>{m.edit}</button><button className={button} type="button" disabled={busy || editor !== null} onClick={() => setAction("withdraw")}>{m.withdraw}</button><button className={button} type="button" disabled={busy || editor !== null} onClick={() => setAction("pseudonymise")}>{m.pseudonymise}</button></>}
      </div>
      {terminal && <p>{m.terminal}</p>}
      {integrity && <p className="break-all">{m.verified}: {integrity.verified_revisions} · {m.digest}: {integrity.head_sha256}</p>}
      {history ? <div className="space-y-3">{history.map((row) => <Details key={row.revision} finding={row} messages={m} language={language} />)}</div> : <p>{m.noHistory}</p>}
      {action && <form className="space-y-3 rounded-lg border border-border p-4" onSubmit={(event) => {
        event.preventDefault(); const data = new FormData(event.currentTarget);
        if (!data.has("confirm")) return;
        const request = { expected_revision: selected.revision, expected_sha256: selected.finding_sha256, reason_code: String(data.get("reason") ?? "") };
        const id = selected.finding_id, chosen = action;
        clearResults(); run((client) => chosen === "withdraw" ? client.withdraw(id, request) : client.pseudonymise(id, request), setSelected);
      }}>
        <h3 className="font-semibold">{action === "withdraw" ? m.withdraw : m.pseudonymise}</h3><p>{m.tombstoneNotice}</p>
        <label className="block"><span>{m.actionReason}</span><input className={input} name="reason" required maxLength={128} /></label>
        <label className="flex min-h-11 items-center gap-3"><input name="confirm" type="checkbox" required />{m.confirm}</label>
        <div className="flex flex-wrap gap-3"><button className={button} type="submit" disabled={busy}>{m.apply}</button><button className={button} type="button" disabled={busy} onClick={() => setAction(null)}>{m.cancelAction}</button></div>
      </form>}
    </section>}
    <form className="flex flex-wrap items-end gap-3" onSubmit={(event) => {
      event.preventDefault(); setReport(null); run(async (client) => {
        const [impact, aggregate] = await Promise.all([client.impact(claim), client.aggregate()]); return { impact, aggregate };
      }, setReport);
    }}><label className="grow"><span>{m.claim}</span><input className={input} value={claim} disabled={busy} maxLength={128} onChange={(event) => setClaim(event.target.value)} /></label><button className={button} type="submit" disabled={busy}>{m.report}</button></form>
    {report && <Reports {...report} messages={m} language={language} />}
  </div>;
}
