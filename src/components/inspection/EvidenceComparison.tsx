// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Recorded evidence revision comparison view

import Link from "next/link";
import type { EvidenceComparison, EvidenceValue } from "@/lib/inspection/comparison";

const STAGES = ["programme", "compiler", "qualification", "receipt", "observation"] as const;

function value(value: EvidenceValue | null, field: keyof EvidenceValue): string {
  if (value === null) return "not recorded";
  const selected = value[field];
  if (selected === null) return "unavailable";
  if (typeof selected === "object") return `${selected.start} – ${selected.end}`;
  return String(selected);
}

/** Read-only owner comparison with text tables and no promotion controls. */
export function EvidenceComparisonView({ comparison }: { comparison: EvidenceComparison }) {
  const changed = comparison.objects.filter((item) => item.changed_fields.length > 0);
  return <section aria-label="Evidence revision comparison" className="space-y-6">
    <div>
      <h2 className="text-xl font-semibold">Revision comparison</h2>
      <p className="mt-2 text-sm text-muted">
        Recorded graph revisions {comparison.base_revision} → {comparison.target_revision}; current head {comparison.current_revision}.
        These are recorded references, not live source verification or a causal conclusion.
      </p>
      <p className="mt-1 text-sm text-muted">Base digest <code className="break-all">{comparison.base_revision_digest}</code>; target digest <code className="break-all">{comparison.target_revision_digest}</code>.</p>
    </div>
    <div className="rounded-xl border border-border p-4">
      <h3 className="font-semibold">Delivery evidence sequence</h3>
      <p className="mt-1 text-sm text-muted">Stage inventory only. An adjacent graph edge does not prove a delivered route or qualified measurement.</p>
      <ol className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {STAGES.map((stage) => <li key={stage} className="rounded-lg border border-border p-3 text-sm">
          <h4 className="font-medium capitalize">{stage}</h4>
          <p>Status: {comparison.delivery[stage].availability}</p>
          <p>Interval: {comparison.delivery[stage].interval_status}</p>
          {comparison.delivery[stage].exact_intervals.map((item) => <p key={`${item.start}:${item.end}`} className="mt-1 break-words">{item.start} – {item.end}</p>)}
          <p className="mt-1 text-muted">{comparison.delivery[stage].source_refs.length} recorded reference(s)</p>
        </li>)}
      </ol>
    </div>
    <div className="rounded-xl border border-border p-4">
      <h3 className="font-semibold">Changed relations ({comparison.relations.length})</h3>
      {comparison.relations.length === 0 ? <p className="mt-2 text-sm">No recorded relation changed.</p> :
        <div className="mt-3 overflow-x-auto"><table className="w-full text-left text-sm">
          <thead><tr><th scope="col" className="p-2">Relation</th><th scope="col" className="p-2">Before</th><th scope="col" className="p-2">After</th></tr></thead>
          <tbody>{comparison.relations.map((relation) => <tr key={relation.relation_id} className="border-t border-border">
            <th scope="row" className="p-2 break-all">{relation.relation_id}</th>
            <td className="p-2 break-all">{relation.base?.join(" → ") ?? "not recorded"}</td>
            <td className="p-2 break-all">{relation.target?.join(" → ") ?? "not recorded"}</td>
          </tr>)}</tbody>
        </table></div>}
    </div>
    <div className="rounded-xl border border-border p-4">
      <h3 className="font-semibold">Changed fields ({changed.length} objects, {comparison.relations.length} relations)</h3>
      {changed.length === 0 ? <p className="mt-2 text-sm">No object fields changed between these revisions.</p> :
        <div className="mt-3 overflow-x-auto"><table className="w-full text-left text-sm">
          <thead><tr><th scope="col" className="p-2">Source</th><th scope="col" className="p-2">Field</th><th scope="col" className="p-2">Before</th><th scope="col" className="p-2">After</th><th scope="col" className="p-2">Old evidence</th><th scope="col" className="p-2">Qualification</th></tr></thead>
          <tbody>{changed.flatMap((item) => item.changed_fields.map((field) => <tr key={`${item.source_ref}:${field}`} className="border-t border-border">
            <th scope="row" className="p-2 break-all">{item.source_ref}</th><td className="p-2">{field}</td>
            <td className="p-2 break-all">{field === "parameter_value" ? "value withheld" : value(item.base, field as keyof EvidenceValue)}</td>
            <td className="p-2 break-all">{field === "parameter_value" ? "value withheld" : value(item.target, field as keyof EvidenceValue)}</td>
            <td className="p-2">{item.old_evidence_transfer === "requires_new_evidence" ? "Cannot transfer to changed source" : "No source-transfer change"}</td>
            <td className="p-2">{item.qualification_implication === "recheck_required" ? "Recheck existing qualification authority" : "Not assessed here"}</td>
          </tr>))}</tbody>
        </table></div>}
    </div>
    <div className="rounded-xl border border-border p-4 text-sm">
      <h3 className="font-semibold">Evidence lens</h3>
      <p className="mt-2">Supports: {comparison.evidence.supports.join(", ") || "none recorded"}</p>
      <p>Contradicts: {comparison.evidence.contradicts.join(", ") || "none recorded"}</p>
      <p>Unavailable: {comparison.evidence.unavailable.join(", ") || "none recorded"}</p>
      <p>Adverse-event references: {comparison.evidence.adverse_events.join(", ") || "none recorded"}</p>
      <p>Outcome references: {comparison.evidence.outcomes.join(", ") || "none recorded"}</p>
      <p className="mt-2">Study inference: unavailable from this graph. Null or negative results remain in their study authority; no outcome is promoted here.</p>
      <div className="mt-3 flex flex-wrap gap-4"><Link className="min-h-11 content-center underline" href="/experiments">Review self-tracking studies</Link><Link className="min-h-11 content-center underline" href="/evidence/claims">Review claims</Link></div>
    </div>
  </section>;
}
