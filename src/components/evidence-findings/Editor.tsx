// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Complete structured finding editor
"use client";
import { useState } from "react";
import { adherenceStates, bases, concerns, directions, kinds, missingnessStates, referenceKeys, requireAddressableCreateId, sourceTypes } from "@/lib/evidence-findings/contracts";
import type { Content, Finding, GraphSource } from "@/lib/evidence-findings/contracts";
import { findingLabel } from "@/lib/evidence-findings/messages";
import type { FindingMessages } from "@/lib/evidence-findings/messages";
import { parseContent } from "@/lib/evidence-findings/parse";
import { correctedOccurrence } from "@/lib/evidence-findings/occurrence";

/** Complete caller content plus the chosen identity or correction reason. */
export interface Submission {
  /** Validated descriptive fields; source identity comes from an owned graph. */
  content: Content;
  /** Optional create ID; ignored when correcting an existing finding. */
  findingId: string | null;
  /** Required for correction, empty for creation. */
  reason: string;
}
type Props = {
  /** Existing exact revision for correction, or null for creation. */
  initial: Finding | null;
  /** Actual owned source choices. */
  graphs: GraphSource[];
  /** True only after a successful owned list or exact graph read. */
  sourceReady: boolean;
  /** Complete translated interface. */
  messages: FindingMessages;
  /** Language for contract-code labels. */
  language: string;
  /** Prevents edits during the explicit operation. */
  busy: boolean;
  /** Explicit submit action; no automatic writes. */
  onSave: (value: Submission) => void;
  /** Discard this editor lifetime. */
  onClose: () => void;
  /** Read one exact owned graph when the bounded source list is insufficient. */
  onLookup: (id: string) => void;
};
const control = "min-h-11 w-full rounded-lg border border-border bg-surface px-3 py-2";

/** All existing finding fields; source and subject references cannot be invented in the form. */
export function Editor({ initial, graphs, sourceReady, messages: m, language, busy, onSave, onClose, onLookup }: Props) {
  const [kind, setKind] = useState<string>(initial?.kind ?? "null_result");
  const [graphId, setGraphId] = useState(""), [objectId, setObjectId] = useState("");
  const [invalid, setInvalid] = useState(false), [lookup, setLookup] = useState("");
  const selected = graphs.find((graph) => graph.graph_id === graphId);
  const occurrence = initial ? new Date(initial.occurred_at).toISOString().slice(0, -1) : new Date().toISOString().slice(0, -1);
  function input(label: string, name: string, value: string, required = false) {
    return <label className="block space-y-1"><span>{label}</span><input className={control} name={name} defaultValue={value} required={required} maxLength={128} pattern={name === "finding_id" ? "(?!aggregate$|impact-summary$|\\.{1,2}$)[^\\/]+" : undefined} /></label>;
  }
  function choice(label: string, name: string, values: readonly string[], value: string) {
    return <label className="block space-y-1"><span>{label}</span><select className={control} name={name} defaultValue={value}>{values.map((code) => <option key={code} value={code}>{findingLabel(code, language)}</option>)}</select></label>;
  }
  return <section className="space-y-4 rounded-xl border border-border p-4" aria-label={initial ? m.edit : m.create}>
    <h2 className="text-xl font-semibold">{initial ? m.edit : m.create}</h2>
    <p className="text-sm text-muted">{m.sourceNotice}</p>
    {!initial && <div className="flex flex-wrap items-end gap-3"><label className="grow"><span>{m.graphId}</span><input className={control} maxLength={128} value={lookup} disabled={busy} onChange={(e) => setLookup(e.target.value)} /></label><button className="min-h-11 rounded-lg border border-border px-4" type="button" disabled={busy || !lookup} onClick={() => onLookup(lookup)}>{m.lookup}</button></div>}
    <form onSubmit={(event) => {
      event.preventDefault(); setInvalid(false);
      const data = new FormData(event.currentTarget);
      const text = (name: string) => String(data.get(name) ?? "");
      const nullable = (name: string) => text(name) || null;
      try {
        const findingId = nullable("finding_id");
        requireAddressableCreateId(findingId);
        const object = selected?.objects.find((item) => item.object_id === objectId);
        if (!initial && (!selected || !object || object.digest === null || object.state === "missing")) throw new Error("Select an available owned source");
        const time = text("occurred_at");
        const occurred_at = correctedOccurrence(time, initial ? initial.occurred_at : null);
        const content = parseContent({
          ...Object.fromEntries(referenceKeys.map((key) => {
            const id = nullable(key + ".object_id"), version = nullable(key + ".version");
            return [key, id === null && version === null ? null : { object_id: id, version }];
          })),
          subject_ref: initial ? initial.subject_ref : selected!.subject_ref,
          source: initial ? initial.source : { object_id: object!.object_id, version: object!.version, sha256: object!.digest, source_type: text("source_type") },
          evidence_graph: initial ? initial.evidence_graph : { graph_id: selected!.graph_id, revision: selected!.revision, sha256: selected!.sha256 },
          kind, basis: text("basis"), concern_level: text("concern_level"), occurred_at,
          contradicts_finding_id: nullable("contradicts_finding_id"),
          observation: { direction: text("direction"), unit: nullable("unit"), expected_category: nullable("expected_category"), observed_category: nullable("observed_category"),
            missingness: text("missingness"), adherence: text("adherence"), reason_code: text("reason_code"), affects_prespecified_endpoint: data.has("endpoint") },
        });
        const reason = text("correction_reason");
        if (initial && !reason) throw new Error("Correction reason required");
        onSave({ content, findingId, reason });
      } catch { setInvalid(true); }
    }} className="space-y-4">
      <fieldset disabled={busy} className="space-y-4">
        {initial ? <p className="break-all">{m.sourceFixed} {initial.source.object_id} · {initial.source.version}</p> : <>
          {!sourceReady && <p>{busy ? m.loading : m.sourceUnavailable}</p>}
          {sourceReady && graphs.length === 0 && <p>{m.noGraphs}</p>}
          <label className="block"><span>{m.graph}</span><select className={control} value={graphId} onChange={(e) => { setGraphId(e.target.value); setObjectId(""); }} required><option value="">{m.chooseGraph}</option>{graphs.map((graph) => <option key={graph.graph_id} value={graph.graph_id}>{graph.graph_id} · {m.revision} {graph.revision}</option>)}</select></label>
          <label className="block"><span>{m.source}</span><select className={control} value={objectId} onChange={(e) => setObjectId(e.target.value)} required><option value="">{m.chooseSource}</option>{selected?.objects.map((item) => <option key={item.object_id} value={item.object_id} disabled={item.state === "missing"}>{item.object_id} · {item.version} · {findingLabel(item.state, language)}</option>)}</select></label>
          {choice(m.sourceType, "source_type", sourceTypes, "evidence_graph_object")}
          {input(m.findingId, "finding_id", "")}
        </>}
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block"><span>{m.kind}</span><select className={control} value={kind} onChange={(e) => setKind(e.target.value)}>{kinds.map((code) => <option key={code} value={code}>{findingLabel(code, language)}</option>)}</select></label>
          {choice(m.basis, "basis", bases, initial?.basis ?? "participant_report")}
          {choice(m.concern, "concern_level", concerns, initial?.concern_level ?? "informational")}
          <label className="block"><span>{m.occurred}</span><input className={control} name="occurred_at" type="datetime-local" step="any" defaultValue={occurrence} required /></label>
          {choice(m.direction, "direction", directions, initial?.observation.direction ?? "null")}
          {choice(m.missingness, "missingness", missingnessStates, initial?.observation.missingness ?? "not_applicable")}
          {choice(m.adherence, "adherence", adherenceStates, initial?.observation.adherence ?? "not_applicable")}
          {input(m.reason, "reason_code", initial?.observation.reason_code ?? "", true)}
          {input(m.unit, "unit", initial?.observation.unit ?? "")}
          {input(m.expected, "expected_category", initial?.observation.expected_category ?? "")}
          {input(m.observed, "observed_category", initial?.observation.observed_category ?? "")}
        </div>
        <label className="flex min-h-11 items-center gap-3"><input type="checkbox" name="endpoint" defaultChecked={initial?.observation.affects_prespecified_endpoint ?? false} />{m.endpoint}</label>
        {kind === "contradictory_replication" && input(m.contradiction, "contradicts_finding_id", initial?.contradicts_finding_id ?? "", true)}
        <details><summary className="min-h-11 cursor-pointer">{m.refs}</summary><div className="space-y-3">{referenceKeys.map((key) => <fieldset key={key} className="grid gap-2 sm:grid-cols-2"><legend>{findingLabel(key, language)}</legend>{input(findingLabel(key, language) + " · " + m.objectId, key + ".object_id", initial?.[key]?.object_id ?? "")}{input(findingLabel(key, language) + " · " + m.version, key + ".version", initial?.[key]?.version ?? "")}</fieldset>)}</div></details>
        {initial && input(m.correctionReason, "correction_reason", "", true)}
      </fieldset>
      {invalid && <p role="alert">{m.invalid}</p>}
      <div className="flex flex-wrap gap-3"><button className="min-h-11 rounded-lg bg-accent px-4 text-on-accent" type="submit" disabled={busy}>{initial ? m.correction : m.save}</button><button className="min-h-11 rounded-lg border border-border px-4" type="button" onClick={onClose} disabled={busy}>{m.cancelEdit}</button></div>
    </form>
  </section>;
}
